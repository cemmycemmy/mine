import { config } from './src/config.js'
import { openArena } from './src/arena.js'
import { createBrain } from './src/brain.js'
import { EventLog } from './src/eventLog.js'
import { Fighter } from './src/fighter.js'
import { createRecorder } from './src/recorders/index.js'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const JOIN_GAP_MS = 4200

const brain = createBrain(config.deepseek, config.decisionMs - 500)
const log = new EventLog(config.outputDir, { brain: brain.mode, recorder: config.recorder })
let matchOver = false

function trackFighter (fighter, all) {
  const { bot, name } = fighter
  const fighterNames = new Set(all.map(f => f.name))

  bot.on('entityHurt', (entity, source) => {
    if (entity === bot.entity && fighterNames.has(source?.username)) fighter.lastAttacker = source.username
  })
  bot.on('health', () => {
    const damage = fighter.health - bot.health
    fighter.health = bot.health
    if (!log.startedAt || matchOver || !fighter.alive || damage <= 0) return
    log.add('damage', {
      player: name,
      amount: Math.round(damage * 10) / 10,
      health: Math.max(0, Math.round(bot.health * 10) / 10),
      attacker: fighter.lastAttacker
    })
  })
  bot.on('death', () => {
    if (!log.startedAt || !fighter.alive) return
    fighter.alive = false
    fighter.stop()
    all.filter(f => f.alive).forEach(f => f.disengage(name))
    log.add('death', { player: name, killer: fighter.lastAttacker })
    setTimeout(() => fighter.quit(), 1000)
  })
  bot.on('kicked', reason => log.add('kicked', { player: name, reason: String(reason) }))
  bot.on('error', err => log.add('error', { player: name, message: err.message }))
}

async function decide (fighter, fighters) {
  const rivals = () => fighters.filter(f => f.alive && f !== fighter)
  if (!fighter.alive || !rivals().length) return
  const state = fighter.state(rivals())
  const decision = await brain.decide(fighter, state)
  if (matchOver || !fighter.alive || !rivals().length) return
  log.add('decision', { player: fighter.name, state, ...decision })
  if (decision.chat) log.add('chat', { player: fighter.name, message: decision.chat })
  fighter.act(decision, rivals())
}

async function runMatch (fighters) {
  log.start()
  const think = () => {
    for (const f of fighters) decide(f, fighters).catch(err => log.add('error', { player: f.name, message: err.message }))
  }
  think()
  const loop = setInterval(think, config.decisionMs)
  const deadline = Date.now() + config.matchMs
  while (Date.now() < deadline && fighters.filter(f => f.alive).length > 1) await sleep(100)
  clearInterval(loop)
  matchOver = true

  const alive = fighters.filter(f => f.alive)
  alive.forEach(f => f.stop())
  log.add('match_end', {
    reason: alive.length > 1 ? 'time_limit' : 'last_bot_standing',
    winner: alive.length === 1 ? alive[0].name : null,
    survivors: alive.map(f => ({ name: f.name, health: f.health }))
  })
}

async function main () {
  console.log(`Brain: ${brain.mode} | Recorder: ${config.recorder}`)
  const arena = await openArena(config.rcon)
  let recorder
  let fighters = []
  try {
    await arena.build()
    if (config.spectator) {
      console.log(`Waiting for ${config.spectator} to join ${config.server.host}:${config.server.port} ...`)
      await arena.waitForPlayer(config.spectator)
      await arena.spectate(config.spectator)
    }

    // One at a time: Bukkit servers reject logins from the same address within 4 seconds.
    for (const profile of config.fighters) {
      const fighter = new Fighter(profile, config.server)
      fighters.push(fighter)
      await fighter.ready()
      await sleep(JOIN_GAP_MS)
    }
    fighters.forEach(f => trackFighter(f, fighters))
    recorder = await createRecorder(config.recorder, {
      ...config, arena, log, fighters, brainMode: brain.mode
    })

    await arena.placeFighters(fighters.map(f => f.name))
    await sleep(1500)
    await recorder.start()
    await sleep(1000)
    try {
      await runMatch(fighters)
      await sleep(3000) // hold on the result
    } finally {
      const video = await recorder.stop()
      if (video) console.log(`Video: ${video}`)
    }
    console.log(`Events: ${log.file}`)
  } finally {
    fighters.forEach(f => f.quit())
    await recorder?.close()
    await arena.close()
  }
}

main().then(() => process.exit(0), err => {
  console.error(`\nFailed: ${err.message}`)
  process.exit(1)
})
