import { readFileSync } from 'node:fs'

// The measured four-floor farm, block for block. See the credit in gold-farm.json.
const design = JSON.parse(readFileSync(new URL('./gold-farm.json', import.meta.url), 'utf8'))
const [W, HEIGHT, L] = design.size
const TOP_FLOOR = 35 // layers 35 to 38 are the highest floor. More floors are copies of it, under the same roof
const MOST_FLOORS = 16
const cells = design.rle.flatMap(e => (Array.isArray(e) ? Array(e[1]).fill(e[0]) : [e]))
const WAIT_Y = 254 // the player has to stand this high: 3,262 nuggets here, 47 at the foot of the farm

// Rows of the same block become one command.
function boxes (extra) {
  const list = []
  const layers = Array.from({ length: HEIGHT + 4 * extra }, (_, y) => (y < TOP_FLOOR + 4 ? y : y < TOP_FLOOR + 4 + 4 * extra ? TOP_FLOOR + (y - TOP_FLOOR) % 4 : y - 4 * extra))
  for (const [y, from] of layers.entries()) {
    for (let z = 0; z < L; z++) {
      for (let x = 0; x < W;) {
        const v = cells[(from * L + z) * W + x]
        let end = x
        while (end + 1 < W && cells[(from * L + z) * W + end + 1] === v) end++
        if (v) list.push([x, y, z, end, y, z, design.palette[v - 1]])
        x = end + 1
      }
    }
  }
  return list
}
const spots = (list, name) => list.filter(b => b[6].includes(name)).flatMap(b => Array.from({ length: b[3] - b[0] + 1 }, (_, i) => [b[0] + i, b[1], b[2]]))

export function goldFarm (floors = 4) {
  if (!(Number.isInteger(floors) && floors >= 4 && floors <= MOST_FLOORS)) throw new Error(`The gold farm can have 4 to ${MOST_FLOORS} floors`)
  const list = boxes(floors - 4)
  const H = HEIGHT + 4 * (floors - 4)
  return {
    title: 'Gold farm',
    product: 'gold_nugget',
    expected: floors === 4 ? { low: 3262 * 0.8, high: 3262 * 1.2, text: '3,262 nuggets an hour (BuildGrid, 26.4)' } : null,
    dimension: 'minecraft:the_nether',
    origin: [-15, 128, -11], // on top of the bedrock roof
    player: ['afk_farm_nether', [0.5, WAIT_Y, 0.5]],
    containers: [...spots(list, ':chest'), ...spots(list, ':hopper')],
    floors,
    blocks: list.reduce((n, b) => n + b[3] - b[0] + 1, 0),

    async build (world) {
      const site = world.site(this.dimension, this.origin)
      await site.load(-4, -4, W + 4, L + 4)
      const biome = await world.all([[0, 23, 0], [30, 23, 0], [0, 23, 21], [30, 23, 21], [15, 23, 11]].map(([x, y, z]) => `${site.run}execute if biome ${site.at(x, y, z)} minecraft:nether_wastes`))
      if (!biome.every(a => /passed/i.test(a))) throw new Error('The gold farm has to stand in the Nether Wastes. Change its origin in src/farms/gold.js')
      const highest = HEIGHT + 4 * (MOST_FLOORS - 4) // also clears a taller farm that stood here before
      for (let y = 0; y <= highest; y += 20) await site.fill([[-2, y, -2, W + 1, y + 19, L + 1, 'air']])
      const late = /egg|trapdoor/
      await site.fill(list.filter(b => !late.test(b[6])))
      await site.fill(list.filter(b => late.test(b[6])))
      const [, [x, y, z]] = this.player
      const [ox, oy, oz] = this.origin
      const p = [Math.floor(x) - ox, y - 1 - oy, Math.floor(z) - oz]
      await site.fill([[p[0] - 1, p[1], p[2] - 1, p[0] + 1, p[1], p[2] + 1, 'glass']])
      await site.load(-4, -4, W + 4, L + 4, false)
      return site.failures
    },

    async status (world) {
      const site = world.site(this.dimension, this.origin)
      const [x, y, z] = this.origin
      const inside = `x=${x},y=${y},z=${z},dx=${W},dy=${H},dz=${L}`
      return { piglinsInFarm: await site.entities(`@e[type=zombified_piglin,${inside}]`), piglinsAll: await site.entities('@e[type=zombified_piglin]') }
    }
  }
}
