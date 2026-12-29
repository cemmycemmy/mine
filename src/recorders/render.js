import { spawn } from 'node:child_process'
import { EventEmitter, once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import viewerPkg from 'prismarine-viewer'
import puppeteer from 'puppeteer-core'
import { Vec3 } from 'vec3'

const VIEWER_PORT = 3007
const PAGE_SCRIPT = readFileSync(new URL('./page.js', import.meta.url), 'utf8')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// Draws a recorded timeline frame by frame, split over several browsers, and joins the parts into one video.
export async function renderVideo ({ timeline, world, version, viewDistance, file, size, fps }) {
  const [width, height] = size.split('x').map(Number)
  const frames = Math.floor(timeline.samples.at(-1).t / 1000 * fps)
  const workers = Math.max(1, Math.min(8, Math.floor(os.availableParallelism() / 6)))
  console.log(`Rendering ${frames} frames at ${width}x${height}, ${fps} fps, with ${workers} worker(s) ...`)
  const began = Date.now()

  // prismarine-viewer serves the terrain, plus one still figure per bot that page.js animates.
  const stage = Object.assign(new EventEmitter().setMaxListeners(0), {
    username: 'Stage',
    version,
    world,
    entity: { position: new Vec3(0, 80, 0), yaw: 0, pitch: -1 },
    entities: Object.fromEntries(timeline.fighters.map(({ name }, i) => [i, {
      id: i + 1, name: 'player', username: name, width: 0.6, height: 1.8, position: { x: 0, y: 65, z: 0 }
    }]))
  })
  viewerPkg.mineflayer(stage, { port: VIEWER_PORT, firstPerson: true, viewDistance })

  const temp = mkdtempSync(path.join(os.tmpdir(), 'match-'))
  // Each worker has its own browser, because one browser draws all its pages on a single thread.
  const browsers = await Promise.all(Array.from({ length: workers }, () => puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    defaultViewport: { width, height },
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  })))
  try {
    const pages = await Promise.all(browsers.map(browser => openPage(browser, timeline.fighters.length)))
    stage.emit('move') // switches every page from mouse control to a fixed camera
    await Promise.all(pages.map(page => preparePage(page, timeline)))

    let done = 0
    const progress = setInterval(() => console.log(`  ${Math.round(done / frames * 100)}%`), 15000)
    const parts = await Promise.all(pages.map((page, i) => renderPart({
      page,
      fps,
      from: Math.floor(frames * i / workers),
      to: Math.floor(frames * (i + 1) / workers),
      file: path.join(temp, `${i}.mp4`),
      onFrame: () => done++
    }))).finally(() => clearInterval(progress))

    const list = path.join(temp, 'parts.txt')
    writeFileSync(list, parts.map(p => `file '${p}'`).join('\n'))
    await finished(ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', file]))
    console.log(`Rendered in ${Math.round((Date.now() - began) / 1000)}s`)
    return file
  } finally {
    await Promise.all(browsers.map(browser => browser.close()))
    stage.viewer.close()
    rmSync(temp, { recursive: true, force: true })
  }
}

async function openPage (browser, fighterCount) {
  const [page] = await browser.pages()
  page.on('pageerror', err => console.warn('viewer page:', err.message))
  await page.evaluateOnNewDocument(PAGE_SCRIPT)
  await page.goto(`http://127.0.0.1:${VIEWER_PORT}`)
  await arenaLoaded(page, fighterCount)
  return page
}

async function preparePage (page, timeline) {
  await sleep(500)
  for (let i = 0; i < 5; i++) { // let the viewer finish its own camera move
    await page.evaluate(() => window.stage.runViewer())
    await sleep(50)
  }
  await page.evaluate(data => window.stage.prepare(data), timeline)
}

async function renderPart ({ page, fps, from, to, file, onFrame }) {
  const encoder = ffmpeg(['-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-threads', '4', '-pix_fmt', 'yuv420p', file])
  const encoded = finished(encoder)
  const devtools = await page.createCDPSession()
  for (let frame = from; frame < to; frame++) {
    await page.evaluate(t => window.stage.drawFrame(t), frame * 1000 / fps)
    const { data } = await devtools.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 })
    if (!encoder.stdin.write(Buffer.from(data, 'base64'))) await once(encoder.stdin, 'drain')
    onFrame()
  }
  encoder.stdin.end()
  await encoded
  return file
}

// Ready once every fighter exists and no new terrain has appeared for two seconds.
async function arenaLoaded (page, fighterCount) {
  let previous = 0
  let steady = 0
  for (let i = 0; i < 240; i++) {
    const { actors, objects } = await page.evaluate(() => window.stage.progress())
    steady = actors === fighterCount && objects > fighterCount + 10 && objects === previous ? steady + 1 : 0
    if (steady === 8) return
    previous = objects
    await sleep(250)
  }
  throw new Error('the arena did not finish loading in the viewer')
}

function ffmpeg (args) {
  return spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: ['pipe', 'inherit', 'inherit'] })
}

async function finished (child) {
  const [code] = await once(child, 'exit')
  if (code !== 0) throw new Error(`ffmpeg exited with code ${code}`)
}
