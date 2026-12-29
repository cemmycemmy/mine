import mineflayer from 'mineflayer'
import { GROUND } from '../buildSite.js'
import { renderVideo } from './render.js'

const SAMPLE_MS = 50
const CHUNKS = 6
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// Films a build as a time-lapse: records the real positions and block changes, then draws the video.
export async function createBuildFilm ({ server, send, builders, blocks, palette, video, filmMs, file }) {
  const camera = mineflayer.createBot({ ...server, username: 'Camera', auth: 'offline', hideErrors: true, viewDistance: 'short' })
  await new Promise((resolve, reject) => { camera.once('spawn', resolve); camera.once('error', reject) })
  camera.physicsEnabled = false
  await send('gamemode spectator Camera')
  await send(`tp Camera 0 ${GROUND + 20} 0`)
  const world = await snapshot(camera)

  const owner = new Map(blocks.map(b => [b.position.toString(), b]))
  const placed = new Map()
  const samples = []
  const chat = []
  let startedAt, sampler
  const now = () => Date.now() - startedAt

  camera.on('blockUpdate', (_, block) => {
    const key = block.position.toString()
    const wanted = owner.get(key)
    if (startedAt && wanted?.block === block.name && !placed.has(key)) {
      const { x, y, z } = block.position
      placed.set(key, { x, y, z, i: wanted.i, type: palette.indexOf(block.name), t: now() })
    }
  })
  const sample = () => samples.push({
    t: now(),
    fighters: builders.map(({ bot }) => {
      const { x, y, z } = bot.entity.position
      return { x, y, z, yaw: bot.entity.yaw, health: 20, walked: 0, pace: 0 }
    })
  })

  return {
    placedCount: () => placed.size,
    say: (name, message) => chat.push({ t: now(), name, message }),
    start () {
      startedAt = Date.now()
      sample()
      sampler = setInterval(sample, SAMPLE_MS)
    },
    async stop () {
      clearInterval(sampler)
      const speed = Math.max(1, now() / filmMs)
      const scale = list => list.map(item => ({ ...item, t: item.t / speed }))
      const done = scale([...placed.values()]).sort((a, b) => a.t - b.t)
      const timeline = {
        scene: 'build',
        title: 'Building the Eiffel Tower',
        fighters: builders.map(({ name, color }) => ({ name, color })),
        samples: direct(scale(samples), done, done.at(-1)?.t ?? 0),
        blocks: done,
        palette,
        total: blocks.length,
        speed,
        ground: GROUND,
        chat: scale(chat),
        swings: done.map(({ i, t }) => ({ i, t })),
        hurts: [],
        deaths: []
      }
      return renderVideo({ timeline, world, version: camera.version, viewDistance: CHUNKS + 1, file, ...video })
    },
    close () {
      clearInterval(sampler)
      camera.quit()
    }
  }
}

// The site as it looks before building. The blocks themselves are animated by page.js.
async function snapshot (camera) {
  const columns = new Map()
  let steady = 0
  while (steady < 6) {
    const before = columns.size
    for (let x = -CHUNKS; x < CHUNKS; x++) {
      for (let z = -CHUNKS; z < CHUNKS; z++) {
        const key = `${x * 16},${z * 16}`
        const column = camera.world.getColumn(x, z)
        if (column && !columns.has(key)) columns.set(key, column)
      }
    }
    steady = columns.size > 50 && columns.size === before ? steady + 1 : 0
    await sleep(500)
  }
  const saved = new Map([...columns].map(([key, column]) => [key, column.toJson()]))
  console.log(`Site: ${saved.size} chunks`)
  return {
    async getColumnAt ({ x, z }) {
      const json = saved.get(`${x},${z}`)
      return json && { toJson: () => json }
    }
  }
}

// Camera plan: a wide orbit that backs away as the tower grows, with close-ups of the builders in between.
const CLOSE_UPS = [[0.07, 0.15, 0], [0.27, 0.34, 1], [0.5, 0.57, 2], [0.76, 0.84, 3]]

function direct (samples, blocks, finishedAt) {
  let height = 4
  let top = 0
  let next = 0
  let close = null
  return samples.map(sample => {
    while (next < blocks.length && blocks[next].t <= sample.t) top = Math.max(top, blocks[next++].y - GROUND)
    height += (Math.max(4, top) - height) * 0.01
    const progress = finishedAt ? sample.t / finishedAt : 0
    const shot = CLOSE_UPS.find(([from, to]) => progress >= from && progress < to)

    if (shot) {
      const bot = sample.fighters[shot[2]]
      if (close?.shot !== shot) close = { shot, x: bot.x, y: bot.y, z: bot.z }
      for (const axis of ['x', 'y', 'z']) close[axis] += (bot[axis] - close[axis]) * 0.06
      const bearing = Math.atan2(close.z, close.x) + 0.45
      const camera = {
        shot: shot[2] + 1,
        eye: [close.x + Math.cos(bearing) * 9, close.y + 4, close.z + Math.sin(bearing) * 9],
        focus: [close.x, close.y + 0.5, close.z]
      }
      return { ...sample, camera }
    }

    const angle = 0.6 + sample.t / 1000 * 0.11
    const distance = 30 + height * 0.72
    return {
      ...sample,
      camera: {
        shot: 0,
        eye: [Math.cos(angle) * distance, GROUND + 7 + height * 0.42, Math.sin(angle) * distance],
        focus: [0, GROUND + 1 + height * 0.5, 0]
      }
    }
  })
}
