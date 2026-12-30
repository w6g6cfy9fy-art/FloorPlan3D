import * as THREE from "three"
import { fuse } from "../fuse"
import { mat, mesh, type Stage } from "../stage"
import { CM, FLATS, GLAZED, H, OPENINGS, PIECES, ROOMS, SKIN, VOID_EDGES, overlaps, roomOf, wx, wy, wz, type Rect } from "./plan"
import { createLeaves } from "./doors"
import { createFinishes } from "./finishes"
import { placeItems } from "./items"
import { createHearth } from "./hearth"
import { createLooks } from "./looks"
import { createMirrors } from "./mirrors"
import { createRoomLight } from "./room-light"
import { createSolids, minus, snug, worldUV } from "./solids"
import { buildStairs } from "./stairs"

export type Surface = (color: number, extra?: Parameters<typeof mat>[1]) => THREE.MeshPhysicalMaterial
export type Interior = ReturnType<typeof createInterior>
export function createInterior(stage: Stage, home: THREE.Object3D) {
  const { texture } = stage
  const interior = new THREE.Group()
  home.add(interior)
  const roomLight = createRoomLight(stage)

  const surfaces: { material: THREE.MeshPhysicalMaterial; color: THREE.Color }[] = []
  const surface: Surface = (color, extra = {}) => {
    const material = mat(color, extra)
    if (material.map) material.emissiveMap = material.map
    surfaces.push({ material, color: new THREE.Color(color) })
    roomLight.light(material)
    return material
  }

  const oakMap = texture(1024, [1, 1], (g, s) => {
    const rows = 10
    for (let i = 0; i < rows; i++) {
      const x = (i * s) / rows
      const joint = ((i * 0.37) % 1) * s
      for (const [from, to] of [[0, joint], [joint, s]] as const) {
        g.fillStyle = `hsl(${31 + Math.random() * 4} ${34 + Math.random() * 8}% ${58 + Math.random() * 9}%)`
        g.fillRect(x, from, s / rows, to - from)
      }
      g.strokeStyle = "rgba(90,60,30,0.12)"
      for (let l = 0; l < 9; l++) {
        const at = x + Math.random() * s / rows
        g.beginPath()
        g.moveTo(at, 0)
        g.bezierCurveTo(at + 5, s * 0.3, at - 5, s * 0.7, at, s)
        g.stroke()
      }
      g.fillStyle = "rgba(50,30,10,0.45)"
      g.fillRect(x, 0, 2, s)
      g.fillRect(x, joint, s / rows, 2)
    }
  })
  const tileMap = texture(512, [1, 1], (g, s) => {
    g.fillStyle = "#a5a3a0"
    g.fillRect(0, 0, s, s)
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(${i % 2 ? "255,255,255" : "60,60,60"},0.05)`
      g.beginPath()
      g.arc(Math.random() * s, Math.random() * s, 20 + Math.random() * 60, 0, Math.PI * 2)
      g.fill()
    }
    g.strokeStyle = "rgba(60,60,60,0.55)"
    g.lineWidth = 3
    g.strokeRect(0, 0, s, s)
  })

  const solids = createSolids(interior)
  const { block } = solids
  const finishes = createFinishes(stage)
  const FLOORS = {
    chevron: { material: surface(0xffffff, { map: finishes.chevron, roughness: 0.48, bumpMap: finishes.chevronBump, bumpScale: 1.6 }), tile: 200 },
    slab: { material: surface(0xffffff, { map: finishes.slab, roughness: 0.4 }), tile: 120 },
    oak: { material: surface(0xffffff, { map: oakMap, roughness: 0.55 }), tile: 180 },
    tile: { material: surface(0xffffff, { map: tileMap, roughness: 0.45 }), tile: 60 },
    concrete: { material: surface(0x8b9096, { roughness: 0.9 }) },
  }
  const plaster = { material: surface(0xeeece8, { roughness: 0.4 }), cap: 0xeeece8 }
  const glass = { material: mat(0xbfdbfe, { transparent: true, opacity: 0.25, roughness: 0.05, depthWrite: false }) }
  glass.material.userData.whole = true

  for (const { inside, level } of ROOMS) {
    const top = level === "ground" ? H.ceiling : H.upperCeiling
    for (const rect of inside) {
      const flat = FLATS.find(({ over, base }) => Math.abs(base - top) <= 40 && overlaps(rect, over))
      if (flat) block(rect, flat.base - 2, flat.base - 0.5, plaster)
    }
  }
  const slab = ([x0, x1, z0, z1]: Rect, top: number, { material, tile = 100 }: { material: THREE.Material; tile?: number }) => {
    const flat = new THREE.PlaneGeometry((x1 - x0) * CM, (z1 - z0) * CM).rotateX(-Math.PI / 2).translate(wx((x0 + x1) / 2), wy(top), wz((z0 + z1) / 2))
    mesh(worldUV(flat, tile), material, interior, 0, 0, 0)
  }
  for (const { floor, kind, inside, level, base } of ROOMS) for (const rect of inside) {
    if (kind === "void") continue
    if (level === "ground") slab(snug(rect), base, FLOORS[floor])
    else block(snug(rect), H.upper - 4, base, FLOORS[floor])
  }
  const inward = ([x0, x1, z0, z1]: Rect, axis: "x" | "z", outward: number): Rect => snug(axis === "x"
    ? (outward > 0 ? [x0, x1, z0, z1 - SKIN] : [x0, x1, z0 + SKIN, z1])
    : (outward > 0 ? [x0, x1 - SKIN, z0, z1] : [x0 + SKIN, x1, z0, z1]))
  for (const { rect, level, kind, bottom, between: [a, b], outward, axis } of OPENINGS) {
    const base = level === "ground" ? H.ground : H.upper
    if (bottom > base) continue
    const look = FLOORS[kind === "garage" ? "concrete" : roomOf(roomOf(a)?.kind === "garage" ? b ?? a : a ?? b)?.floor ?? "tile"]
    if (level === "upper") block(outward ? inward(rect, axis, outward) : snug(rect), H.upper - 4, H.upper, look)
    else if (kind === "entry") {
      const inner = inward(rect, axis, outward)
      block(inner, H.terrain, H.ground, look)
      for (const rest of minus(rect, [inner])) block(rest, H.terrain, H.ground, FLOORS.tile)
    } else if (outward && GLAZED.includes(kind)) {
      for (const inner of minus(rect, PIECES.ground.flatMap((one) => (one.skin ? [one.rect] : [])))) block(snug(inner), H.terrain, Math.min(bottom, H.ground), look)
    } else if (outward || kind === "passage") block(snug(rect), H.terrain, Math.min(bottom, H.ground), look)
    else slab(snug(rect), H.ground, look)
  }

  const looks = createLooks(surface, finishes)
  for (const { level, kind, inside, base } of ROOMS) {
    if (kind === "garage" || kind === "bathroom" || kind === "void") continue
    for (const [x0, x1, z0, z1] of inside) for (const { rect: [a, b, c, d], opening } of PIECES[level]) {
      if (opening && opening.bottom < base + 9) continue
      const [zs, ze, xs, xe] = [Math.max(z0, c), Math.min(z1, d), Math.max(x0, a), Math.min(x1, b)]
      if (ze - zs > 4 && b >= x0 - 1 && a < x0 - 2) block([x0, x0 + 1.4, zs, ze], base, base + 8, looks.greige)
      if (ze - zs > 4 && a <= x1 + 1 && b > x1 + 2) block([x1 - 1.4, x1, zs, ze], base, base + 8, looks.greige)
      if (xe - xs > 4 && d >= z0 - 1 && c < z0 - 2) block([xs, xe, z0, z0 + 1.4], base, base + 8, looks.greige)
      if (xe - xs > 4 && c <= z1 + 1 && d > z1 + 2) block([xs, xe, z1 - 1.4, z1], base, base + 8, looks.greige)
    }
  }
  buildStairs(solids, interior, { white: plaster, oak: looks.veneer, rail: looks.black, glass, skirting: looks.greige })
  for (const rect of VOID_EDGES) {
    solids.block(rect, H.upper, H.upper + 100, glass)
    solids.block(rect, H.upper + 100, H.upper + 104, looks.black)
  }
  const leaves = createLeaves(interior, looks, plaster.material)

  const trifles = new THREE.Group()
  interior.add(trifles)
  const yard = new THREE.Group()
  stage.world.add(yard)
  const { mirrors, fires, screens, glows, sections, touchables } = placeItems({ yard, parent: interior, trifles, surface, finishes })
  for (const level of ["ground", "upper"] as const) solids.sections[level].push(...sections[level])

  function lightInterior(daylight: number, indoors = 0) {
    for (const { material, color } of surfaces) {
      material.emissive.copy(color)
      material.emissiveIntensity = 0.03 + daylight * (0.09 + indoors * 0.34)
    }
  }
  lightInterior(0)
  const { burnHearth } = createHearth(stage, interior, fires)
  fuse(yard)
  fuse(interior, [trifles, ...leaves.map(({ group }) => group)])
  fuse(trifles)
  const { showMirrors, disposeMirrors } = createMirrors(stage, interior, mirrors)
  trifles.traverse((o) => {
    o.userData.loose = true
    o.castShadow = false
  })

  let casters: THREE.Mesh[] | undefined
  let casting = true
  function castInside(on: boolean) {
    if (on === casting) return
    casting = on
    if (!casters) {
      casters = []
      interior.traverse((o) => { if (o instanceof THREE.Mesh && o.castShadow) casters!.push(o) })
    }
    for (const one of casters) one.castShadow = on
  }
  return { interior, screens, glows, castInside, leaves, trifles, burnHearth, showMirrors, disposeMirrors, surface, lightInterior, roomLight, sections: solids.sections, touchables }
}
