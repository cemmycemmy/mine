import { Vec3 } from 'vec3'
import { config } from './src/config.js'
import { openArena } from './src/arena.js'
import { Builder } from './src/builder.js'
import { GROUND, prepareSite } from './src/buildSite.js'
import { EventLog } from './src/eventLog.js'
import { createBuildFilm } from './src/recorders/buildFilm.js'
import { eiffelTower } from './src/tower.js'

// Four bots build an Eiffel Tower, one quarter each, and the build is filmed as a time-lapse.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const JOIN_GAP_MS = 4200 // Bukkit rejects faster logins from one address
const CORNERS = [[1, 1], [-1, 1], [-1, -1], [1, -1]]
const PROFILES = [...config.fighters, { name: 'Bot4', color: '#6fdc6f' }].map(({ name, color }) => ({ name, color }))
const maxHeight = Number(process.env.BUILD_HEIGHT) || Infinity // for a quick test

const plan = eiffelTower().filter(b => b.y <= maxHeight).map(({ x, y, z, block }) => ({
  block,
  position: new Vec3(x, GROUND + 1 + y, z),
  i: x >= 0 ? (z >= 0 ? 0 : 3) : (z >= 0 ? 1 : 2)
}))
const palette = [...new Set(plan.map(b => b.block))]

const log = new EventLog(config.outputDir, { build: 'Eiffel Tower', blocks: plan.length }, 'eiffel_events.json')

async function main () {
  const { send, close } = await openArena(config.rcon)
  const builders = []
  let film
  try {
    console.log('Preparing the site ...')
    await prepareSite(send)
    for (const [i, profile] of PROFILES.entries()) {
      const builder = new Builder(profile, config.server)
      builders.push(builder)
      await builder.ready()
      await send(`gamemode creative ${builder.name}`)
      await send(`clear ${builder.name}`)
      for (const [slot, block] of palette.entries()) await send(`item replace entity ${builder.name} hotbar.${slot} with ${block} 64`)
      await send(`tp ${builder.name} ${CORNERS[i][0] * 18} ${GROUND + 1} ${CORNERS[i][1] * 18} facing 0 ${GROUND + 6} 0`)
      await sleep(JOIN_GAP_MS)
    }
    film = await createBuildFilm({
      server: config.server, send, builders, blocks: plan, palette, video: config.video, filmMs: 55000,
      file: `${config.outputDir}/eiffel.mp4`
    })
    const say = (builder, message) => {
      builder.bot.chat(message)
      film.say(builder.name, message)
      log.add('chat', { player: builder.name, message })
    }

    film.start()
    log.start()
    say(builders[0], "Let's build the Eiffel Tower!")
    await sleep(2500)

    const milestones = [[14, 'First floor done!'], [29, 'Second floor done!'], [69, 'We made it to the top floor!']]
    const announcer = setInterval(() => {
      const [milestone] = milestones
      const pending = milestone && plan.some(b => b.position.y - GROUND - 1 === milestone[0] &&
        builders[0].bot.blockAt(b.position)?.name !== b.block)
      if (!milestone || pending || maxHeight < milestone[0]) return
      milestones.shift()
      log.add('milestone', { height: milestone[0], placed: film.placedCount() })
      say(builders[milestones.length % 4], milestone[1])
    }, 500)

    await Promise.all(builders.map(async (builder, i) => {
      await builder.build(plan.filter(b => b.i === i), palette)
      log.add('builder_done', { player: builder.name, placed: builder.placed })
      await builder.flyTo(new Vec3(CORNERS[i][0] * 9, GROUND + Math.min(maxHeight + 8, 74), CORNERS[i][1] * 9))
      builder.bot.look(Math.atan2(CORNERS[i][0], CORNERS[i][1]), 0, true)
    })).finally(() => clearInterval(announcer))

    const missing = plan.filter(b => builders[0].bot.blockAt(b.position)?.name !== b.block).length
    log.add('build_end', { blocks: plan.length, missing, filmed: film.placedCount() })
    say(builders[0], 'Voilà! The Eiffel Tower is finished.'.normalize('NFD').replace(/[^\x20-\x7e]/g, ''))
    await sleep(12000)
    console.log(`Video: ${await film.stop()}`)
  } finally {
    builders.forEach(b => b.quit())
    film?.close()
    await close()
  }
}

main().then(() => process.exit(0), err => {
  console.error(`\nFailed: ${err.stack}`)
  process.exit(1)
})
