// An Eiffel Tower at 1 block = 4 metres: 31 blocks wide and 83 tall.
// Returns [{ x, y, z, block }], relative to the centre of the base, ordered from the ground up.

const IRON = 'exposed_cut_copper' // close to the real tower's "Eiffel brown"
const DECK = 'smooth_stone'
const RAIL = 'cut_copper'
const FOOT = 'stone_bricks'

const FIRST = 14 // first floor, 57 m
const SECOND = 29 // second floor, 115 m
const MERGE = 42 // the four legs become one shaft
const TOP = 69 // top floor, 276 m
const TIP = 82

// [height, half-width of the tower, thickness of a leg]
const PROFILE = [[0, 15, 6], [FIRST, 9, 4], [SECOND, 5, 3], [MERGE, 3, 3], [TOP, 1.5, 1.5], [TIP, 0, 0]]

function profile (y) {
  const i = PROFILE.findIndex(([h]) => h >= y)
  const [h1, half1, leg1] = PROFILE[i]
  const [h0, half0, leg0] = PROFILE[Math.max(0, i - 1)]
  const k = h1 === h0 ? 0 : (y - h0) / (h1 - h0)
  return { half: Math.round(half0 + (half1 - half0) * k), leg: Math.round(leg0 + (leg1 - leg0) * k) }
}

export function eiffelTower () {
  const blocks = new Map()
  const put = (x, y, z, block) => blocks.set(`${x},${y},${z}`, { x, y, z, block })

  // One lattice layer: corner posts, crossing diagonals on the outside, and a closed ring every few layers.
  // Wide legs get posts two blocks thick, so they stay connected while the legs lean inwards.
  const lattice = (x0, x1, z0, z1, y, period) => {
    const step = y % period
    const ring = step === 0
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const onX = x === x0 || x === x1
        const onZ = z === z0 || z === z1
        if (!onX && !onZ) continue
        const along = onX ? z - z0 : x - x0
        const width = onX ? z1 - z0 : x1 - x0
        const post = width >= 4 ? 1 : 0
        const outside = onX ? Math.abs(x) === Math.max(Math.abs(x0), Math.abs(x1)) : Math.abs(z) === Math.max(Math.abs(z0), Math.abs(z1))
        const diagonal = Math.round(step / period * width)
        const braced = outside && (along === diagonal || along === width - diagonal)
        if (ring || along <= post || along >= width - post || braced) put(x, y, z, IRON)
      }
    }
  }
  const square = (outer, inner, y, block) => {
    for (let x = -outer; x <= outer; x++) {
      for (let z = -outer; z <= outer; z++) {
        const edge = Math.max(Math.abs(x), Math.abs(z))
        if (edge >= inner) put(x, y, z, block)
      }
    }
  }

  for (let y = 0; y < TOP; y++) {
    const { half, leg } = profile(y)
    if (y >= MERGE) {
      lattice(-half, half, -half, half, y, 4)
      continue
    }
    const near = half - leg
    for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const [x0, x1] = [near * sx, half * sx].sort((a, b) => a - b)
      const [z0, z1] = [near * sz, half * sz].sort((a, b) => a - b)
      if (y === 0) {
        for (let x = x0 - 1; x <= x1 + 1; x++) for (let z = z0 - 1; z <= z1 + 1; z++) put(x, y, z, FOOT)
      } else lattice(x0, x1, z0, z1, y, Math.max(3, leg))
    }
  }

  // The decorative arches between the legs, just under the first floor.
  const R = 9
  for (let x = -R; x <= R; x++) {
    const top = 4 + Math.round(8 * Math.sqrt(1 - (x / (R + 0.5)) ** 2))
    const below = 4 + Math.round(8 * Math.sqrt(Math.max(0, 1 - ((Math.abs(x) + 1) / (R + 0.5)) ** 2)))
    for (let y = Math.min(top, below + 1); y <= top; y++) {
      const { half } = profile(y)
      for (const side of [-half, half]) {
        put(x, y, side, IRON)
        put(side, y, x, IRON)
      }
    }
  }

  // Floors with railings. The first is open in the middle, like the real one.
  const first = profile(FIRST).half + 1
  square(first, first - 5, FIRST, DECK)
  square(first, first, FIRST + 1, RAIL)
  const second = profile(SECOND).half + 1
  square(second, 0, SECOND, DECK)
  square(second, second, SECOND + 1, RAIL)
  square(3, 0, TOP, DECK)
  square(3, 3, TOP + 1, RAIL)

  // Cabin, dome and antenna.
  for (const y of [TOP + 1, TOP + 2]) square(1, 1, y, IRON)
  square(1, 0, TOP + 3, IRON)
  for (let y = TOP + 4; y < TIP; y++) put(0, y, 0, IRON)
  put(0, TIP, 0, 'glowstone')

  return [...blocks.values()].sort((a, b) => a.y - b.y)
}
