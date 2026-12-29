import { Rcon } from 'rcon-client'

const FLOOR = 64 // prismarine-viewer only draws y=0..255, so build above the superflat surface
const R = 14
export const ARENA = { radius: R, y: FLOOR + 1 }

const PILLARS = [[-6, -6], [6, -6], [-6, 6], [6, 6]]

const SETUP = [
  'gamerule naturalRegeneration false',
  'gamerule doMobSpawning false',
  'gamerule doDaylightCycle false',
  'gamerule doWeatherCycle false',
  'gamerule announceAdvancements false',
  'gamerule doImmediateRespawn true',
  'gamerule keepInventory true',
  'gamerule sendCommandFeedback false',
  'difficulty normal',
  'time set 6000',
  'weather clear',
  'forceload add -40 -40 40 40',
  `fill -40 ${FLOOR} -40 40 ${FLOOR} 40 grass_block`,
  // Also removes a tower left over from build.js. One fill may cover 32768 blocks at most.
  ...[0, 1, 2, 3, 4].map(i => `fill -20 ${FLOOR + 1 + i * 18} -20 20 ${FLOOR + 18 + i * 18} 20 air`),
  `fill ${-R} ${FLOOR} ${-R} ${R} ${FLOOR} ${R} sandstone`,
  `fill -9 ${FLOOR} -9 9 ${FLOOR} 9 smooth_sandstone`,
  `fill -3 ${FLOOR} -3 3 ${FLOOR} 3 red_sandstone`,
  `fill ${-R} ${FLOOR + 1} ${-R} ${R} ${FLOOR + 3} ${-R} stone_bricks`,
  `fill ${-R} ${FLOOR + 1} ${R} ${R} ${FLOOR + 3} ${R} stone_bricks`,
  `fill ${-R} ${FLOOR + 1} ${-R} ${-R} ${FLOOR + 3} ${R} stone_bricks`,
  `fill ${R} ${FLOOR + 1} ${-R} ${R} ${FLOOR + 3} ${R} stone_bricks`,
  ...PILLARS.map(([x, z]) => `fill ${x} ${FLOOR + 1} ${z} ${x} ${FLOOR + 3} ${z} chiseled_sandstone`),
  `setworldspawn 0 ${FLOOR + 1} 0`
]

// Wooden swords against this armour make a three-way fight last most of a minute.
const PROTECTION = '[enchantments={levels:{"minecraft:protection":3}}]'
const KIT = [
  ['weapon.mainhand', 'wooden_sword'],
  ['armor.head', `diamond_helmet${PROTECTION}`],
  ['armor.chest', `diamond_chestplate${PROTECTION}`],
  ['armor.legs', `diamond_leggings${PROTECTION}`],
  ['armor.feet', `diamond_boots${PROTECTION}`]
]

export async function openArena (cfg) {
  let rcon
  const deadline = Date.now() + 60000 // the server may still be starting
  for (let attempt = 1; ; attempt++) {
    try {
      rcon = await Rcon.connect(cfg)
      break
    } catch (err) {
      if (/auth|password/i.test(err.message)) throw new Error('The server refused RCON_PASSWORD. Use the same one as in the server PC\'s .env')
      if (Date.now() > deadline) throw new Error(`RCON not reachable at ${cfg.host}:${cfg.port} (${err.message})`)
      if (attempt === 1) console.log(`Waiting for the server at ${cfg.host}:${cfg.port} (${err.message}) ...`)
      await new Promise(resolve => setTimeout(resolve, 2000))
    }
  }
  const run = async commands => { for (const c of commands) await rcon.send(c) }

  return {
    send: command => rcon.send(command),
    build: () => run(SETUP),
    // Full health, same kit, evenly spaced around the arena and facing the centre.
    async placeFighters (names) {
      for (const [i, name] of names.entries()) {
        const angle = (i / names.length) * 2 * Math.PI
        const x = (Math.cos(angle) * 9).toFixed(1)
        const z = (Math.sin(angle) * 9).toFixed(1)
        await run([
          `gamemode survival ${name}`,
          `clear ${name}`,
          ...KIT.map(([slot, item]) => `item replace entity ${name} ${slot} with ${item}`),
          `tp ${name} ${x} ${ARENA.y} ${z} facing 0 ${ARENA.y + 1} 0`,
          `effect give ${name} instant_health 1 5 true`
        ])
      }
    },
    spectate: name => run([`gamemode spectator ${name}`, `tp ${name} 0 ${ARENA.y + 8} 13 facing 0 ${ARENA.y} 0`]),
    async waitForPlayer (name, timeoutMs = 180000) {
      const deadline = Date.now() + timeoutMs
      while (Date.now() < deadline) {
        const list = (await rcon.send('list')).split(':').pop().split(',').map(s => s.trim())
        if (list.includes(name)) return
        await new Promise(resolve => setTimeout(resolve, 2000))
      }
      throw new Error(`${name} did not join within ${timeoutMs / 1000}s`)
    },
    close: () => rcon.end()
  }
}
