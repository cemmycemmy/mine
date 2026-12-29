import OBSWebSocket from 'obs-websocket-js'

// Records whatever the current OBS scene shows (your Minecraft window).
export async function createObsRecorder (cfg) {
  const obs = new OBSWebSocket()
  try {
    await obs.connect(cfg.url, cfg.password)
  } catch (err) {
    throw new Error(`Cannot reach OBS at ${cfg.url}. Is OBS open with its WebSocket server enabled? (${err.message})`)
  }
  return {
    async start () {
      const { outputActive } = await obs.call('GetRecordStatus')
      if (outputActive) throw new Error('OBS is already recording. Stop that recording first.')
      await obs.call('StartRecord')
    },
    async stop () {
      const { outputPath } = await obs.call('StopRecord')
      return outputPath
    },
    close: () => obs.disconnect()
  }
}
