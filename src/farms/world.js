import { Rcon } from 'rcon-client'

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

const RULES = {
  // Vanilla rules, except for things that would only get in the way of a measurement.
  advance_time: true, advance_weather: false, spawn_mobs: true, mob_griefing: true, random_tick_speed: 3,
  spawn_phantoms: false, spawn_wandering_traders: false, spawn_patrols: false,
  send_command_feedback: false, command_block_output: false, players_sleeping_percentage: 101
}

export async function openWorld (rcon) {
  let line
  for (let attempt = 1; !line; attempt++) {
    try { line = await Rcon.connect({ ...rcon, timeout: 60000 }) } catch (err) {
      if (/auth|password/i.test(err.message)) throw new Error('The farm server refused the RCON password. Set FARMS_RCON_PASSWORD in .env')
      if (attempt >= 5) throw new Error(`No farm server at ${rcon.host}:${rcon.port}. On that PC, run: docker compose -f docker-compose.farms.yml up -d --wait`)
      await sleep(2000)
    }
  }
  // One connection and one command at a time: this server mixes up the answers when several connections ask at once.
  let last = Promise.resolve()
  const send = command => (last = last.catch(() => {}).then(() => line.send(command)))
  const all = commands => Promise.all(commands.map(send))
  const passed = async command => /passed/i.test(await send(command))
  const now = async () => Number((await send('time query gametime')).match(/(\d+)\D*$/)[1])

  // A place in one dimension: every farm builds through this, relative to its own corner.
  function site (dimension, [ox, oy, oz]) {
    const run = `execute in ${dimension} run `
    const at = (x, y, z) => `${x + ox} ${y + oy} ${z + oz}`
    const failures = []
    const check = answers => { for (const a of answers) if (/unknown|incorrect|expected|invalid|unloaded|not loaded|too many/i.test(a)) failures.push(a.slice(0, 200)) }
    return {
      at,
      run,
      failures,
      async load (x0, z0, x1, z1, on = true) {
        await send(`${run}forceload ${on ? 'add' : 'remove'} ${x0 + ox} ${z0 + oz} ${x1 + ox} ${z1 + oz}`)
        if (!on) return
        for (let i = 0; i < 240; i++) {
          if ((await all([[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => `execute in ${dimension} if loaded ${at(x, 0, z)}`))).every(a => /passed/i.test(a))) return
          await sleep(250)
        }
        throw new Error('The site did not load')
      },
      // boxes: [x, y, z, x1, y1, z1, block]
      async fill (boxes) { check(await all(boxes.map(([x, y, z, x1, y1, z1, block]) => `${run}fill ${at(x, y, z)} ${at(x1, y1, z1)} ${block}`))) },
      async set (blocks) { check(await all(blocks.map(([x, y, z, block]) => `${run}setblock ${at(x, y, z)} ${block}`))) },
      async summon (type, x, y, z, nbt = '{}') { check([await send(`${run}summon ${type} ${x + ox} ${y + oy} ${z + oz} ${nbt}`)]) },
      async entities (selector) { return Number((await send(`${run}execute if entity ${selector}`)).match(/count: (\d+)/i)?.[1] ?? 0) },
      async items (containers) {
        const total = {}
        for (const text of await all(containers.map(([x, y, z]) => `${run}data get block ${at(x, y, z)} Items`))) {
          for (const [, body] of text.matchAll(/\{([^{}]*)\}/g)) {
            const id = body.match(/id: "minecraft:(\w+)"/)?.[1]
            if (id) total[id] = (total[id] ?? 0) + Number(body.match(/count: (\d+)/)?.[1] ?? 1)
          }
        }
        return total
      },
      async empty (containers) { await all(containers.map(([x, y, z]) => `${run}data merge block ${at(x, y, z)} {Items:[]}`)) }
    }
  }

  async function rules () {
    await all(Object.entries(RULES).map(([rule, value]) => `gamerule ${rule} ${value}`))
    await send('carpet setDefault allowSpawningOfflinePlayers true')
  }

  // A stand-in player keeps a farm running. In creative, so nothing attacks it and it needs no food.
  async function player (name, dimension, [x, y, z]) {
    if (await passed(`execute if entity @a[name=${name}]`)) await send(`player ${name} kill`)
    await sleep(300)
    await send(`player ${name} spawn at ${x} ${y} ${z} facing 0 0 in ${dimension} in creative`)
    for (let i = 0; i < 40; i++) {
      if (await passed(`execute in ${dimension} positioned ${x} ${y} ${z} if entity @a[name=${name},distance=..3]`)) return
      await sleep(250)
    }
    throw new Error(`${name} did not arrive`)
  }

  return { send, all, passed, now, site, rules, player, close: () => line.end() }
}
