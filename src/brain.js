const ACTIONS = ['attack', 'flee', 'hold']

const LINES = {
  attack: ["You're going down, {t}!", 'Coming for you, {t}!', 'Nowhere to hide, {t}.', '{t}, is that all you have?'],
  flee: ['Tactical retreat!', 'I need a second...', "Can't catch me!"]
}
const pick = list => list[Math.floor(Math.random() * list.length)]

function systemPrompt (fighter) {
  return `You control ${fighter.name}, ${fighter.style}, in a Minecraft free-for-all. The last bot standing wins.
Every few seconds you get the state of the fight. Reply with one json object and nothing else:
{"action": "attack", "target": "<opponent name>", "chat": "<optional taunt, under 60 characters>"}
{"action": "flee", "chat": "<optional>"}
{"action": "hold", "chat": "<optional>"}
"target" must be one of the listed opponents. Health runs from 0 to 20 and does not regenerate. Keep chat playful and clean.`
}

// Only accept known actions and living targets; model output is untrusted input.
export function parseDecision (text, state) {
  const raw = JSON.parse(text)
  if (!ACTIONS.includes(raw?.action)) throw new Error(`unknown action: ${raw?.action}`)
  if (raw.action === 'attack' && !state.opponents.some(o => o.name === raw.target)) {
    throw new Error(`invalid target: ${raw.target}`)
  }
  const chat = typeof raw.chat === 'string'
    ? raw.chat.replace(/[^\x20-\x7e]/g, '').replace(/^[\s/]+/, '').slice(0, 80) // never a /command
    : ''
  return { action: raw.action, ...(raw.action === 'attack' && { target: raw.target }), ...(chat && { chat }) }
}

async function askDeepSeek (cfg, fighter, state, timeoutMs) {
  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      messages: [
        { role: 'system', content: systemPrompt(fighter) },
        { role: 'user', content: JSON.stringify(state) }
      ],
      response_format: { type: 'json_object' },
      thinking: { type: 'disabled' }, // keeps replies fast enough for a 5s loop
      temperature: 1,
      max_tokens: 200
    })
  })
  if (!res.ok) throw new Error(`DeepSeek HTTP ${res.status}`)
  const body = await res.json()
  return parseDecision(body.choices?.[0]?.message?.content ?? '', state)
}

// Used when there is no API key, or when a call fails or returns something invalid.
function scriptedDecision (state) {
  const { health, opponents } = state
  if (health <= 7 && Math.random() < 0.5) {
    return { action: 'flee', ...(Math.random() < 0.6 && { chat: pick(LINES.flee) }) }
  }
  const by = Math.random() < 0.6 ? 'distance' : 'health'
  const target = [...opponents].sort((a, b) => a[by] - b[by])[0].name
  return {
    action: 'attack',
    target,
    ...(Math.random() < 0.6 && { chat: pick(LINES.attack).replace('{t}', target) })
  }
}

export function createBrain (cfg, timeoutMs) {
  return {
    mode: cfg.apiKey ? `deepseek:${cfg.model}` : 'scripted',
    async decide (fighter, state) {
      if (!cfg.apiKey) return { ...scriptedDecision(state), source: 'scripted' }
      try {
        return { ...(await askDeepSeek(cfg, fighter, state, timeoutMs)), source: 'deepseek' }
      } catch (err) {
        return { ...scriptedDecision(state), source: 'scripted', error: err.message }
      }
    }
  }
}
