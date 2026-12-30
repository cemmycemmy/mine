import { sleep } from './world.js'

// A row of sugar cane where each plant has its own observer and piston. The observer sees block 3 grow, the piston breaks
// block 2, and the first block stays. The cane stands on mud, which is lower than a full block, so the hoppers
// underneath can pick everything up through it.
export const PLANTS = 32
export const cane = {
  title: 'Sugar cane row',
  product: 'sugar_cane',
  expected: { low: PLANTS * 3.3 * 0.9, high: PLANTS * 3.3 * 1.1, text: `${Math.round(PLANTS * 3.3)} an hour (${PLANTS} plants x 3.3)` },
  dimension: 'minecraft:overworld',
  origin: [48, 64, 0],
  player: ['afk_farm_field', [30, 64, 20]],
  containers: [[-1, 0, 0], ...Array.from({ length: PLANTS }, (_, i) => [i, 0, 0])],

  async build (world) {
    const site = world.site(this.dimension, this.origin)
    const n = PLANTS - 1
    await site.load(-8, -8, n + 8, 8)
    await site.fill([[-6, 0, -6, n + 6, 12, 6, 'air']])
    await world.send(`kill @e[type=item,x=${this.origin[0] - 8},y=${this.origin[1] - 2},z=${this.origin[2] - 8},dx=${n + 16},dy=16,dz=16]`)
    await site.fill([
      [-1, 0, -2, n + 1, 1, 2, 'smooth_stone'], // the trough
      [0, 2, -2, n, 2, 2, 'glass'], [0, 3, -1, n, 4, 1, 'glass'], [0, 5, 0, n, 5, 0, 'glass'],
      [-1, 1, 0, -1, 4, 0, 'glass'], [n + 1, 1, 0, n + 1, 4, 0, 'glass'],
      [0, 0, 0, n, 0, 0, 'hopper[facing=west]'], [-1, 0, 0, -1, 0, 0, 'chest[facing=west]'],
      [0, 1, 0, n, 1, 0, 'mud'], [0, 2, 0, n, 4, 0, 'air']
    ])
    await site.fill([[0, 1, -1, n, 1, -1, 'water'], [0, 1, 1, n, 1, 1, 'water']])
    const late = []
    for (let i = 0; i <= n; i++) {
      const side = i % 2 ? 1 : -1 // left and right in turn, so that no wire touches its neighbour
      const facing = side < 0 ? 'south' : 'north'
      await site.set([[i, 3, 2 * side, 'smooth_stone'], [i, 3, side, `piston[facing=${facing}]`]])
      late.push([i, 4, 2 * side, 'redstone_wire'])
    }
    await site.set(late)
    // Observers fire once when they are placed. The plants come after that, or the tall ones would be cut at once.
    await site.set(late.map(([i]) => [i, 4, i % 2 ? 1 : -1, `observer[facing=${i % 2 ? 'north' : 'south'}]`]))
    await sleep(1000)
    // Every plant starts at another point of its growth. Planted together, they would all be harvested in the same minutes.
    await site.set(Array.from({ length: PLANTS }, (_, i) => Math.floor(i * 32 / PLANTS)).flatMap((step, i) => (step < 16
      ? [[i, 2, 0, `sugar_cane[age=${step}]`]]
      : [[i, 2, 0, 'sugar_cane'], [i, 3, 0, `sugar_cane[age=${step - 16}]`]])))
    await site.load(-8, -8, n + 8, 8, false)
    return site.failures
  },

  async status (world) {
    const site = world.site(this.dimension, this.origin)
    const plants = await world.all(Array.from({ length: PLANTS }, (_, i) => `${site.run}execute if block ${site.at(i, 2, 0)} sugar_cane`))
    const tall = await world.all(plants.map((_, i) => `${site.run}execute if block ${site.at(i, 3, 0)} sugar_cane`))
    const count = answers => answers.filter(a => /passed/i.test(a)).length
    return { plants: count(plants), tall: count(tall) }
  }
}
