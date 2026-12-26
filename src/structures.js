import {
  BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, ShapeUtils, Vector2, Vector3,
} from 'three'

const sun = new Vector3(-0.5, 0.8, -0.85).normalize()
const snow = 0xffffff, steel = 0x536479, iron = 0x283642, red = 0xde3926, glass = 0x36536b
const sides = [-1, 1]

// Solid objects in a layer share a single mesh. Local +Z follows the ridge or cable.
// Bake a cool skylight and a directional key into the flat faces once, at startup.
class Batch {
  positions = []
  colors = []
  indices = []

  place(p, angle = 0) {
    this.p = p
    this.c = Math.cos(angle)
    this.s = Math.sin(angle)
  }

  face(tint, a, b, c, d) {
    const [u, v, w] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const [x, y, z] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = new Vector3(v * z - w * y, w * x - u * z, u * y - v * x).normalize()
    const direct = Math.max(0,
      sun.x * (n.x * this.c + n.z * this.s) + sun.y * n.y + sun.z * (n.z * this.c - n.x * this.s))
    const sky = 0.7 + 0.3 * n.y
    const light = new Color(tint)
    light.r *= 0.38 * sky + direct * 0.89
    light.g *= 0.51 * sky + direct * 0.73
    light.b *= 0.71 * sky + direct * 0.51
    const i = this.positions.length / 3
    for (const [x, y, z] of d ? [a, b, c, d] : [a, b, c]) {
      this.positions.push(this.p.x + x * this.c + z * this.s, this.p.y + y, this.p.z - x * this.s + z * this.c)
      this.colors.push(light.r, light.g, light.b)
    }
    this.indices.push(i, i + 1, i + 2)
    if (d) this.indices.push(i, i + 2, i + 3)
  }

  // A rectangular beam with independently adjustable end elevations.
  beam(tint, x, y0, z0, y1, z1, width, height, caps = true) {
    const l = x - width / 2, r = x + width / 2, h = height / 2
    const a = [l, y0 - h, z0], b = [r, y0 - h, z0], c = [r, y1 - h, z1], d = [l, y1 - h, z1]
    const e = [l, y0 + h, z0], f = [r, y0 + h, z0], g = [r, y1 + h, z1], k = [l, y1 + h, z1]
    this.face(tint, e, k, g, f)
    this.face(tint, a, b, c, d)
    this.face(tint, a, d, k, e)
    this.face(tint, b, f, g, c)
    if (caps) {
      this.face(tint, a, e, f, b)
      this.face(tint, d, c, g, k)
    }
  }

  box(tint, x, y, z, width, height, depth) {
    this.beam(tint, x, y, z - depth / 2, y, z + depth / 2, width, height)
  }

  drum(tint, y, height, radius, top = radius) {
    const ring = (i, h, r) => [r * Math.cos(i * Math.PI / 8), h, r * Math.sin(i * Math.PI / 8)]
    for (let i = 0; i < 16; i++) {
      const a = ring(i, y, radius), b = ring(i + 1, y, radius)
      const c = ring(i, y + height, top), d = ring(i + 1, y + height, top)
      this.face(tint, a, c, d, b)
      this.face(tint, [0, y, 0], a, b)
      this.face(tint, [0, y + height, 0], d, c)
    }
  }

  mesh(shadow = false) {
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('color', new Float32BufferAttribute(this.colors, shadow ? 4 : 3))
    geo.setIndex(this.indices)
    const mat = new MeshBasicMaterial(shadow
      ? { vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }
      : { vertexColors: true })
    return new Mesh(geo, mat)
  }
}

// Feathered shadows conform to the DEM, including on the steeper approaches.
class Layer extends Batch {
  shades = new Batch()

  constructor(project) {
    super()
    this.project = project
  }

  shadow(p, span, height, width = span) {
    const length = height * Math.hypot(sun.x, sun.z) / sun.y
    const steps = Math.ceil(length / 6) + 2
    const sx = -sun.x / Math.hypot(sun.x, sun.z), sz = -sun.z / Math.hypot(sun.x, sun.z)
    const { positions, colors, indices } = this.shades
    const offset = positions.length / 3
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, along = length * t + span * (t - 0.5)
      const alpha = i === 0 || i === steps ? 0 : 0.53 - t * 0.22
      for (const j of [-0.66, -0.34, 0, 0.34, 0.66]) {
        const across = j * width
        const x = p.x + sx * along - sz * across, z = p.z + sz * along + sx * across
        const ground = this.project([14.532 + x / 77050, 46.3 - z / 111170])
        positions.push(x, ground.y + 0.35, z)
        colors.push(0.055, 0.135, 0.255, Math.abs(j) > 0.5 ? 0 : alpha)
      }
    }
    for (let row = 0; row < steps; row++) {
      for (let j = 0; j < 4; j++) {
        const k = offset + row * 5 + j
        indices.push(k, k + 1, k + 5, k + 1, k + 6, k + 5)
      }
    }
  }

  finish(name) {
    const group = new Group()
    group.name = name
    group.add(this.mesh(), this.shades.mesh(true))
    return group
  }
}

// Fit a pitched roof to an oriented bounding box of the mapped footprint.
function footprint(polygon, project) {
  const ring = polygon.map(pt => project(pt))
  const base = Math.min(...ring.map(p => p.y)), high = Math.max(...ring.map(p => p.y))
  let best
  for (let i = 1; i < ring.length; i++) {
    const dx = ring[i].x - ring[i - 1].x, dz = ring[i].z - ring[i - 1].z
    const angle = Math.atan2(dx, dz), c = Math.cos(angle), s = Math.sin(angle)
    const xs = ring.map(p => p.x * c - p.z * s), zs = ring.map(p => p.x * s + p.z * c)
    const x0 = Math.min(...xs), z0 = Math.min(...zs)
    const w = Math.max(...xs) - x0, d = Math.max(...zs) - z0
    if (best && best.w * best.d <= w * d) continue
    const x = x0 + w / 2, z = z0 + d / 2
    best = {
      p: new Vector3(x * c + z * s, high * 0.68 + base * 0.32, z * c - x * s),
      base, ring, angle: w < d ? angle : angle + Math.PI / 2, w: Math.min(w, d), d: Math.max(w, d),
    }
  }
  return best
}

// Preserve the irregular wings of the larger hotels and apartment buildings.
function lodge(batch, { p, base, ring }) {
  const outline = ring.slice(1).map(v => new Vector2(v.x - p.x, v.z - p.z))
  if (!ShapeUtils.isClockWise(outline)) outline.reverse()
  batch.place(p)
  const roof = i => [outline[i].x, 14.5, outline[i].y]
  for (const [a, b, c] of ShapeUtils.triangulateShape(outline, [])) {
    batch.face(snow, roof(a), roof(c), roof(b))
  }
  outline.forEach((v, i) => {
    const u = outline[(i + 1) % outline.length]
    const length = u.distanceTo(v)
    if (length < 0.01) return
    const center = p.clone().add(new Vector3((v.x + u.x) / 2, 0, (v.y + u.y) / 2))
    batch.place(center, Math.atan2(v.y - u.y, u.x - v.x))
    const wall = (color, bottom, top) => {
      const a = length / 2
      batch.face(color, [-a, bottom, 0], [a, bottom, 0], [a, top, 0], [-a, top, 0])
    }
    wall(0xc3b9ab, base - p.y - 2, 4)
    wall(0x875843, 4, 13)
    wall(iron, 13, 13.8)
    wall(snow, 13.8, 14.5)
    for (let x = 2 - length / 2; x < length / 2 - 1; x += 3.8) {
      for (const y of [2, 6, 10]) {
        batch.face(iron, [x - 1, y, 0.12], [x + 1, y, 0.12], [x + 1, y + 2, 0.12], [x - 1, y + 2, 0.12])
      }
    }
    if (length > 12) {
      batch.box(steel, 0, 15.4, -3.2, 2.4, 2.2, 2.4)
      batch.box(iron, 0, 16.7, -3.2, 2.8, 0.4, 2.8)
      batch.shadow(center, length / 2, 14)
    }
  })
}

function chalet(batch, { p, base, angle, w, d }, index) {
  const stone = 0xc3b9ab, timber = [0x815544, 0x784736, 0x966852, 0x61473d][index % 4]
  const scale = w < 8 ? 1.45 : w < 14 ? 1.23 : 1.02
  const a = w * scale / 2, b = d * scale / 2, eaves = a + 1.2, overhang = b + 1.2
  const floors = w < 6 ? 1 : d > 22 ? 3 : 2
  const height = 4.5 * floors, rise = Math.min(8, eaves * 0.73)
  const bottom = base - p.y - 3
  batch.place(p, angle)
  batch.box(stone, 0, (bottom + 3) / 2, 0, 2 * a, 3 - bottom, 2 * b)
  batch.box(timber, 0, (3 + height) / 2, 0, 2 * a, height - 3, 2 * b)
  for (const side of sides) {
    batch.face(timber, [-a * side, height, b * side], [a * side, height, b * side], [0, height + rise, b * side])
    // Roof planes, with a timber fascia below the snow.
    const x = side * eaves, z = side * overhang
    const ridge = height + rise, edge = height - 0.6
    batch.face(snow, [0, ridge, -z], [0, ridge, z], [x, edge, z], [x, edge, -z])
    batch.box(0x573b33, x, edge - 0.45, 0, 0.35, 0.95, 2 * overhang)
    for (const end of sides) {
      const l = end < 0 ? x : 0, r = x - l
      const yl = l ? edge : ridge, yr = r ? edge : ridge
      batch.face(timber, [l, yl, end * z], [l, yl - 0.9, end * z], [r, yr - 0.9, end * z], [r, yr, end * z])
    }
    const count = Math.max(1, Math.floor(d * scale / 4))
    for (let i = 0; i < count; i++) {
      const cz = (i + 0.5) * 2 * b / count - b
      for (let f = 0; f < floors; f++) {
        const y = 1.3 + f * 4.5, wall = side * (a + 0.06)
        batch.face((f + i + index) % 8 ? 0x263646 : 0xffc674,
          [wall, y, cz - side], [wall, y + 1.65, cz - side], [wall, y + 1.65, cz + side], [wall, y, cz + side])
      }
    }
    batch.box(iron, 0, 1.9, (b + 0.02) * side, 1.75, 3.8, 0.16)
    if (floors > 1) {
      batch.box(iron, 0, height - 2, (b + 0.02) * side, a * 1.12, 1.9, 0.16)
      batch.box(0x502f22, 0, height - 3.3, (b + 0.7) * side, a * 1.7, 0.5, 1.6)
      batch.box(timber, 0, height - 2.5, (b + 1.45) * side, a * 1.7, 1.15, 0.25)
    }
  }
  if (d > 6) {
    batch.box(0x825c50, a * 0.45, height + rise - 0.6, b * 0.4, 1.5, rise + 2, 1.55)
    batch.box(iron, a * 0.45, height + rise * 1.5 + 0.4, b * 0.4, 1.85, 0.5, 1.8)
  }
  batch.shadow(p, a + b, height + rise, a + b + 2)
}

function transmitter(batch, p) {
  // Krvavec's 100 m concrete broadcast tower has five distinct service decks.
  batch.place(p)
  batch.box(0xc9cbc5, 0, 5, 0, 24, 31, 19)
  batch.box(glass, 0, 14, 0, 24.5, 3.5, 19.5)
  batch.box(snow, 0, 21, 0, 25.5, 1.8, 20.5)
  batch.drum(0xd2d1c7, 21.5, 110, 4.8, 2.4)
  batch.box(iron, 5, 76, 0, 1.15, 110, 1.15)
  for (let i = 0; i < 17; i++) {
    batch.box(i % 2 ? red : snow, 5, 25 + i * 6.25, 0, 1.85, 5.85, 1.85)
  }
  for (const [i, y] of [36, 68, 96, 111.5, 130].entries()) {
    const radius = 10.7 - 0.85 * i
    batch.drum(steel, y, 1.8, radius - 1.2, radius)
    batch.drum(snow, y + 1.8, 1, radius)
    for (const side of sides) {
      batch.box(0x838991, side * (radius - 2), y + 4.1, 0, 1, 3, 3.5)
    }
  }
  batch.drum(red, 132, 8, 0.85)
  batch.shadow(p, 26, 22)
  batch.shadow(p, 8, 135, 10)
}

function station(batch, height, half, gondola, platter) {
  const w = 2 * half + (platter ? 1.4 : 5), d = platter ? 5 : gondola ? 32 : 20
  batch.box(steel, 0, height / 2 - 2, 0, w * 0.29, height + 5, d * 0.53)
  batch.box(iron, 0, height - 0.85, 0, w, 1.6, d)
  batch.box(platter ? red : glass, 0, height + 1, 0, w - 0.5, 2.4, d - 0.3)
  batch.box(red, 0, height + 2.5, 0, w + 0.3, 1, d + 0.3)
  batch.box(snow, 0, height + 3.4, 0, w + 0.6, 0.9, d + 0.6)
  if (gondola) {
    batch.box(0xceccc7, 0, -0.6, 0, w * 1.19, height + 9, d)
    batch.box(glass, 0, 5.6, 0, w * 1.21, 3, d + 0.2)
  }
  batch.shadow(batch.p, d, height + 2, w + 2)
}

function pylon(batch, height, half, platter) {
  const width = platter ? 0.95 : 1.9
  batch.box(steel, 0, height / 2 - 1.5, 0, width, height + 3, width)
  batch.box(red, 0, 1.5, 0, width + 0.8, 5, width + 0.8)
  batch.box(iron, 0, height - 0.8, 0, 2 * half + 1.7, 1.1, 1.45)
  for (const s of sides) batch.box(steel, half * s, height - 0.65, 0, 1, 1.1, platter ? 1.5 : 6)
  batch.shadow(batch.p, 2.5, height, width + 1.4)
}

function carrier(batch, x, y, z, direction, lift) {
  if (lift.type === 'platter') {
    batch.box(iron, x, y - 2.9, z, 0.32, 5.8, 0.32)
    batch.box(red, x, y - 5.8, z, 0.8, 0.3, 0.8)
    return
  }
  batch.box(iron, x, y - 1.8, z, 0.56, 3.6, 0.56)
  if (lift.type === 'gondola') {
    batch.box(red, x, y - 3.2, z, 5.8, 0.85, 4.7)
    batch.box(glass, x, y - 4.9, z, 5.6, 2.7, 4.5)
    batch.box(red, x, y - 7, z, 5.75, 1.7, 4.7)
    for (const s of sides) batch.box(iron, x + s * 2.8, y - 4.9, z, 0.23, 2.8, 0.25)
    return
  }
  const w = lift.seats * 0.96 + 1.1
  batch.box(iron, x, y - 3.3, z, w, 0.48, 0.48)
  for (const s of sides) batch.box(iron, x + s * (w - 0.3) / 2, y - 4.9, z, 0.4, 3.2, 0.4)
  batch.box(steel, x, y - 6.6, z, w, 0.52, 1.8)
  batch.box(lift.seats === 6 ? red : iron, x, y - 5.6, z - direction * 0.9, w, 1.85, 0.46)
  if (lift.name === 'Zvoh') batch.box(glass, x, y - 4.7, z + direction * 0.44, w, 2.25, 1.4)
}

function addLift(batch, lift) {
  const { project } = batch
  const points = lift.points.map(pt => project(pt))
  const first = points[0], last = points.at(-1)
  const angle = Math.atan2(last.x - first.x, last.z - first.z)
  const length = Math.hypot(last.z - first.z, last.x - first.x)
  const pointAt = t => project(lift.points[0].map((v, i) => v + (lift.points.at(-1)[i] - v) * t))
  const gondola = lift.type === 'gondola', platter = lift.type === 'platter'
  if (lift.type === 'magic_carpet') {
    const n = Math.ceil(length / 5)
    batch.place(first, angle)
    for (let i = 0; i < n; i++) {
      const y0 = pointAt(i / n).y - first.y, y1 = pointAt((i + 1) / n).y - first.y
      for (const s of [-1, 0, 1]) {
        batch.beam(s ? red : iron, s * 1.5, y0, i * length / n, y1, (i + 1) * length / n, s ? 0.5 : 3, s ? 2 : 1)
      }
    }
    return
  }

  // OSM intermediate points are surveyed pylons. Surface lifts have endpoints only.
  if (platter && points.length === 2) {
    const n = Math.ceil(length / 62)
    for (let i = 1; i < n; i++) points.splice(i, 0, pointAt(i / n))
  }
  const half = platter ? 1.2 : gondola ? 4.25 : lift.seats * 0.37 + 1.9
  const spacing = platter ? 44 : gondola ? 94 : 55
  const heights = points.map((p, i) => {
    const stop = i === 0 || i === points.length - 1
    return platter ? 9.5 : stop ? 10 : gondola ? 31 : 21
  })
  let progress = 0
  points.forEach((p, i) => {
    batch.place(p, angle)
    if (i === 0 || i === points.length - 1) station(batch, heights[i], half, gondola, platter)
    else pylon(batch, heights[i], half, platter)
    const q = points[i + 1]
    if (!q) return
    const span = Math.hypot(q.x - p.x, q.z - p.z)
    const drop = q.y - p.y + heights[i + 1] - heights[i]
    const sag = Math.min(span * 0.021, platter ? 0.8 : 5)
    const cable = t => heights[i] + t * drop - 4 * sag * t * (1 - t)
    const segments = Math.ceil(span / 22)
    for (const s of sides) {
      const x = s * half, width = platter ? 0.46 : 0.88
      for (let j = 0; j < segments; j++) {
        const a = j / segments, b = (j + 1) / segments
        batch.beam(iron, x, cable(a), a * span, cable(b), b * span, width, width, false)
      }
      const offset = (s > 0 ? 0.35 : 0.82) * spacing
      const next = offset + Math.ceil((progress - offset) / spacing) * spacing
      for (let z = next - progress; z < span; z += spacing) {
        if (progress + z > 14 && progress + z < length - 14) carrier(batch, x, cable(z / span), z, s, lift)
      }
    }
    progress += span
  })
}

export function makeStructures({ project, resort, buildings }) {
  const village = new Layer(project), lifts = new Layer(project)
  const mast = project(resort.places.find(p => p.type === 'communications_tower').point)
  const stations = resort.lifts.filter(l => l.type !== 'magic_carpet')
    .flatMap(l => [project(l.points[0]), project(l.points.at(-1))])
  buildings.forEach((polygon, i) => {
    const house = footprint(polygon, project)
    if (!house || house.w < 1.5 || house.p.distanceTo(mast) < 10) return
    // Ski terminal footprints also appear in the building survey.
    if (stations.some(s => s.distanceTo(house.p) < 9)) return
    if (house.w > 20 || house.d > 38) lodge(village, house)
    else chalet(village, house, i)
  })
  transmitter(village, mast)
  for (const lift of resort.lifts) addLift(lifts, lift)
  return { buildings: village.finish('Krvavec village'), lifts: lifts.finish('Cableways') }
}
