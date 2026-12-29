import mineflayer from 'mineflayer'
import pathfinderPkg from 'mineflayer-pathfinder'
import pvpPkg from 'mineflayer-pvp'
import { ARENA } from './arena.js'

const { pathfinder, Movements, goals } = pathfinderPkg

export class Fighter {
  constructor (profile, server) {
    Object.assign(this, profile) // name, color, style
    this.alive = true
    this.health = 20
    this.lastAttacker = null
    this.bot = mineflayer.createBot({ ...server, username: profile.name, auth: 'offline', hideErrors: true, viewDistance: 'short' })
    this.bot.loadPlugin(pathfinder)
    this.bot.loadPlugin(pvpPkg.plugin)
  }

  async ready () {
    await new Promise((resolve, reject) => {
      this.bot.once('spawn', resolve)
      this.bot.once('error', reject)
      this.bot.once('kicked', reason => reject(new Error(`${this.name} kicked: ${JSON.stringify(reason)}`)))
    })
    const moves = new Movements(this.bot)
    moves.canDig = false
    moves.allow1by1towers = false
    moves.scafoldingBlocks = []
    this.bot.pathfinder.setMovements(moves)
    this.bot.pvp.movements = moves
  }

  get position () { return this.bot.entity.position }

  // What the brain sees.
  state (rivals) {
    const round = n => Math.round(n * 10) / 10
    return {
      name: this.name,
      health: round(this.health),
      lastAttacker: this.lastAttacker,
      opponents: rivals.map(r => ({
        name: r.name,
        health: round(r.health),
        distance: round(this.position.distanceTo(r.position))
      }))
    }
  }

  act (decision, rivals) {
    if (!this.alive) return
    if (decision.chat) this.bot.chat(decision.chat)
    if (decision.action === 'attack') return this.attack(this.bot.players[decision.target]?.entity)
    this.stop()
    if (decision.action === 'flee') {
      const { x, z } = this.safestSpot(rivals)
      this.bot.pathfinder.setGoal(new goals.GoalNear(x, ARENA.y, z, 1))
    }
  }

  attack (target) {
    const { pvp, pathfinder } = this.bot
    if (!target || (target === pvp.target && pathfinder.goal)) return // already on it
    this.stop()
    pvp.attack(target)
  }

  // The spot near the wall that is farthest from the closest rival.
  safestSpot (rivals) {
    const spots = Array.from({ length: 12 }, (_, i) => ({
      x: Math.round(Math.cos(i * Math.PI / 6) * (ARENA.radius - 3)),
      z: Math.round(Math.sin(i * Math.PI / 6) * (ARENA.radius - 3))
    }))
    const clearance = s => Math.min(...rivals.map(r => Math.hypot(r.position.x - s.x, r.position.z - s.z)))
    return spots.reduce((best, s) => (clearance(s) > clearance(best) ? s : best))
  }

  // forceStop, not pvp.stop(): that one waits up to 5s and then clears any newer goal too.
  stop () {
    this.bot.pvp.forceStop()
    this.bot.pathfinder.setGoal(null)
  }

  disengage (name) {
    if (this.bot.pvp.target?.username === name) this.stop()
  }

  quit () { this.bot.quit() }
}
