import * as THREE from "three"
import { buildFacade } from "./facade"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { fuse } from "../fuse"
import { box, ghostable, mat, mesh, type Stage } from "../stage"
import type { SeasonLook } from "../world/season"
import { hangCameras } from "./cameras"
import { createDoors } from "./doors"
import { createInterior } from "./interior"
import { createOpenings } from "./openings"
import {
  AREA, CAMERAS, CM, DECKS, DETAILS, FLATS, GLAZED, FRONT_FACE, H, HAS_UPPER, HOLLOW, HOUSE, LEVELS, PANEL, PARTS, VOIDS, PIECES, PITCH, ROOF, roofsOver, SKYLIGHTS, SOFFIT_LAMPS, SOLAR, STAIRS_VOID,
  WALLS_BOX, floorOf, overAt, overlaps, under, underAt, wx, wy, wz, type Rect,
} from "./plan"
import { createSolids, snug, tuckEnds, minus } from "./solids"
import { createCapped, createRoofs } from "./roofs"
import type { Windows } from "./windows"

const flueBox = HOUSE.chimney
export const CHIMNEY = flueBox ? { x: wx((flueBox.over[0] + flueBox.over[1]) / 2), y: wy(flueBox.top), z: wz((flueBox.over[2] + flueBox.over[3]) / 2) } : null
const TILE = 6

function landing(panels: THREE.Object3D[]) {
  const all = panels.map((panel) => ({ panel, fade: ghostable(panel) }))
  return (p: number) => all.forEach(({ panel, fade }, i) => {
    const q = THREE.MathUtils.clamp(p * 1.8 - (i / all.length) * 0.8, 0, 1)
    fade(q)
    panel.position.y = Math.sin(q * Math.PI) * 0.7
  })
}

export type Home = ReturnType<typeof createHome>
export function createHome(stage: Stage, parts: { season: SeasonLook; windows: Windows }) {
  const { world, plasterBump, woodMap, texture, cellMap } = stage
  const { snowMaterial, snowy } = parts.season
  const { yardLamps } = parts.windows

  const home = new THREE.Group()
  home.userData.cut = true
  world.add(home)
  const { interior, screens, glows, castInside, leaves, trifles, burnHearth, showMirrors, disposeMirrors, surface, lightInterior, roomLight, sections: items, touchables } = createInterior(stage, home)
  const solids = createSolids(home)
  const { block, prism, underRoof } = solids

  const tileBump = texture(512, [1, 1], (g, s) => {
    const row = s / 4
    for (let i = 0; i < 4; i++) {
      const shade = g.createLinearGradient(0, i * row, 0, (i + 1) * row)
      shade.addColorStop(0, "#fff")
      shade.addColorStop(1, "#777")
      g.fillStyle = shade
      g.fillRect(0, i * row, s, row)
      g.fillStyle = "#000"
      g.fillRect(0, i * row, s, 9)
      for (let k = 0; k < 4; k++) g.fillRect(((k + (i % 2) / 2) * s) / 4, i * row, 5, row)
    }
  }, false)
  const inner = { material: surface(0xe7e0d5, { roughness: 0.95 }) }
  const plaster = { material: mat(0xf4f2ee, { roughness: 0.95, bumpMap: plasterBump, bumpScale: 1.2 }), tile: 300 }
  const skins = {
    plaster,
    wood: { material: mat(0xffffff, { map: woodMap, roughness: 0.6 }), tile: 96 },
    graphite: { material: mat(0x434a53, { roughness: 0.6, metalness: 0.2 }) },
  }
  skins.wood.material.color.setRGB(1.5, 1.4, 1.25)
  const metal = { material: mat(0x20262e, { metalness: 0.5, roughness: 0.4 }) }
  const trim = (color?: string) => (color ? { material: mat(new THREE.Color(color).getHex(), { metalness: 0.15, roughness: 0.6 }) } : metal)
  const tiles = (color = "#24282d") => ({ material: mat(new THREE.Color(color).getHex(), { roughness: 0.8, bumpMap: tileBump, bumpScale: 1.6 }), tile: 132 })
  const roofing = { material: mat(0x24282d, { roughness: 0.8, bumpMap: tileBump, bumpScale: 1.6 }), tile: 132 }
  const flue = { material: mat(0x1a1e23, { roughness: 0.6, metalness: 0.3 }) }
  const gravel = { material: mat(0x7d838a, { roughness: 1, bumpMap: plasterBump, bumpScale: 3 }) }

  const hidden = surface(0xe7e0d5, { roughness: 0.95, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 24 })
  const capped = createCapped(home, solids)
  const inRoof = (rect: Rect) => !!ROOF && overlaps(rect, ROOF.over)
  for (const level of LEVELS) {
    const base = floorOf(level)
    const inside: { mesh: THREE.Mesh; rect: Rect }[] = []
    const wall = (rect: Rect, low: number, high: number | null, look: typeof inner | typeof skins.plaster, isInner: boolean) => {
      if (!ROOF && roofsOver(level).length) {
        for (const one of capped(rect, low, high ?? H.upperCeiling, look, level)) if (isInner && high !== null) inside.push(one)
        return
      }
      if (high !== null) {
        if (high <= low) return
        const mesh = block(snug(rect), low, high, look)
        if (isInner) inside.push({ rect, mesh })
        return
      }
      if (inRoof(rect)) underRoof(isInner ? snug(rect) : rect, low, look)
      else block(snug(rect), low, H.upperCeiling, look)
    }
    for (const { rect, skin, opening } of PIECES[level]) {
      const look = skin ? skins[skin] : inner
      const bottom = level === "ground" ? H.terrain : base - 4
      const top = level === "upper" ? null : !inRoof(rect) ? H.ceiling : HAS_UPPER ? (skin ? H.upper - 4 : H.ceiling) : skin ? null : H.ceiling
      if (!opening) wall(rect, bottom, top, look, !skin)
      else {
        if (opening.bottom > base) wall(rect, bottom, opening.bottom, look, !skin)
        else if (skin && (level === "upper" || GLAZED.includes(opening.kind))) wall(rect, bottom, Math.min(opening.bottom, base), look, false)
        if (!(opening.gable && ROOF?.ridge === "z" && opening.axis === "x")) wall(rect, opening.top, top, look, !skin)
      }
    }
    if (level === "ground") tuckEnds(inside, hidden)
    if (level === "upper") for (const { rect, skin } of PIECES.upper) {
      if (skin) for (const edge of minus(rect, ROOF ? PIECES.ground.map((one) => one.rect) : [])) block(edge, H.ceiling, base - 4, skins[skin])
    }
  }

  const floorLow = H.ceiling
  const floorHigh = HAS_UPPER ? H.upper - 4 : H.ceiling + 14
  if (!ROOF) {
    const apart = (rects: readonly Rect[]) => rects.reduce<Rect[]>((all, one) => [...all, ...minus(one, all)], [])
    const holes = [...(STAIRS_VOID ? [STAIRS_VOID] : []), ...VOIDS]
    for (const level of LEVELS) {
      const own = roofsOver(level).map(({ over }) => over)
      const bare = PIECES[level].flatMap(({ rect, skin }) => (skin ? minus(rect, own) : [rect]))
      const flat = FLATS.filter(({ parapet, base }) => parapet && base === (level === "ground" ? H.ceiling : H.upperCeiling)).flatMap(({ over, cuts }) => minus(over, cuts))
      const above = level === "ground" ? [...AREA.upper, ...DECKS] : []
      const low = level === "ground" ? H.ceiling : H.upperCeiling
      const lid = apart([...HOLLOW[level], ...bare]).flatMap((one) => minus(one, [...flat, ...above]))
      for (const one of lid) capped(one, low, low + 14, inner, level)
    }
    if (HAS_UPPER) {
      const skin = PIECES.upper.filter((one) => one.skin).map(({ rect }) => rect)
      const slabs = apart([...HOLLOW.upper, ...PIECES.upper.filter((one) => !one.skin).map(({ rect }) => rect)]).flatMap((one) => minus(one, [...holes, ...skin]))
      for (const one of slabs) block(one, floorLow, floorHigh, inner)
    }
  } else {
    const [x0, x1, z0, z1] = ROOF?.over ?? WALLS_BOX
    const [a, b, c, d] = [Math.max(x0, WALLS_BOX[0]) + 20, Math.min(x1, WALLS_BOX[1]) - 20, Math.max(z0, WALLS_BOX[2]) + 20, Math.min(z1, WALLS_BOX[3]) - 20]
    const slabs = minus([a, b, c, d], [...(STAIRS_VOID ? [STAIRS_VOID] : []), ...VOIDS]).map((rect) => ({ rect, mesh: block(snug(rect), floorLow, floorHigh, inner) }))
    tuckEnds(slabs, hidden)
  }
  if (ROOF && HAS_UPPER && underAt(ROOF.middle) > H.upperCeiling + 8) {
    const half = (underAt(ROOF.middle) - H.upperCeiling) / Math.tan(PITCH)
    const [from, to] = [Math.max(ROOF.run[0], ROOF.ridge === "z" ? WALLS_BOX[2] : WALLS_BOX[0]) + 21, Math.min(ROOF.run[1], ROOF.ridge === "z" ? WALLS_BOX[3] : WALLS_BOX[1]) - 21]
    const [low, high] = [ROOF.middle - half, ROOF.middle + half]
    for (const [x0, x1, z0, z1] of ROOF.ceilings ?? [ROOF.ridge === "z" ? [low, high, from, to] : [from, to, low, high]] as Rect[]) {
      const rect: Rect = ROOF.ridge === "z" ? [Math.max(x0, low), Math.min(x1, high), z0, z1] : [x0, x1, Math.max(z0, low), Math.min(z1, high)]
      block(ROOF.ceilings ? snug(rect) : rect, H.upperCeiling, H.upperCeiling + 8, inner)
      if (!ROOF.ceilings) continue
      const ends = ROOF.ridge === "z" ? [z0, z1 - 8] : [x0, x1 - 8]
      for (const end of ends) underRoof(ROOF.ridge === "z" ? [rect[0], rect[1], end, end + 8] : [end, end + 8, rect[2], rect[3]], H.upperCeiling, inner)
    }
  }

  const RIM = 22
  const flatLook = (cover: "gravel" | "metal", color?: string) => (color ? { material: mat(new THREE.Color(color).getHex(), cover === "gravel" ? { roughness: 1, bumpMap: plasterBump, bumpScale: 3 } : { metalness: 0.5, roughness: 0.4 }) } : cover === "gravel" ? gravel : metal)
  for (const { over: rect, base, top, parapet = 0, cover = parapet ? "gravel" : "metal", color, cuts } of FLATS) {
    const [x0, x1, z0, z1] = rect
    for (const one of minus(rect, cuts)) block(one, base, top - 2, plaster)
    for (const one of minus(parapet ? [x0 + RIM, x1 - RIM, z0 + RIM, z1 - RIM] : rect, cuts)) block(one, top - 2, top, flatLook(cover, color))
    if (!parapet) continue
    for (const edge of [[x0, x1, z0, z0 + RIM], [x0, x1, z1 - RIM, z1], [x0, x0 + RIM, z0 + RIM, z1 - RIM], [x1 - RIM, x1, z0 + RIM, z1 - RIM]] as Rect[]) {
      for (const one of minus(edge, cuts)) block(one, top - 2, top + parapet, plaster)
      for (const one of minus([edge[0] - 1, edge[1] + 1, edge[2] - 1, edge[3] + 1], cuts)) block(one, top + parapet, top + parapet + 3, color ? flatLook("metal", color) : metal)
    }
  }

  const extras = {
    ...skins, metal, wall: inner,
    graphite: { material: mat(0x2b3037, { roughness: 0.55, metalness: 0.2 }) },
    deck: { material: mat(0x8a7a68, { map: woodMap, roughness: 0.8 }), tile: 120 }, paving: { material: mat(0xa3a6a9, { roughness: 0.9, bumpMap: plasterBump, bumpScale: 1.5 }) }, closet: { material: surface(0xc4b29a, { roughness: 0.6 }), cap: 0xc4b29a },
    glass: { material: mat(0xbfdbfe, { transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.1, depthWrite: false }) },
  }
  extras.closet.material.userData.whole = extras.glass.material.userData.whole = true
  const slabs = { material: mat(0xffffff, { roughness: 0.9, map: texture(256, [1, 1], (g, s) => {
    g.fillStyle = "#6f7276"
    g.fillRect(0, 0, s, s)
    g.fillStyle = "#a9acaf"
    g.fillRect(3, 3, s - 6, s - 6)
  }) }), tile: 60 }
  const dyed = new Map<string, { material: THREE.Material; tile?: number }>()
  const dye = (look: string, color: string) => {
    const key = look + color
    if (!dyed.has(key)) dyed.set(key, look === "wood" ? { material: mat(new THREE.Color(color).getHex(), { map: woodMap, roughness: 0.6 }), tile: 96 } : { material: mat(new THREE.Color(color).getHex(), look === "graphite" ? { roughness: 0.6, metalness: 0.2 } : { roughness: 0.9, bumpMap: plasterBump, bumpScale: 3 }) })
    return dyed.get(key)!
  }
  for (const { over, low, high, look, color } of PARTS) {
    const one = block(over, low, high, color ? dye(look, color) : look === "paving" ? slabs : extras[look])
    if (look === "glass") one.castShadow = false
  }
  for (const { over, low, high, look, roof } of HOUSE.details ?? []) {
    const one = roof ? underRoof(over, low, extras[look], high, look === "closet" ? 4 : 1) : block(over, low, high, extras[look])
    if (look === "glass") one.castShadow = false
  }

  const turned = ([x0, x1, z0, z1]: Rect): Rect => (ROOF?.ridge === "x" ? [z0, z1, x0, x1] : [x0, x1, z0, z1])
  const holes = SKYLIGHTS.map(turned)
  const roofPart = (u0: number, u1: number, run: readonly [number, number], low: (u: number) => number, high: (u: number) => number, look: { material: THREE.Material; tile?: number }) =>
    prism([[u0, low(u0)], [u1, low(u1)], [u1, high(u1)], [u0, high(u0)]], run, look)
  if (ROOF) {
    const { cross, run, middle, top } = ROOF
    for (const [u0, u1] of [[cross[0], middle], [middle, cross[1]]] as const) {
      for (const [a, b, w0, w1] of minus([u0, u1, ...run], holes)) roofPart(a, b, [w0, w1], underAt, (u) => overAt(u) - TILE, plaster)
      for (const [a, b, w0, w1] of minus([u0, u1, run[0] - 2, run[1] + 2], holes)) roofPart(a, b, [w0, w1], (u) => overAt(u) - TILE, overAt, roofing)
      for (const [a, b, w0, w1] of HAS_UPPER ? minus([u0, u1, run[0] + 20, run[1] - 20], holes) : []) roofPart(a, b, [w0, w1], (u) => underAt(u) - 1, (u) => underAt(u) + 1, inner)
    }
    const strip = (u0: number, u1: number, low: number, high: number) => block(ROOF!.ridge === "z" ? [u0, u1, run[0] - 2, run[1] + 2] : [run[0] - 2, run[1] + 2, u0, u1], low, high, metal)
    strip(middle - 11, middle + 11, top - 7, top + 3)
    for (const u of [cross[0] - 4, cross[1]]) strip(u, u + 4, ROOF.eaves - 9, ROOF.eaves + 1)
  }

  if (flueBox) {
    const [x0, x1, z0, z1] = flueBox.over
    const foot = Math.max(H.ceiling, under(x0, z0) === Infinity ? 0 : Math.min(under(x0, z0), under(x1, z1)))
    block(flueBox.over, foot, flueBox.top, flue)
    const rib = { material: mat(0x2b3138, { roughness: 0.5, metalness: 0.4 }) }
    for (let i = 0; i <= 4; i++) {
      const [x, z] = [x0 + (i * (x1 - x0 - 3)) / 4, z0 + (i * (z1 - z0 - 3)) / 4]
      for (const rect of [[x, x + 3, z0 - 2, z0], [x, x + 3, z1, z1 + 2], [x0 - 2, x0, z, z + 3], [x1, x1 + 2, z, z + 3]] as Rect[]) block(rect, foot + 30, flueBox.top, rib)
    }
  }

  const slopeOf = (side: -1 | 1) => {
    const group = new THREE.Group()
    home.add(group)
    if (!ROOF) return { group, along: (_: number) => 0 }
    const [sin, cos] = [Math.sin(PITCH), Math.cos(PITCH)]
    const sideways = ROOF.ridge === "x"
    const down = sideways ? new THREE.Vector3(0, -sin, side * cos) : new THREE.Vector3(side * cos, -sin, 0)
    const out = sideways ? new THREE.Vector3(0, cos, side * sin) : new THREE.Vector3(side * sin, cos, 0)
    const third = down.clone().cross(out)
    group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(down, out, third))
    group.position.set(sideways ? 0 : wx(ROOF.middle), wy(ROOF.top), sideways ? wz(ROOF.middle) : 0)
    const sign = sideways ? third.x : third.z
    return { group, along: (w: number) => sign * (sideways ? wx(w) : wz(w)) }
  }
  const slopes = [slopeOf(-1), slopeOf(1)] as const
  const { door, passage, sashes, garageDoor, garageAt, moveGarageDoor } = createOpenings(home, slopes, solids, parts.windows, surface)

  const cell = mat(0xffffff, { map: cellMap, metalness: 0.4, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 })
  const [long, wide] = [PANEL.d * CM, PANEL.w * CM]
  const module = () => box(long, 0.03, wide)
  const patch = () => box(long - 0.04, 0.07, wide - 0.03)
  const panels: THREE.Mesh[] = []
  const panelSnow: THREE.Mesh[] = []
  const covered: Rect[] = []
  const steel = { material: mat(0xa9b0b8, { metalness: 0.7, roughness: 0.35 }) }
  const ballast = { material: mat(0x8f9499, { roughness: 1 }) }
  for (const one of SOLAR) {
    if ("side" in one) {
      if (!ROOF) continue
      const near = one.side === "left" || one.side === "back"
      const { group, along } = slopes[near ? 0 : 1]
      const at = Array.from({ length: one.columns }, (_, column) => Array.from({ length: one.rows }, (_, row) => row).filter((row) => !one.skip?.some(([c, r]) => c === column && r === row)).map((row) => [
        (one.ridge + PANEL.d / 2 + row * (PANEL.d + PANEL.gap)) * CM, along(one.from + PANEL.w / 2 + column * (PANEL.w + PANEL.gap)),
      ] as const))
      for (const column of at) panels.push(mesh(mergeGeometries(column.map(([x, z]) => module().translate(x, 0.06, z)))!, cell.clone(), group))
      panelSnow.push(mesh(mergeGeometries(at.flat().map(([x, z]) => patch().translate(x, 0, z)))!, snowMaterial, group, 0, 0.105, 0))
      const reach = [one.ridge - 6, one.ridge + one.rows * (PANEL.d + PANEL.gap) + 4].map((s) => s * Math.cos(PITCH)) as [number, number]
      const cross = near ? [ROOF.middle - reach[1], ROOF.middle - reach[0]] : [ROOF.middle + reach[0], ROOF.middle + reach[1]]
      const field: Rect = [cross[0]!, cross[1]!, one.from - 6, one.from + one.columns * (PANEL.w + PANEL.gap) + 4]
      const { middle } = ROOF
      const bare = (one.skip ?? []).map(([column, row]): Rect => {
        const joined = one.skip!.some(([c, r]) => c === column + 1 && r === row)
        const [s0, s1] = [one.ridge + row * (PANEL.d + PANEL.gap) + 2, one.ridge + (row + 1) * (PANEL.d + PANEL.gap) + (row === one.rows - 1 ? 4 : -4)].map((s) => s * Math.cos(PITCH)) as [number, number]
        const [w0, w1] = [one.from + column * (PANEL.w + PANEL.gap), one.from + (column + 1) * (PANEL.w + PANEL.gap)]
        const before = one.skip!.some(([c, r]) => c === column - 1 && r === row)
        return near ? [middle - s1, middle - s0, before ? w0 : w0 + 2, joined ? w1 : w1 - 4] : [middle + s0, middle + s1, before ? w0 : w0 + 2, joined ? w1 : w1 - 4]
      })
      covered.push(...minus(field, bare))
      continue
    }
    const roof = FLATS[one.flat]
    if (!roof) continue
    const tilt = (18 * Math.PI) / 180
    const foot = roof.top + 9
    const [run, rise] = [PANEL.w * Math.cos(tilt), PANEL.w * Math.sin(tilt)]
    const rowsAt = Array.from({ length: one.rows }, (_, i) => one.at[1] + i * (run + 178))
    const places = rowsAt.flatMap((low) => Array.from({ length: one.columns }, (_, i) => [one.at[0] + PANEL.d / 2 + i * (PANEL.d + PANEL.gap), low + run / 2] as const))
    const tilted = (geometry: THREE.BufferGeometry, [x, z]: readonly [number, number], out: number) =>
      geometry.translate(0, out, 0).rotateX(-tilt).translate(wx(x), wy(foot + rise / 2), wz(z))
    panels.push(...places.map((at) => mesh(tilted(module(), at, 0.03), cell.clone(), home)))
    panelSnow.push(mesh(mergeGeometries(places.map((at) => tilted(patch(), at, 0.075)))!, snowMaterial, home))
    for (const low of rowsAt) {
      for (let i = 0; i <= one.columns; i++) {
        const x = one.at[0] + i * (PANEL.d + PANEL.gap) - (i === one.columns ? 8 : i ? 4 : 0)
        const back = low + run
        block([x, x + 5, low - 4, back + 6], roof.top, roof.top + 4, steel)
        block([x, x + 5, back - 8, back - 3], roof.top + 4, foot + rise - 4, steel)
        block([x, x + 5, low + 3, low + 8], roof.top + 4, foot, steel)
        block([x - 12, x + 17, back - 34, back - 14], roof.top + 4, roof.top + 12, ballast)
      }
    }
  }
  buildFacade(home, skins.plaster)
  const roofs = createRoofs(home, solids, { skins, trim, tiles })
  const fields = roofs.layFields({
    module: (wide, long) => box(long * CM, 0.03, wide * CM),
    row: (all, group, [wide, long]) => {
      panels.push(mesh(mergeGeometries(all.map((one) => one.clone().translate(0, 0.06, 0)))!, cell.clone(), group))
      const middles = all.map((one) => { one.computeBoundingBox(); return one.boundingBox!.getCenter(new THREE.Vector3()) })
      panelSnow.push(mesh(mergeGeometries(middles.map(({ x, y, z }) => box(long * CM - 0.04, 0.07, wide * CM - 0.03).translate(x, y, z)))!, snowMaterial, group, 0, 0.105, 0))
    },
    rack: (group, wide, run, rise) => {
      const bar = ({ material }: typeof steel, [w, high, d]: readonly [number, number, number], x: number, y: number, z: number) => mesh(new THREE.BoxGeometry(w * CM, high * CM, d * CM), material, group, x * CM, y * CM, z * CM)
      for (const side of [-1, 1]) {
        const x = side * (wide / 2 - 14)
        bar(steel, [5, 4, run + 10], x, 2, 0)
        bar(steel, [5, 6, 5], x, 6, run / 2 - 5)
        bar(steel, [5, rise + 2, 5], x, 4 + rise / 2, -run / 2 + 6)
        bar(ballast, [29, 8, 20], x, 8, -run / 2 + 26)
      }
    },
  })
  for (const one of panelSnow) one.visible = false
  const landHomePanels = landing(panels)

  if (HOUSE.number) {
    const { text, at: [x, high] } = HOUSE.number
    const faceAt = Math.max(...PIECES.ground.filter(({ rect, skin }) => skin && rect[0] < x && rect[1] > x).map(({ rect }) => rect[3]), -Infinity)
    const wallFace = Number.isFinite(faceAt) ? faceAt : FRONT_FACE
    const map = texture(256, [1, 1], (g, s) => {
      g.clearRect(0, 0, s, s)
      g.fillStyle = "#1b1f24"
      g.font = `300 ${s * 0.5}px "Helvetica Neue", Arial, sans-serif`
      g.textAlign = "center"
      g.textBaseline = "middle"
      g.fillText(text, s / 2, s * 0.54)
    })
    mesh(new THREE.PlaneGeometry(72 * CM, 72 * CM), mat(0xffffff, { map, transparent: true, roughness: 0.6 }), home, wx(x), wy(high), wz(wallFace) + 0.004).castShadow = false
  }
  for (const { zone, x, z, h } of SOFFIT_LAMPS) {
    const lamp = mat(0xfff1d6, { emissive: 0xffc27a, emissiveIntensity: 0 })
    yardLamps.push({ zone, material: lamp })
    solids.cylinder(x, z, 8, h - 1, h + 1, { material: lamp }).castShadow = false
  }

  if (CAMERAS.length) hangCameras(home)

  if (snowy) {
    const snow = { material: snowMaterial }
    roofs.snowOn(snow)
    for (const { over: [x0, x1, z0, z1], top, parapet = 0, cuts } of FLATS) {
      for (const one of minus(parapet ? [x0 + RIM, x1 - RIM, z0 + RIM, z1 - RIM] : [x0, x1, z0, z1], cuts)) block(one, top, top + 10, snow)
      if (parapet) for (const edge of [[x0, x1, z0, z0 + RIM], [x0, x1, z1 - RIM, z1], [x0, x0 + RIM, z0 + RIM, z1 - RIM], [x1 - RIM, x1, z0 + RIM, z1 - RIM]] as Rect[]) for (const one of minus(edge, cuts)) block(one, top + parapet + 2, top + parapet + 10, snow)
    }
    for (const { over, low, high, look, roof } of DETAILS) {
      const [narrow, long] = [over[1] - over[0], over[3] - over[2]].sort((a, b) => a - b) as [number, number]
      if (!roof && low > 200 && narrow >= 10 && long >= 90 && ["plaster", "metal", "deck", "paving", "graphite"].includes(look)) block(over, high, high + (look === "graphite" ? 6 : 8), snow)
    }
    if (flueBox) block(flueBox.over, flueBox.top, flueBox.top + 8, snow)
    if (ROOF) for (const [u0, u1] of [[ROOF.cross[0], ROOF.middle], [ROOF.middle, ROOF.cross[1]]] as const) {
      for (const [a, b, w0, w1] of minus([u0, u1, ...ROOF.run], [...holes, ...covered])) roofPart(a, b, [w0, w1], overAt, (u) => overAt(u) + 9, snow)
    }
  }

  const slopeGroups = [...slopes.map(({ group }) => group), ...fields]
  fuse(door)
  fuse(home, [interior, door, passage, ...sashes.map(({ group }) => group), garageDoor, ...slopeGroups, ...panels, ...panelSnow])
  for (const group of slopeGroups) fuse(group, [...panels, ...panelSnow])

  const sections = { ground: [...solids.sections.ground, ...items.ground], upper: [...solids.sections.upper, ...items.upper] }
  return { home, screens, glows, ...createDoors(stage, [...leaves, ...sashes]), door, passage, garageDoor, garageAt, moveGarageDoor, interior, castInside, trifles, burnHearth, showMirrors, disposeMirrors, lightInterior, roomLight, landHomePanels, panelSnow, sections, touchables }
}
