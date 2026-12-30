// Ice balls, without redstone. A spawner makes zombies, water carries them into a trench of powder snow, and there they turn into
// frostbites. A frostbite can climb out of powder snow, a zombie can't. So the trench sorts them by itself: a turtle egg behind a
// gap lures the frostbites over open trapdoors, and they fall.
const DROP = 32 // a frostbite has a little more health than a zombie
const SNOW = [9, 10] // two rows, just outside the area where the spawner counts its zombies

const UP = 2 // height of the spawner. One block lower, a third of the zombies would have to appear in the water, and don't
const TOP = UP + 2 // ceiling of the room

export const ice = {
  title: 'Frostbite converter',
  product: 'ice_ball',
  expected: { low: 790 * 0.85, high: 790 * 1.15, text: '790 an hour, our own first measurement' }, // no published design was found
  dimension: 'minecraft:overworld',
  origin: [90, 100, -40], // the floor of the spawner room
  player: ['afk_farm_ice', [94.5, 100 + TOP + 2, -35.5]], // on the roof: the spawner needs someone within 16 blocks
  containers: [[-1, -DROP - 1, 11], ...Array.from({ length: 9 }, (_, i) => [i, -DROP - 1, 11])],

  async build (world) {
    const site = world.site(this.dimension, this.origin)
    const [x, y, z] = this.origin
    await site.load(-4, -4, 12, 18)
    await world.all(['zombie', 'frostbite', 'item'].map(type => `kill @e[type=${type},x=${x - 4},y=${y - DROP - 3},z=${z - 4},dx=18,dy=${DROP + 14},dz=24]`))
    for (let a = -DROP - 2; a <= 9; a += 20) await site.fill([[-3, a, -3, 11, Math.min(9, a + 19), 16, 'air']])
    await site.fill([
      [-1, -3, -1, 9, TOP + 1, 14, 'stone_bricks'], // everything is cut out of this block, so it is dark inside
      [0, 0, 0, 8, TOP, 8, 'air'], // the spawner room
      [0, 0, SNOW[0], 8, TOP, 11, 'air'],
      [0, -2, SNOW[0], 8, -1, SNOW[1], 'powder_snow'],
      [-1, -DROP - 1, 10, 9, -3, 12, 'stone_bricks'], [0, -DROP, 11, 8, -1, 11, 'air'], // the shaft
      [0, -DROP - 1, 11, 8, -DROP - 1, 11, 'hopper[facing=west]'], [-1, -DROP - 1, 11, -1, -DROP - 1, 11, 'chest[facing=west]'],
      [4, 0, 13, 4, 1, 13, 'air'], // the room of the egg, behind a wall. Three eggs were not better
      [0, -1, 11, 8, -1, 11, 'crimson_trapdoor[facing=south,half=top,open=true]']
    ])
    await site.set([[-1, -DROP, 11, 'glass'], [4, 0, 13, 'turtle_egg'], [4, UP, 4, 'spawner{SpawnData:{entity:{id:"minecraft:zombie"}}}']])
    await site.fill([[0, 0, 0, 8, 0, 1, 'water']]) // two rows of sources: the stream ends right at the snow
    await site.load(-4, -4, 12, 18, false)
    return site.failures
  },

  async status (world) {
    const site = world.site(this.dimension, this.origin)
    const [x, y, z] = this.origin
    const count = (type, a, b) => site.entities(`@e[type=${type},x=${x},y=${y - 3},z=${z + a},dx=8,dy=${TOP + 4},dz=${b - a}]`)
    return { zombiesInRoom: await count('zombie', 0, 7), zombiesInSnow: await count('zombie', 9, 10), frostbites: await count('frostbite', 0, 11) }
  }
}
