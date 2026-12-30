import 'dotenv/config'

const env = process.env
const num = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback)

export const settings = {
  rcon: {
    host: env.FARMS_HOST || env.SERVER_ADDRESS || '127.0.0.1',
    port: num(env.FARMS_RCON_PORT, 25582),
    password: env.FARMS_RCON_PASSWORD || env.RCON_PASSWORD || 'local-arena-only'
  },
  outputDir: 'output/farms'
}
