/* global THREE */
// Runs inside the prismarine-viewer page, before its own script. It takes over the page's
// clock so each video frame can be drawn on demand: window.stage.drawFrame(ms).
(() => {
  const pending = []
  window.requestAnimationFrame = callback => pending.push(callback)

  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    return getContext.call(this, type, type.startsWith('webgl') ? { ...options, antialias: true } : options)
  }

  // The viewer keeps its scene and camera private, so pick them up as they are created.
  let three, scene, camera
  const actors = [] // one per fighter, in timeline order
  Object.defineProperty(window, 'THREE', {
    configurable: true,
    get: () => three,
    set (lib) {
      three = lib
      const add = lib.Object3D.prototype.add
      lib.Object3D.prototype.add = function (...objects) {
        if (this.isScene) {
          scene = this
          for (const o of objects) if (o.children.some(c => c.isSprite)) actors.push({ root: o })
        }
        return add.apply(this, objects)
      }
      const update = lib.PerspectiveCamera.prototype.updateProjectionMatrix
      lib.PerspectiveCamera.prototype.updateProjectionMatrix = function () {
        camera = this
        return update.call(this)
      }
    }
  })

  const lerp = (a, b, k) => a + (b - a) * k
  const clamp01 = n => Math.min(1, Math.max(0, n))
  const last = (list, t) => list.filter(m => m.t <= t).pop()

  // ---- Fighters ----

  const PIXEL = 1 / 16
  const BONES = ['root', 'body', 'waist', 'head', 'cape', 'hat', 'leftArm', 'leftSleeve', 'leftItem', 'rightArm',
    'rightSleeve', 'rightItem', 'leftLeg', 'leftPants', 'rightLeg', 'rightPants', 'jacket']
  // Which 24-vertex box of the player model is which, and whose texture area its armour uses.
  const BOX = { body: [0, 0], head: [1, 1], leftArm: [3, 5], rightArm: [5, 5], leftLeg: [7, 9], rightLeg: [9, 9] }

  function armourLayer (skin, texture, parts, inflate) {
    const from = skin.geometry.attributes
    const out = { position: [], normal: [], uv: [], skinIndex: [], skinWeight: [] }
    const index = []
    for (const part of parts) {
      const [box, uvBox] = BOX[part]
      const corners = Array.from({ length: 24 }, (_, i) => new THREE.Vector3().fromBufferAttribute(from.position, box * 24 + i))
      const centre = new THREE.Box3().setFromPoints(corners).getCenter(new THREE.Vector3())
      const base = out.position.length / 3
      corners.forEach((p, i) => {
        for (const axis of ['x', 'y', 'z']) p[axis] += Math.sign(p[axis] - centre[axis]) * inflate
        const v = box * 24 + i
        out.position.push(p.x, p.y, p.z)
        out.normal.push(from.normal.getX(v), from.normal.getY(v), from.normal.getZ(v))
        out.uv.push(from.uv.getX(uvBox * 24 + i), from.uv.getY(uvBox * 24 + i) * 2) // armour sheets are half as tall
        out.skinIndex.push(from.skinIndex.getX(v), 0, 0, 0)
        out.skinWeight.push(1, 0, 0, 0)
      })
      for (let f = 0; f < 6; f++) index.push(...[0, 1, 2, 2, 1, 3].map(n => base + f * 4 + n))
    }
    const geometry = new THREE.BufferGeometry()
    for (const [name, data] of Object.entries(out)) {
      const size = { position: 3, normal: 3, uv: 2 }[name] ?? 4
      const Type = name === 'skinIndex' ? THREE.Uint16BufferAttribute : THREE.Float32BufferAttribute
      geometry.setAttribute(name, new Type(data, size))
    }
    geometry.setIndex(index)
    const material = new THREE.MeshLambertMaterial({ map: texture, skinning: true, alphaTest: 0.5, side: THREE.DoubleSide })
    const mesh = new THREE.SkinnedMesh(geometry, material)
    mesh.scale.copy(skin.scale)
    mesh.bind(skin.skeleton, skin.bindMatrix)
    return mesh
  }

  function nameTag (name, color) {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 160
    const ctx = canvas.getContext('2d')
    ctx.font = 'bold 110px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 20
    ctx.strokeText(name, 256, 84)
    ctx.fillStyle = color
    ctx.fillText(name, 256, 84)
    const material = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthWrite: false })
    const tag = new THREE.Sprite(material)
    tag.scale.set(1.5, 1.5 * 160 / 512, 1)
    tag.position.y = 2.35
    tag.renderOrder = 1 // after the terrain, so no holes around the text
    return tag
  }

  function dress (actor, { name, color }, textures, scene) {
    const { root } = actor
    root.remove(root.children.find(c => c.isSprite))
    actor.tag = nameTag(name, color)
    root.add(actor.tag)
    root.rotation.order = 'YXZ'

    // The model stores absolute joint positions as if they were relative. Correct them so limbs bend at the joint.
    const skin = root.children.find(c => c.isSkinnedMesh)
    const { bones, boneInverses } = skin.skeleton
    const pivots = bones.map(b => b.position.clone())
    bones.forEach((bone, i) => {
      boneInverses[i].makeTranslation(-pivots[i].x, -pivots[i].y, -pivots[i].z)
      const parent = bones.indexOf(bone.parent)
      if (parent >= 0) bone.position.sub(pivots[parent])
    })
    actor.bone = Object.fromEntries(BONES.map((n, i) => [n, bones[i]]))

    if (scene === 'build') {
      const block = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 6), new THREE.MeshLambertMaterial({ map: textures.held }))
      block.position.set(-1, -11, -4)
      actor.bone.rightArm.add(block)
      actor.tag.scale.multiplyScalar(1.3)
      actor.materials = [skin.material]
      return
    }

    const armour = [
      armourLayer(skin, textures.layer2, ['body', 'leftLeg', 'rightLeg'], 0.5),
      armourLayer(skin, textures.layer1, Object.keys(BOX), 1)
    ]
    root.add(...armour)

    const sword = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshLambertMaterial({ map: textures.sword, alphaTest: 0.5, side: THREE.DoubleSide })
    )
    sword.rotation.y = Math.PI / 2 // blade forwards and up, handle in the hand
    sword.position.set(-1, -4, -6)
    actor.bone.rightArm.add(sword)
    actor.materials = [skin, ...armour].map(m => m.material)
  }

  function poseActor (actor, i, t, a, b, k, timeline) {
    const [from, to] = [a.fighters[i], b.fighters[i]]
    const died = timeline.deaths.find(d => d.i === i && d.t <= t)
    const sinceDeath = died ? t - died.t : 0
    const { root, bone } = actor
    root.visible = sinceDeath < 1100
    actor.tag.visible = !died
    if (!root.visible) return

    root.position.set(lerp(from.x, to.x, k), lerp(from.y, to.y, k), lerp(from.z, to.z, k))
    const turn = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw))
    root.rotation.set(0, from.yaw + turn * k, clamp01(sinceDeath / 450) * Math.PI / 2)

    const stride = Math.sin(lerp(from.walked, to.walked, k) * 2.4) * lerp(from.pace, to.pace, k)
    bone.leftLeg.rotation.x = stride * 0.9
    bone.rightLeg.rotation.x = -stride * 0.9
    bone.leftArm.rotation.x = -stride * 0.7
    const swing = last(timeline.swings.filter(s => s.i === i), t)
    const phase = swing ? clamp01((t - swing.t) / 300) : 1
    bone.rightArm.rotation.x = 0.3 + stride * 0.4 + Math.sin(phase * Math.PI) * 1.3
    bone.body.rotation.y = Math.sin(phase * Math.PI) * 0.25

    const hurt = last(timeline.hurts.filter(h => h.i === i), t)
    const flash = died || (hurt && t - hurt.t < 350)
    for (const m of actor.materials) m.color.set(flash ? 0xff7070 : 0xffffff)
  }

  // ---- Blocks placed by builder bots ----

  const piles = [] // one instanced mesh per block type
  const POP_MS = 160

  function stackBlocks (timeline, textures) {
    const occupied = new Set(timeline.blocks.map(b => `${b.x},${b.y},${b.z}`))
    const sides = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
    timeline.palette.forEach((name, type) => {
      const blocks = timeline.blocks.filter(b => b.type === type)
      const Material = name === 'glowstone' ? THREE.MeshBasicMaterial : THREE.MeshLambertMaterial
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new Material({ map: textures[type] }), Math.max(1, blocks.length))
      mesh.frustumCulled = false
      blocks.forEach((b, i) => { // crowded blocks get less light, which shows the lattice better
        const crowded = sides.filter(([x, y, z]) => occupied.has(`${b.x + x},${b.y + y},${b.z + z}`)).length
        mesh.setColorAt(i, new THREE.Color().setScalar(1.12 - crowded * 0.05))
      })
      scene.add(mesh)
      piles.push({ mesh, blocks })
    })
  }

  function placeBlocks (t) {
    const matrix = new THREE.Matrix4()
    for (const { mesh, blocks } of piles) {
      let count = 0
      for (const b of blocks) {
        if (b.t > t) break
        const size = 0.4 + 0.6 * clamp01((t - b.t) / POP_MS)
        mesh.setMatrixAt(count++, matrix.makeScale(size, size, size).setPosition(b.x + 0.5, b.y + 0.5, b.z + 0.5))
      }
      mesh.count = count
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  // ---- HUD ----

  const STYLE = `
    body { margin: 0; overflow: hidden }
    #hud { position: fixed; inset: 0; font: 600 18px/1.35 system-ui, sans-serif; color: #fff; text-shadow: 0 1px 3px #000c }
    #bars { position: absolute; top: 20px; left: 24px; display: grid; gap: 10px }
    .bar { width: 250px } .bar.out { opacity: .4 }
    .row { display: flex; justify-content: space-between }
    .track { height: 10px; background: #0009; border-radius: 5px; overflow: hidden } .fill { height: 100% }
    #clock { position: absolute; top: 14px; left: 0; right: 0; text-align: center; font-size: 38px; font-variant-numeric: tabular-nums }
    #kills { position: absolute; top: 20px; right: 24px; display: grid; gap: 6px; justify-items: end }
    #chat { position: absolute; bottom: 24px; left: 24px; display: grid; gap: 5px; justify-items: start }
    #kills div, #chat div { background: #0008; border-radius: 5px; padding: 3px 10px }
    #brain { position: absolute; bottom: 24px; right: 24px; font-size: 14px; opacity: .8 }
    #site { position: absolute; top: 20px; left: 24px; width: 330px } #site h1 { font-size: 24px; white-space: nowrap; margin: 0 0 6px }
    #site .row { margin-top: 6px; white-space: nowrap }
    #speed { position: absolute; top: 20px; right: 24px; background: #0008; border-radius: 5px; padding: 3px 10px }
    #banner { position: absolute; top: 26%; left: 0; right: 0; text-align: center; font-size: 64px; font-weight: 800 }`

  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props)
    node.append(...children)
    return node
  }

  function drawBuildHud (t, timeline) {
    const { fighters, blocks, total, ground } = timeline
    const done = blocks.filter(b => b.t <= t)
    const top = done.reduce((max, b) => Math.max(max, b.y - ground), 0)
    const colored = (name, color) => Object.assign(el('span', { textContent: name }), { style: `color: ${color}` })
    const fill = el('div', { className: 'fill' })
    fill.style.cssText = `width: ${done.length / total * 100}%; background: #e8b36a`
    document.getElementById('hud').replaceChildren(
      el('div', { id: 'site' },
        el('h1', { textContent: timeline.title }),
        el('div', { className: 'track' }, fill),
        el('div', { className: 'row' }, el('span', { textContent: `${done.length.toLocaleString('en')} / ${total.toLocaleString('en')} blocks` }),
          el('span', { textContent: `${top} tall` })),
        ...fighters.map((f, i) => el('div', { className: 'row' }, colored(f.name, f.color), String(done.filter(b => b.i === i).length)))),
      el('div', { id: 'speed', textContent: `${timeline.speed.toFixed(1)}x speed` }),
      el('div', { id: 'chat' }, ...timeline.chat.filter(c => c.t <= t).slice(-4).map(c =>
        el('div', {}, colored(c.name, fighters.find(f => f.name === c.name)?.color), `: ${c.message}`))))
  }

  function drawHud (t, a, b, k, timeline) {
    const { fighters, start, end, matchMs } = timeline
    const colored = name => {
      const span = el('span', { textContent: name })
      span.style.color = fighters.find(f => f.name === name)?.color
      return span
    }
    const bars = fighters.map((f, i) => {
      const hp = Math.max(0, lerp(a.fighters[i].health, b.fighters[i].health, k))
      const out = timeline.deaths.some(d => d.i === i && d.t <= t)
      const fill = el('div', { className: 'fill' })
      fill.style.cssText = `width: ${out ? 0 : hp / 20 * 100}%; background: ${f.color}`
      return el('div', { className: out ? 'bar out' : 'bar' },
        el('div', { className: 'row' }, colored(f.name), out ? 'OUT' : String(Math.ceil(hp))),
        el('div', { className: 'track' }, fill))
    })
    const seconds = Math.ceil(Math.max(0, matchMs - Math.max(0, Math.min(t, end.t) - start)) / 1000)
    const banner = t >= end.t ? (end.winner ? `${end.winner} wins!` : "Time's up!") : t >= start && t < start + 1500 ? 'FIGHT!' : ''

    document.getElementById('hud').replaceChildren(
      el('div', { id: 'bars' }, ...bars),
      el('div', { id: 'clock', textContent: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` }),
      el('div', { id: 'kills' }, ...timeline.deaths.filter(d => d.t <= t).map(d => d.killer
        ? el('div', {}, colored(d.killer), ' eliminated ', colored(fighters[d.i].name))
        : el('div', {}, colored(fighters[d.i].name), ' was eliminated'))),
      el('div', { id: 'chat' }, ...timeline.chat.filter(c => c.t <= t).slice(-5).map(c =>
        el('div', {}, colored(c.name), `: ${c.message}`))),
      el('div', { id: 'brain', textContent: `Brain: ${timeline.brainMode}` }),
      el('div', { id: 'banner', textContent: banner }))
  }

  // ---- Entry points used by viewer.js ----

  const runViewer = () => pending.splice(0).forEach(callback => callback(performance.now()))
  let timeline

  window.stage = {
    runViewer,
    progress: () => ({ actors: actors.length, objects: scene ? scene.children.length : 0 }),

    async prepare (data) {
      timeline = data
      const load = async url => {
        const texture = await new THREE.TextureLoader().loadAsync(url)
        texture.magFilter = THREE.NearestFilter
        texture.minFilter = THREE.NearestFilter
        return texture
      }
      const blockTextures = await Promise.all((timeline.palette ?? []).map(name => load(`textures/1.21.1/blocks/${name}.png`)))
      const [layer1, layer2, sword] = await Promise.all([
        load('textures/1.16.4/models/armor/diamond_layer_1.png'),
        load('textures/1.16.4/models/armor/diamond_layer_2.png'),
        load('textures/1.21.1/items/wooden_sword.png')
      ])
      layer1.flipY = layer2.flipY = false
      actors.forEach((actor, i) => dress(actor, timeline.fighters[i], { layer1, layer2, sword, held: blockTextures[1] }, timeline.scene))
      if (timeline.scene === 'build') {
        stackBlocks(timeline, blockTextures)
        scene.fog = new THREE.Fog(scene.background, 85, 165) // hides the edge of the site
      }
      camera.fov = 60 // the viewer's 75 stretches figures near the edges
      camera.updateProjectionMatrix()
      document.head.append(el('style', { textContent: STYLE }))
      const hud = el('div', { id: 'hud' })
      hud.style.zoom = innerHeight / 720
      document.body.append(hud)
    },

    drawFrame (t) {
      const { samples } = timeline
      let i = samples.findIndex(s => s.t > t)
      if (i < 0) i = samples.length - 1
      const b = samples[i]
      let a = samples[Math.max(0, i - 1)]
      if (a.camera.shot !== b.camera.shot) a = b // a cut, so do not glide between the two shots
      const k = b.t > a.t ? clamp01((t - a.t) / (b.t - a.t)) : 0
      actors.forEach((actor, n) => poseActor(actor, n, t, a, b, k, timeline))

      const mix = key => a.camera[key].map((n, axis) => lerp(n, b.camera[key][axis], k))
      const [x, y, z] = mix('eye')
      const [fx, fy, fz] = mix('focus')
      camera.position.set(x, y, z)
      camera.rotation.set(Math.atan2(fy - y, Math.hypot(fx - x, fz - z)), Math.atan2(x - fx, z - fz), 0, 'YXZ')
      placeBlocks(t)
      runViewer()
      if (timeline.scene === 'build') drawBuildHud(t, timeline)
      else drawHud(t, a, b, k, timeline)
    }
  }
})()
