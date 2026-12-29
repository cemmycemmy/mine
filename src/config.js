import 'dotenv/config'

const env = process.env
const num = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback)

export const config = {
  deepseek: {
    apiKey: env.DEEPSEEK_API_KEY?.trim() || '',
    baseUrl: (env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, ''),
    model: env.DEEPSEEK_MODEL || 'deepseek-flash'
  },
  server: {
    host: env.MC_HOST || '127.0.0.1',
    port: num(env.MC_PORT, 25570),
    version: env.MC_VERSION || '1.21.1'
  },
  rcon: {
    host: env.RCON_HOST || '127.0.0.1',
    port: num(env.RCON_PORT, 25580),
    password: env.RCON_PASSWORD || 'local-arena-only'
  },
  matchMs: num(env.MATCH_SECONDS, 60) * 1000,
  decisionMs: num(env.DECISION_INTERVAL_MS, 5000),
  recorder: env.RECORDER || 'obs',
  video: {
    size: /^\d+x\d+$/.test(env.VIDEO_SIZE) ? env.VIDEO_SIZE : '1920x1080',
    fps: num(env.VIDEO_FPS, 60)
  },
  obs: { url: env.OBS_URL || 'ws://127.0.0.1:4455', password: env.OBS_PASSWORD || undefined },
  spectator: env.SPECTATOR_NAME?.trim() || '',
  outputDir: 'output',
  fighters: [
    { name: 'Bot1', color: '#ff5a4f', style: 'a reckless brawler who loves to charge in' },
    { name: 'Bot2', color: '#4fb3ff', style: 'a cunning opportunist who picks off the weakest opponent' },
    { name: 'Bot3', color: '#ffd04f', style: 'a cautious duelist who retreats when hurt, then strikes back' }
  ]
}
