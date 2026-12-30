// Panic farm for one village: 3 villagers and a zombie in a glass pod, over an 11x11 floor where water carries the golems to a lava blade.
//
// Villagers only call a golem when they slept in the last 20 minutes, and they can't sleep while they see the zombie. So a
// hopper clock on the pod closes the three windows for about 18 seconds, every 4 minutes. At night they use that to sleep.
//
// Everything near the villagers is glass, because a golem never appears on glass.
const POD = 5 // height of the villagers' feet over the floor: room for a golem below, and still in its spawn range
const ARMS = [['east', 1, 0], ['west', -1, 0], ['south', 0, 1]]
const stacks = Array.from({ length: 5 }, (_, i) => `{Slot:${i}b,id:"minecraft:cobblestone",count:64}`).join()

export const iron = {
  title: 'Iron pod',
  product: 'iron_ingot',
  expected: { low: 240, high: 400, text: '240 to 400 ingots an hour' },
  dimension: 'minecraft:overworld',
  origin: [0, 71, 0], // the middle of the floor, 8 above the ground so that no golem appears there
  player: ['afk_farm_field', [30, 64, 20]], // the same one as for the sugar cane
  containers: [[0, 0, 0], [0, -1, 0], [1, -1, 0]],

  async build (world) {
    const site = world.site(this.dimension, this.origin)
    await site.load(-12, -12, 12, 12)
    const [x, y, z] = this.origin
    const near = `x=${x - 12},y=${y - 7},z=${z - 12},dx=24,dy=24,dz=24`
    await world.all(['villager', 'zombie', 'iron_golem', 'item'].map(type => `kill @e[type=${type},${near}]`))
    await site.fill([[-10, -7, -10, 10, 16, 10, 'air']])

    // Floor, rim, hopper with a double chest below, water in the corners and the lava blade
    await site.fill([
      [-5, 0, -5, 5, 0, 5, 'smooth_stone'], [-5, 1, -5, 5, 2, 5, 'glass'], [-4, 1, -4, 4, 2, 4, 'air'],
      [0, -1, 0, 0, -1, 0, 'chest[facing=south,type=right]'], [1, -1, 0, 1, -1, 0, 'chest[facing=south,type=left]'], [0, 0, 0, 0, 0, 0, 'hopper[facing=down]'],
      ...[[0, 1, 0], [1, 2, 0], [-1, 2, 0], [0, 2, 1], [0, 2, -1]].map(([a, b, c]) => [a, b, c, a, b, c, 'crimson_fence_gate[facing=south,open=true]'])
    ])
    await site.set([[0, 2, 0, 'lava'], [4, 1, 4, 'water'], [4, 1, -4, 'water'], [-4, 1, 4, 'water'], [-4, 1, -4, 'water']])

    // The pod. A solid glass block first, then the rooms are cut out of it.
    const p = POD
    await site.fill([
      [-5, p - 1, -1, 5, p + 3, 1, 'glass'], [-1, p - 1, 1, 1, p + 3, 5, 'glass'], // the arms
      [-4, p + 3, -6, 4, p + 3, -1, 'glass'], // under the clock
      [0, p - 1, 0, 0, p - 1, 0, 'smooth_stone_slab[type=bottom]'], [0, p, 0, 0, p + 1, 0, 'air'], [0, p + 2, 0, 0, p + 3, 0, 'smooth_stone']
    ])
    for (const [facing, dx, dz] of ARMS) {
      await site.fill([
        [2 * dx, p, 2 * dz, 4 * dx, p + 2, 4 * dz, 'air'], // the room
        [dx, p + 1, dz, dx, p + 1, dz, 'air'], // the window
        [dx, p + 2, dz, dx, p + 2, dz, 'smooth_stone'], [dx, p + 3, dz, dx, p + 3, dz, 'sticky_piston[facing=down]']
      ])
      await site.set([[3 * dx, p, 3 * dz, `white_bed[facing=${facing},part=foot]`], [4 * dx, p, 4 * dz, `white_bed[facing=${facing},part=head]`]])
    }

    // The clock. Hoppers A and B pass 320 blocks back and forth. A comparator is on while A is nearly full.
    const c = p + 4
    const cross = 'redstone_wire[north=side,east=side,south=side,west=side]'
    await site.set([
      [0, c, 0, cross], [0, c, -1, 'repeater[facing=north]'], [0, c, -2, 'comparator[facing=north,mode=compare]'],
      [2, c, -1, 'redstone_block'], [1, c, -1, cross], [1, c, -2, cross],
      [-1, c, -3, 'comparator[facing=east]'], [-2, c, -3, 'smooth_stone'], [-2, c, -4, cross],
      [2, c, -3, 'comparator[facing=west]'], [3, c, -3, 'smooth_stone'], [3, c, -4, cross],
      [0, c, -4, 'redstone_block'], [-1, c, -4, 'sticky_piston[facing=east]'], [2, c, -4, 'sticky_piston[facing=west]'],
      [1, c, -3, 'hopper[facing=west]'], [0, c, -3, `hopper[facing=east]{Items:[${stacks}]}`]
    ])
    await site.fill([[-4, c + 1, -6, 4, c + 1, 1, 'glass']]) // nothing can stand on the clock

    for (const [, dx, dz] of ARMS) await site.summon('villager', 2 * dx + 0.5, p, 2 * dz + 0.5)
    await site.summon('zombie', 0.5, p - 0.5, 0.5, '{PersistenceRequired:1b,IsBaby:0b,CanPickUpLoot:0b,CustomName:"Walter"}')
    await world.send('time set 12000') // new villagers do nothing before their first night
    await site.load(-12, -12, 12, 12, false)
    return site.failures
  },

  async status (world) {
    const site = world.site(this.dimension, this.origin)
    const [x, y, z] = this.origin
    const near = `x=${x - 10},y=${y - 2},z=${z - 10},dx=20,dy=16,dz=20`
    const [villagers, zombies, golems] = await Promise.all(['villager', 'zombie', 'iron_golem'].map(t => site.entities(`@e[type=${t},${near}]`)))
    const slept = await world.send(`${site.run}execute as @e[type=villager,${near}] run data get entity @s Brain.memories."minecraft:last_slept".value`)
    return { villagers, zombies, golems, slept }
  }
}
