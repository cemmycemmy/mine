// Three working farms on their own server, see FARMS.md. Needs the farm server:
//   docker compose -f docker-compose.farms.yml up -d --wait
//
//   node farms.js build [cane|iron|gold]      builds all three, or one, from scratch
//   node farms.js start                       brings the stand-in players back, for example after a restart of the server
//   node farms.js stop                        sends them away, and the farms stand still
//   node farms.js status                      what is in the chests, and is everyone alive?
//   node farms.js measure [cane|iron|gold]    items an hour, in fast motion
//       --minutes 60                          game time to measure
import { mkdirSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { settings } from './src/farms/settings.js'
import { openWorld, sleep } from './src/farms/world.js'
import { cane } from './src/farms/cane.js'
import { iron } from './src/farms/iron.js'
import { gold } from './src/farms/gold.js'

const FARMS = { cane, iron, gold }
const WARM_UP = 6000 // ticks. Mobs have to fill the area first
const { values, positionals: [command, ...names] } = parseArgs({ allowPositionals: true, options: { minutes: { type: 'string', default: '60' } } })
const minutes = Number(values.minutes)
const unknown = names.filter(n => !FARMS[n])
if (!['build', 'start', 'stop', 'status', 'measure'].includes(command) || unknown.length || !(minutes >= 1 && minutes <= 600)) {
  console.log('Use: node farms.js build | start | stop | status | measure   [cane] [iron] [gold]   [--minutes 60]')
  process.exit(1)
}
const chosen = Object.entries(FARMS).filter(([name]) => !names.length || names.includes(name))
const world = await openWorld(settings.rcon)
const siteOf = farm => world.site(farm.dimension, farm.origin)
const players = () => [...new Map(chosen.map(([, f]) => [f.player[0], f])).values()]

async function start () { for (const f of players()) await world.player(f.player[0], f.dimension, f.player[1]) }

async function sprint (ticks) {
  const end = await world.now() + ticks
  await world.send(`tick sprint ${ticks}`)
  while (await world.now() < end) await sleep(500)
}

if (command === 'build') {
  await world.rules()
  await Promise.all(chosen.map(async ([name, farm]) => {
    const failures = await farm.build(world)
    if (failures.length) { console.error(`${name}: ${failures.length} commands failed, for example: ${failures[0]}`); process.exitCode = 1 } else console.log(`${farm.title}: built at ${farm.origin.join(' ')} in ${farm.dimension}`)
  }))
  await start()
} else if (command === 'start') {
  await start()
  console.log(`Running: ${chosen.map(([, f]) => f.title).join(', ')}`)
} else if (command === 'stop') {
  for (const f of players()) await world.send(`player ${f.player[0]} kill`)
} else if (command === 'status') {
  for (const [, farm] of chosen) console.log(farm.title, JSON.stringify({ chest: await siteOf(farm).items(farm.containers), ...await farm.status(world) }))
} else {
  await start()
  await sprint(WARM_UP)
  for (const [, farm] of chosen) await siteOf(farm).empty(farm.containers)
  const begin = await world.now()
  const clock = Date.now()
  const samples = []
  const total = Object.fromEntries(chosen.map(([name]) => [name, {}]))
  const parts = Math.max(1, Math.round(minutes / 10))
  for (let i = 0; i < parts; i++) {
    await sprint(minutes * 1200 / parts)
    const hours = (await world.now() - begin) / 72000
    const items = {}
    for (const [name, farm] of chosen) {
      const found = await siteOf(farm).items(farm.containers)
      await siteOf(farm).empty(farm.containers) // two double chests of gold are full after an hour
      for (const [item, count] of Object.entries(found)) total[name][item] = (total[name][item] ?? 0) + count
      items[name] = { ...total[name] }
    }
    samples.push({ hours, items })
    console.log(`${Math.round(hours * 60)} min: ${chosen.map(([name, f]) => `${name} ${items[name][f.product] ?? 0}`).join(', ')}`)
  }
  const { hours, items } = samples.at(-1)
  const results = chosen.map(([name, f]) => {
    const perHour = Math.round((items[name][f.product] ?? 0) / hours)
    return { farm: name, product: f.product, perHour, reference: f.expected.text, ok: perHour >= f.expected.low && perHour <= f.expected.high, all: items[name] }
  })
  for (const r of results) console.log(`${r.ok ? 'OK  ' : 'LOOK'} ${r.farm}: ${r.perHour} ${r.product} an hour. Reference: ${r.reference}`)
  mkdirSync(settings.outputDir, { recursive: true })
  const file = `${settings.outputDir}/${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`
  writeFileSync(file, JSON.stringify({ gameHours: hours, realSeconds: Math.round((Date.now() - clock) / 1000), results, samples }, null, 1))
  console.log(`Saved: ${file}`)
}
await world.close()
