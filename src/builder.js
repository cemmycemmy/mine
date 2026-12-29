import mineflayer from 'mineflayer'
import { Vec3 } from 'vec3'

const PLACE_MS = 85
const FLY_SPEED = 0.6 // blocks per tick
const EYE = 1.62
const UP = new Vec3(0, 1, 0)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// A creative-mode bot that flies around the tower and places its share of the blocks.
export class Builder {
  constructor (profile, server) {
    Object.assign(this, profile) // name, color
    this.placed = 0
    this.bot = mineflayer.createBot({ ...server, username: this.name, auth: 'offline', hideErrors: true, viewDistance: 'short' })
  }

  async ready () {
    await new Promise((resolve, reject) => {
      this.bot.once('spawn', resolve)
      this.bot.once('error', reject)
      this.bot.once('kicked', reason => reject(new Error(`${this.name} kicked: ${JSON.stringify(reason)}`)))
    })
    this.bot.physicsEnabled = false // it flies, so no gravity
    this.wings = setInterval(() => this.fly(), 50)
  }

  get position () { return this.bot.entity.position }

  fly () {
    if (!this.goal) return
    const step = this.goal.minus(this.position)
    if (step.y > 0.2) step.x = step.z = 0 // rise above the new blocks before moving across them
    const distance = step.norm()
    this.position.add(distance > FLY_SPEED ? step.scaled(FLY_SPEED / distance) : step)
  }

  async flyTo (goal, timeoutMs = 15000) {
    this.goal = goal
    const deadline = Date.now() + timeoutMs
    while (this.position.distanceTo(goal) > 0.1 && Date.now() < deadline) await sleep(25)
  }

  async build (blocks, palette) {
    await this.flyTo(this.position.offset(0, 3, 0)) // lift off first, so nobody blocks the bottom layer
    const layers = Map.groupBy(blocks, b => b.position.y)
    for (const layer of layers.values()) {
      let todo = layer
      for (let attempt = 0; todo.length && attempt < 6; attempt++) {
        for (const block of this.shortestWalk(todo)) await this.place(block, palette)
        await sleep(150)
        todo = todo.filter(b => this.bot.blockAt(b.position)?.name !== b.block)
      }
      this.placed += layer.length - todo.length
    }
  }

  shortestWalk (blocks) {
    const left = [...blocks]
    const path = []
    let here = this.position
    while (left.length) {
      const distance = b => (b.position.x - here.x) ** 2 + (b.position.z - here.z) ** 2
      const next = left.reduce((best, b, i) => (distance(b) < distance(left[best]) ? i : best), 0)
      path.push(left[next])
      here = left.splice(next, 1)[0].position
    }
    return path
  }

  async place ({ position, block }, palette) {
    // Hover just above the layer, a little further out than the block, so bots never stand in the way.
    const centre = position.offset(0.5, 0.5, 0.5)
    const outward = new Vec3(centre.x, 0, centre.z).unit()
    this.goal = centre.plus(outward.scaled(1.6)).offset(0, 1.3, 0)
    const eye = () => this.position.offset(0, EYE, 0)
    const deadline = Date.now() + 5000 // if something is in the way, build() tries again
    while (eye().distanceTo(centre) > 4 && Date.now() < deadline) await sleep(20)

    const slot = palette.indexOf(block)
    if (this.bot.quickBarSlot !== slot) this.bot.setQuickBarSlot(slot)
    const aim = centre.minus(eye())
    this.bot.look(Math.atan2(-aim.x, -aim.z), Math.atan2(aim.y, Math.hypot(aim.x, aim.z)), true)
    await this.bot._genericPlace({ position }, UP, { forceLook: 'ignore', swingArm: 'right' })
    await sleep(PLACE_MS)
  }

  quit () {
    clearInterval(this.wings)
    this.bot.quit()
  }
}
