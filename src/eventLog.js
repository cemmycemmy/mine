import { EventEmitter } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

// Records timestamped match events and rewrites match_events.json after each one,
// so the log survives a crash. Also emits 'event' for the video overlay.
export class EventLog extends EventEmitter {
  constructor (dir, meta, fileName = 'match_events.json') {
    super()
    mkdirSync(dir, { recursive: true })
    this.file = path.join(dir, fileName)
    this.meta = meta
    this.events = []
    this.startedAt = null
  }

  start () {
    this.startedAt = Date.now()
    this.add('match_start')
  }

  add (type, data = {}) {
    const now = Date.now()
    const event = {
      timestamp: new Date(now).toISOString(),
      matchTime: this.startedAt ? (now - this.startedAt) / 1000 : null,
      type,
      ...data
    }
    this.events.push(event)
    console.log(`[${event.matchTime?.toFixed(1) ?? 'setup'}] ${type} ${JSON.stringify(data)}`)
    this.save()
    this.emit('event', event)
  }

  save () {
    writeFileSync(this.file, JSON.stringify({ ...this.meta, events: this.events }, null, 2))
  }
}
