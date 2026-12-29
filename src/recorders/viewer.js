import path from 'node:path'
import mineflayer from 'mineflayer'
import { ARENA } from '../arena.js'
import { renderVideo } from './render.js'

const SAMPLE_MS = 50 // one server tick

// Films the match without a Minecraft client or GPU. Movement is saved while the match runs, and
// afterwards every video frame is drawn from it, so a slow PC takes longer but never drops frames.
export async function createViewerRecorder ({ server, arena, log, outputDir, fighters, matchMs, brainMode, video }) {
  // An invisible spectator, connected only to receive the arena's blocks.
  const camera = mineflayer.createBot({ ...server, username: 'Camera', auth: 'offline', hideErrors: true, viewDistance: 'short' })
  await new Promise((resolve, reject) => { camera.once('spawn', resolve); camera.once('error', reject) })
  camera.physicsEnabled = false
  await arena.spectate('Camera')

  const timeline = {
    brainMode,
    matchMs,
    fighters: fighters.map(({ name, color }) => ({ name, color })),
    samples: [],
    swings: [],
    hurts: [],
    deaths: [],
    chat: [],
    start: 0,
    end: null
  }
  let startedAt, sampler
  const now = () => Date.now() - startedAt
  const indexOf = name => fighters.findIndex(f => f.name === name)

  fighters.forEach((f, i) => f.bot.on('attackedTarget', () => { if (startedAt) timeline.swings.push({ i, t: now() }) }))
  log.on('event', event => {
    if (!startedAt) return
    const t = now()
    if (event.type === 'match_start') timeline.start = t
    if (event.type === 'match_end') timeline.end = { t, winner: event.winner }
    if (event.type === 'chat') timeline.chat.push({ t, name: event.player, message: event.message })
    if (event.type === 'damage') timeline.hurts.push({ t, i: indexOf(event.player) })
    if (event.type === 'death') timeline.deaths.push({ t, i: indexOf(event.player), killer: event.killer })
  })

  const shot = createCameraRig()
  const sample = () => {
    const previous = timeline.samples.at(-1)
    const states = fighters.map((f, i) => {
      const before = previous?.fighters[i]
      if (!f.alive) return { ...before, health: 0, pace: 0 }
      const { x, y, z } = f.position
      const step = before ? Math.hypot(x - before.x, z - before.z) : 0
      return {
        x, y, z,
        yaw: f.bot.entity.yaw,
        health: f.health,
        walked: (before?.walked ?? 0) + step,
        pace: (before?.pace ?? 0) * 0.7 + Math.min(1, step / 0.2) * 0.3
      }
    })
    timeline.samples.push({ t: now(), fighters: states, camera: shot(states.filter((_, i) => fighters[i].alive)) })
  }

  return {
    async start () {
      startedAt = Date.now()
      sample()
      sampler = setInterval(sample, SAMPLE_MS)
    },
    async stop () {
      clearInterval(sampler)
      sample()
      timeline.end ??= { t: now(), winner: null }
      return renderVideo({
        timeline,
        world: camera.world,
        version: camera.version,
        viewDistance: 3,
        file: path.join(outputDir, 'match.mp4'),
        ...video
      })
    },
    async close () {
      clearInterval(sampler)
      camera.quit()
    }
  }
}

// Slowly orbits the living fighters and stays inside the walls so they never block the view.
function createCameraRig () {
  const focus = { x: 0, z: 0, radius: 12 }
  const inside = n => Math.max(-ARENA.radius + 1.5, Math.min(ARENA.radius - 1.5, n))
  let angle = Math.PI / 4
  return alive => {
    if (alive.length) {
      const mean = axis => alive.reduce((sum, f) => sum + f[axis], 0) / alive.length
      const [x, z] = [mean('x'), mean('z')]
      const spread = Math.max(...alive.map(f => Math.hypot(f.x - x, f.z - z)))
      const ease = (from, to) => from + (to - from) * 0.05
      focus.x = ease(focus.x, x)
      focus.z = ease(focus.z, z)
      focus.radius = ease(focus.radius, Math.min(12, Math.max(6, spread + 4.5)))
    }
    angle += 0.006
    return {
      eye: [
        inside(focus.x + Math.cos(angle) * focus.radius),
        ARENA.y + focus.radius * 0.45 + 1.2,
        inside(focus.z + Math.sin(angle) * focus.radius)
      ],
      focus: [focus.x, ARENA.y + 1, focus.z]
    }
  }
}
