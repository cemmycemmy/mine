export async function createRecorder (kind, ctx) {
  if (kind === 'obs') return (await import('./obs.js')).createObsRecorder(ctx.obs)
  if (kind === 'viewer') return (await import('./viewer.js')).createViewerRecorder(ctx)
  if (kind === 'none') return { start: async () => {}, stop: async () => null, close: async () => {} }
  throw new Error(`RECORDER must be obs, viewer or none (got "${kind}")`)
}
