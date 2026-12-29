// Clears the area and lays out a small Champ de Mars around the origin. Ground level is y = 64.
export const GROUND = 64
const EDGE = 96
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

export async function prepareSite (send) {
  // Newly force-loaded chunks take a moment, so repeat a command until they are there.
  const run = async command => {
    for (let i = 0; i < 60; i++) {
      const reply = await send(command)
      if (!/not loaded/i.test(reply)) return
      await sleep(1000)
    }
    throw new Error(`the site did not load: ${command}`)
  }
  const fill = (x0, y0, z0, x1, y1, z1, block) => run(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} ${block}`)

  for (const rule of ['doMobSpawning false', 'doDaylightCycle false', 'doWeatherCycle false', 'randomTickSpeed 0',
    'doTileDrops false', 'announceAdvancements false', 'sendCommandFeedback false']) await run(`gamerule ${rule}`)
  await run('time set 6000')
  await run('weather clear')
  await run(`forceload add ${-EDGE} ${-EDGE} ${EDGE - 1} ${EDGE - 1}`)

  const halves = [[-EDGE, -1], [0, EDGE - 1]] // one fill may cover 32768 blocks at most
  for (const [x0, x1] of halves) {
    await fill(x0, GROUND, -EDGE, x1, GROUND, EDGE - 1, 'grass_block')
    for (let y = GROUND + 1; y <= GROUND + 10; y++) await fill(x0, y, -EDGE, x1, y, EDGE - 1, 'air')
  }
  for (let y = GROUND + 11; y <= GROUND + 90; y += 18) await fill(-20, y, -20, 20, y + 17, 20, 'air')

  await fill(-19, GROUND, -19, 19, GROUND, 19, 'smooth_sandstone')
  for (const side of [-1, 1]) {
    const [near, far] = [20 * side, (side > 0 ? EDGE - 1 : -EDGE)]
    for (const x of [-12, 9]) await fill(x, GROUND, Math.min(near, far), x + 3, GROUND, Math.max(near, far), 'sandstone')
    for (let z = 28; z <= 84; z += 8) for (const x of [-18, 18]) await run(`place feature minecraft:oak ${x} ${GROUND + 1} ${z * side}`)
  }
  await run('kill @e[type=item]')
}
