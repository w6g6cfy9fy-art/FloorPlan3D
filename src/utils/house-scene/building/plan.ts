import data from "#house"
import { groundsOf } from "../house/grounds"
import { leafOf, OUTSIDE, swingOf } from "../house/leaf"
import { minus } from "../house/outline"
import { copiesOf, piecesOf, terracesOf } from "../house/parts"
import { overOf, roofOf, underOf } from "../house/roofs"
import { kitchenOf } from "../house/kitchen"
import { laidOf, PANEL } from "../house/panels"
import { CM, DOOR_X, originOf, plotOf } from "../house/plot"
import type { ButtonSpec, DeviceId, FlatSpec, FloorKind, House, OpeningSpec, Point, Rect, RoomKind, RoomSpec, Skin, SolarSpec, WallSpec, YardZone } from "../house/format"

export const HOUSE = data as unknown as House
export type { FloorKind, Rect, RoomKind, Skin, YardZone }
export type Range = readonly [from: number, to: number]
export type Level = "ground" | "upper"

const levelOf = (id: Level) => HOUSE.levels.find((one) => one.id === id)
export const HAS_UPPER = !!levelOf("upper")
export const LEVELS: Level[] = HAS_UPPER ? ["ground", "upper"] : ["ground"]
export const LEVEL_NAMES = { ground: levelOf("ground")?.name ?? "Parter", upper: levelOf("upper")?.name ?? "Piętro" }

const h = HOUSE.heights
const upperFloor = h.upper ?? h.ceiling + 34
export const H = {
  terrain: h.terrain, ground: 0, garageFloor: h.garage ?? 0, ceiling: h.ceiling, upper: upperFloor, upperCeiling: h.upperCeiling ?? upperFloor + 265,
  door: h.door ?? 207, window: 235, entry: 225, garageDoor: 205,
} as const

export interface Opening extends OpeningSpec {
  level: Level
  axis: "x" | "z"
  rect: Rect
  from: number
  to: number
  middle: number
  thick: number
  bottom: number
  top: number
  outward: -1 | 0 | 1
  between: readonly [string | undefined, string | undefined]
  corners: { from?: Opening; to?: Opening }
}
export interface Piece { rect: Rect; level: Level; skin: Skin | null; opening?: Opening }

const LOW = { window: 90, sliding: 0, glass: 0, door: 0, gap: 0, entry: 0, passage: 0, garage: H.garageFloor } as const
const HIGH = { window: H.window, sliding: H.window, glass: 240, door: H.door, gap: H.ceiling - 30, entry: H.entry, passage: H.door, garage: H.garageDoor } as const
export const SKIN = 20
export const GLAZED: readonly OpeningSpec["kind"][] = ["window", "sliding", "glass"]

const along = (wall: WallSpec) => (wall.from[1] === wall.to[1] ? "x" : "z")
function rectOf(wall: WallSpec): Rect {
  const half = wall.thick / 2
  return [Math.min(wall.from[0], wall.to[0]) - half, Math.max(wall.from[0], wall.to[0]) + half, Math.min(wall.from[1], wall.to[1]) - half, Math.max(wall.from[1], wall.to[1]) + half]
}
const has = ([x0, x1, z0, z1]: Rect, x: number, z: number) => x > x0 && x < x1 && z > z0 && z < z1
export const overlaps = (a: Rect, b: Rect) => a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2]

function buildLevel(level: Level): { pieces: Piece[]; openings: Opening[]; hollow: Rect[] } {
  const spec = levelOf(level)
  if (!spec) return { pieces: [], openings: [], hollow: [] }
  const base = level === "ground" ? 0 : H.upper
  const walls = spec.walls.map((wall) => ({ wall, rect: rectOf(wall) }))
  const roomAt = (x: number, z: number) => spec.rooms.find((room) => room.inside.some((rect) => has(rect, x, z)))?.id
  const openings = spec.openings.map((one): Opening => {
    const wall = spec.walls.find(({ id }) => id === one.wall)
    if (!wall) throw new Error(`Otwór ${one.id}: nie ma ściany ${one.wall}`)
    const axis = along(wall)
    const k = axis === "x" ? 0 : 1
    const back = wall.to[k]! < wall.from[k]!
    const start = wall.from[k]! + (back ? -one.at - one.width : one.at)
    const [from, to, middle, half] = [start, start + one.width, wall.from[1 - k]!, wall.thick / 2]
    const rect: Rect = axis === "x" ? [from, to, middle - half, middle + half] : [middle - half, middle + half, from, to]
    const center = (from + to) / 2
    const beside = (side: number) => (axis === "x" ? roomAt(center, middle + side * (half + 8)) : roomAt(middle + side * (half + 8), center))
    const between = [beside(-1), beside(1)] as const
    return {
      ...one, corners: {}, level, axis, rect, from, to, middle, thick: wall.thick, between, outward: between[0] && between[1] ? 0 : between[0] ? 1 : -1,
      bottom: base + (one.low ?? LOW[one.kind]), top: base + (one.high ?? HIGH[one.kind]),
    }
  })

  const glazed = openings.filter(({ kind, gable }) => GLAZED.includes(kind) && !gable)
  const reach = (one: Opening, line: number): "from" | "to" | undefined => (Math.abs(one.from - line) < 1 ? "from" : Math.abs(one.to - line) < 1 ? "to" : undefined)
  for (const a of glazed) for (const b of glazed) {
    if (a.axis !== "x" || b.axis !== "z") continue
    const [mine, other] = [reach(a, b.middle), reach(b, a.middle)]
    if (!mine || !other) continue
    a.corners[mine] = b
    b.corners[other] = a
    const [x0, x1, z0, z1] = [...a.rect]
    a.rect = mine === "from" ? [b.middle - b.thick / 2, x1!, z0!, z1!] : [x0!, b.middle + b.thick / 2, z0!, z1!]
    const [u0, u1, w0, w1] = [...b.rect]
    b.rect = other === "from" ? [u0!, u1!, a.middle + a.thick / 2, w1!] : [u0!, u1!, w0!, a.middle - a.thick / 2]
  }

  const edges = (k: 0 | 2) => {
    const all = [...walls.map(({ rect }) => rect), ...openings.map(({ rect }) => rect)].flatMap((rect) => [rect[k], rect[k + 1]!])
    const outer = walls.flatMap(({ rect }) => [rect[k] + SKIN, rect[k + 1]! - SKIN])
    return [...new Set([...all, ...outer].map((one) => Math.round(one * 10) / 10))].sort((a, b) => a - b)
  }
  const [xs, zs] = [edges(0), edges(2)]
  const [columns, rows] = [xs.length - 1, zs.length - 1]
  const middles = (all: number[]) => all.slice(1).map((one, i) => (one + all[i]!) / 2)
  const [mx, mz] = [middles(xs), middles(zs)]
  const cell = (i: number, k: number) => k * columns + i
  const wallAt = Array.from({ length: columns * rows }, (_, n) => walls.filter(({ rect }) => has(rect, mx[n % columns]!, mz[Math.floor(n / columns)]!)))
  const outside = new Set<number>()
  const queue: [number, number][] = []
  const visit = (i: number, k: number) => {
    if (i < 0 || k < 0 || i >= columns || k >= rows || outside.has(cell(i, k)) || wallAt[cell(i, k)]!.length) return
    outside.add(cell(i, k))
    queue.push([i, k])
  }
  for (let i = 0; i < columns; i++) [0, rows - 1].forEach((k) => visit(i, k))
  for (let k = 0; k < rows; k++) [0, columns - 1].forEach((i) => visit(i, k))
  while (queue.length) {
    const [i, k] = queue.pop()!
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) visit(i + a, k + b)
  }
  const open = (x: number, z: number) => {
    const [i, k] = [xs.findIndex((one, n) => x >= one && x < (xs[n + 1] ?? -Infinity)), zs.findIndex((one, n) => z >= one && z < (zs[n + 1] ?? -Infinity))]
    return i < 0 || k < 0 || outside.has(cell(i, k))
  }
  const looks = wallAt.map((mine, n) => {
    if (!mine.length) return null
    const [x, z] = [mx[n % columns]!, mz[Math.floor(n / columns)]!]
    const near = SKIN - 0.5
    const isSkin = [-near, 0, near].some((dx) => [-near, 0, near].some((dz) => open(x + dx, z + dz)))
    const skin = isSkin ? mine.find(({ wall }) => wall.outside)?.wall.outside ?? "plaster" : null
    return { skin, opening: openings.find(({ rect }) => has(rect, x, z)) }
  })
  const same = (a: typeof looks[number] | undefined, b: typeof looks[number] | undefined) => !!a && !!b && a.skin === b.skin && a.opening === b.opening
  const done = new Set<number>()
  const pieces: Piece[] = []
  for (let k = 0; k < rows; k++) for (let i = 0; i < columns; i++) {
    const look = looks[cell(i, k)]
    if (!look || done.has(cell(i, k))) continue
    const fits = (i1: number, k1: number) => {
      for (let b = k; b <= k1; b++) for (let a = i; a <= i1; a++) if (a >= columns || b >= rows || done.has(cell(a, b)) || !same(looks[cell(a, b)], look)) return false
      return true
    }
    let best = [i, k] as const
    let size = 0
    for (const first of ["x", "z"] as const) {
      let [i1, k1] = [i, k]
      const grow = (axis: "x" | "z") => { while (fits(axis === "x" ? i1 + 1 : i1, axis === "z" ? k1 + 1 : k1)) if (axis === "x") i1++; else k1++ }
      grow(first)
      grow(first === "x" ? "z" : "x")
      const area = (xs[i1 + 1]! - xs[i]!) * (zs[k1 + 1]! - zs[k]!)
      if (area > size) [best, size] = [[i1, k1], area]
    }
    for (let b = k; b <= best[1]; b++) for (let a = i; a <= best[0]; a++) done.add(cell(a, b))
    pieces.push({ level, ...look, rect: [xs[i]!, xs[best[0] + 1]!, zs[k]!, zs[best[1] + 1]!] })
  }
  const hollow: Rect[] = []
  for (let k = 0; k < rows; k++) for (let i = 0; i < columns; i++) {
    const empty = (at: number) => at < columns && !outside.has(cell(at, k)) && !wallAt[cell(at, k)]!.length
    if (!empty(i)) continue
    const first = i
    while (empty(i + 1)) i++
    hollow.push([xs[first]!, xs[i + 1]!, zs[k]!, zs[k + 1]!])
  }
  return { pieces, openings, hollow }
}
const built = { ground: buildLevel("ground"), upper: buildLevel("upper") }
export const PIECES: Record<Level, Piece[]> = { ground: built.ground.pieces, upper: built.upper.pieces }
export const OPENINGS: Opening[] = [...built.ground.openings, ...built.upper.openings]
export const ENTRY = OPENINGS.find(({ kind }) => kind === "entry")
export const PASSAGE = OPENINGS.find(({ kind }) => kind === "passage")
export const GARAGE_DOOR = OPENINGS.find(({ kind }) => kind === "garage")

const around = (rects: readonly Rect[]): Rect => [Math.min(...rects.map((r) => r[0])), Math.max(...rects.map((r) => r[1])), Math.min(...rects.map((r) => r[2])), Math.max(...rects.map((r) => r[3]))]
export const WALLS_BOX = around(PIECES.ground.map(({ rect }) => rect))
export const HOLLOW = { ground: built.ground.hollow, upper: built.upper.hollow } as const
export const AREA: Record<Level, Rect[]> = { ground: [], upper: [] }
for (const level of LEVELS) AREA[level] = [...PIECES[level].map(({ rect }) => rect), ...built[level].hollow]
export const DECKS: Rect[] = LEVELS.includes("upper") ? (HOUSE.parts ?? []).filter(({ kind, level }) => kind === "deck" && level === "upper").flatMap(copiesOf) : []
const drawnRoofs = (HOUSE.roofs ?? []).filter(({ level }) => LEVELS.includes(level))
export const WALL_TOP = { ground: H.ceiling, upper: H.upperCeiling } as const
export const ROOFS = drawnRoofs.filter(({ slopes }) => slopes).map((one) => roofOf(one, one.high === undefined ? WALL_TOP[one.level] : (one.level === "upper" ? H.upper : 0) + one.high))
export const roofsOver = (level: Level) => ROOFS.filter(({ spec }) => spec.level === level)
export interface Flat extends FlatSpec { cuts: readonly Rect[]; id?: string }
const shared = (a: Rect, b: Rect) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[2], b[2]))
export const FLATS: Flat[] = [
  ...(HOUSE.flats ?? []).map((one) => ({ ...one, cuts: [] })),
  ...drawnRoofs.filter(({ slopes }) => !slopes).map(({ id, level, over, color }, i, all): Flat => {
    const [base, whole] = [WALL_TOP[level], (over[1] - over[0]) * (over[3] - over[2])]
    const housed = AREA[level].reduce((sum, one) => sum + shared(one, over), 0) > whole / 2
    return {
      id, over, base, top: base + (housed ? 35 : 22), ...(housed ? { parapet: 28 } : {}), cover: housed ? "gravel" : "metal", color,
      cuts: [...roofsOver(level).map((one) => one.over), ...all.slice(0, i).filter((one) => one.level === level).map((one) => one.over), ...(level === "ground" ? [...AREA.upper, ...DECKS] : [])],
    }
  }),
]
export const SOLAR: SolarSpec[] = HOUSE.solar ?? []
export const FIELDS = laidOf({ ...HOUSE, roofs: drawnRoofs }, AREA.upper)
export const PANELLED = SOLAR.length + FIELDS.length > 0
const LISTED = HOUSE.devices
export const placed = (id: DeviceId) => !LISTED || LISTED.includes(id)
export const panelsShow = (wired: unknown) => PANELLED && (!!LISTED || !!wired)
export const shows = (id: DeviceId, wired: unknown) => (LISTED ? LISTED.includes(id) : !!wired)
export const PARTS = piecesOf(HOUSE, AREA.upper)
export const DETAILS = [...(HOUSE.details ?? []), ...PARTS]
export const FOOTPRINT: Rect[] = (levelOf("ground")?.rooms ?? []).flatMap(({ inside }) => inside.map(([x0, x1, z0, z1]): Rect => [Math.max(x0 - 44, WALLS_BOX[0]), Math.min(x1 + 44, WALLS_BOX[1]), Math.max(z0 - 44, WALLS_BOX[2]), Math.min(z1 + 44, WALLS_BOX[3])]))
export const BOUNDS = around([WALLS_BOX, ...FLATS.map(({ over }) => over), ...(HOUSE.roof ? [HOUSE.roof.over] : []), ...ROOFS.map(({ reach }) => reach)])

export { CM, DOOR_X }
export { leafOf }
export const swingAt = (one: Opening) => swingOf(one, one.axis, [roomOf(one.between[0]), roomOf(one.between[1])], one === ENTRY)
export const depthOf = ({ outward, middle, thick, shift = 0 }: Opening) => (outward ? middle + outward * (thick / 2 - 23) : middle) + shift
export const BACK_DOORS = OPENINGS.filter((one) => one.kind === "entry" && one !== ENTRY)
export const ENTRY_LEAF = ENTRY ? leafOf(ENTRY) : 0
export const PLOT = plotOf(HOUSE)
export const GROUNDS = groundsOf(HOUSE)
export const { wx, wz } = PLOT
const originZ = originOf(HOUSE)[1]
export const wy = (high: number) => (high - H.terrain) * CM
export const planAt = (x: number, z: number) => [(x - wx(0)) / CM, (z - wz(0)) / CM] as const
export const FRONT_FACE = originZ

const spec = HOUSE.roof
export const PITCH = ((spec?.pitch ?? 0) * Math.PI) / 180
export const TAN = Math.tan(PITCH)
const thick = spec?.thick ?? 30
export const ROOF = spec ? (() => {
  const [x0, x1, z0, z1] = spec.over
  const [cross, run]: [Range, Range] = spec.ridge === "z" ? [[x0, x1], [z0, z1]] : [[z0, z1], [x0, x1]]
  const middle = (cross[0] + cross[1]) / 2
  return { ...spec, cross, run, middle, top: spec.eaves + (middle - cross[0]) * TAN }
})() : null
export const overAt = (u: number) => (ROOF ? ROOF.eaves + (ROOF.middle - ROOF.cross[0] - Math.abs(u - ROOF.middle)) * TAN : Infinity)
export const underAt = (u: number) => overAt(u) - thick / Math.cos(PITCH)
export const crossOf = (x: number, z: number) => (ROOF?.ridge === "x" ? z : x)
export const under = (x: number, z: number, level: Level = HAS_UPPER ? "upper" : "ground") => (ROOF && has(ROOF.over, x, z) ? underAt(crossOf(x, z)) : Math.min(Infinity, ...roofsOver(level).filter(({ over }) => has(over, x, z)).map((one) => underOf(one, x, z))))
export const HIGHEST = Math.max(ROOF?.top ?? WALL_TOP[HAS_UPPER ? "upper" : "ground"] + 14, ...ROOFS.map(({ top }) => top), HOUSE.chimney?.top ?? 0, ...FLATS.map(({ top, parapet = 0 }) => top + parapet))
export const SKYLIGHTS = ROOF?.skylights ?? []
export { PANEL }
export const CUT = { ground: 125, upper: H.upper + (HOUSE.heights.upperCut ?? Math.min(125, Math.max(70, ROOF ? underAt(ROOF.cross[0] + 45) - H.upper - 8 : Math.min(125, ...roofsOver("upper").map(({ base }) => base - H.upper - 8))))) } as const

export interface Room {
  id: string
  name: string
  kind: RoomKind
  area: number
  level: Level
  floor: FloorKind
  base: number
  inside: Rect[]
  middle: Point
  lamp: RoomSpec["lamp"]
  side: number
}
const areaOf = ([x0, x1, z0, z1]: Rect) => (x1 - x0) * (z1 - z0)
export const mainRect = (room: Pick<Room, "inside">) => room.inside.reduce((best, one) => (areaOf(one) > areaOf(best) ? one : best))
const specs = HOUSE.levels.flatMap((level) => level.rooms.map((room) => ({ ...room, level: level.id })))
export const ROOMS: Room[] = specs.map(({ id, name, kind, floor, inside, level, area, lamp, side = 0 }) => {
  const [x0, x1, z0, z1] = mainRect({ inside })
  return {
    id, name, kind, floor, inside, level, lamp, side, middle: [(x0 + x1) / 2, (z0 + z1) / 2],
    base: level === "upper" ? H.upper : kind === "garage" ? H.garageFloor : H.ground,
    area: area ?? Math.round(inside.reduce((sum, one) => sum + areaOf(one), 0) / 100) / 100,
  }
})
export const roomOf = (id: string | undefined) => ROOMS.find((room) => room.id === id)
const firstOf = (...kinds: RoomKind[]) => ROOMS.find(({ kind }) => kinds.includes(kind))?.id ?? ""
export const GARAGE_ID = firstOf("garage")
export const TREE = HOUSE.tree
export const TREE_ID = TREE?.room ?? ""
export const POWER_ID = HOUSE.equipment.room ?? GARAGE_ID
export const TECH_ID = HOUSE.equipment.heatPumpRoom
const bands = (HOUSE.details ?? []).filter(({ look, low, roof }) => look === "plaster" && low > 200 && !roof)
export const OVERHEAD = bands.flatMap((one, i) => {
  const same = bands.filter(({ low, high }) => low === one.low && high === one.high)
  return same.length > 2 && bands.indexOf(same[0]!) === i ? [{ over: around(same.map(({ over }) => over)), low: one.low, high: one.high }] : []
})
export const roofAt = (x: number, z: number) => (ROOF && has(ROOF.over, x, z) ? overAt(crossOf(x, z)) : [...ROOFS.filter(({ over }) => has(over, x, z)).map((one) => overOf(one, x, z)), HAS_UPPER && !ROOF && AREA.upper.some((one) => has(one, x, z)) ? H.upperCeiling + 14 : 0].reduce((best, one) => Math.max(best, one), FLATS.reduce((best, { over, top, parapet = 0 }) => (has(over, x, z) ? Math.max(best, top + parapet) : best), H.ceiling)))
export const floorOf = (level: Level) => (level === "ground" ? H.ground : H.upper)

export function nearestRoom(level: Level, x: number, z: number, reach = 60): Room | undefined {
  const [px, pz] = planAt(x, z)
  let best: { room: Room; away: number } | undefined
  for (const room of ROOMS) {
    if (room.level !== level) continue
    for (const [x0, x1, z0, z1] of room.inside) {
      const away = Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(z0 - pz, 0, pz - z1))
      if (away <= reach && away < (best?.away ?? Infinity)) best = { room, away }
    }
  }
  return best?.room
}

export const STANDS: Record<string, { eye: Point; look: Point }> = Object.fromEntries(specs.map(({ id, inside, eye, look }) => {
  const [x0, x1, z0, z1] = mainRect({ inside })
  const [dx, dz] = [Math.min(35, (x1 - x0) / 4), Math.min(35, (z1 - z0) / 4)]
  return [id, { eye: eye ?? [x0 + dx, z1 - dz], look: look ?? [x1 - (x1 - x0) * 0.3, z0 + (z1 - z0) * 0.3] }]
}))
export const lampAt = (room: Room): Point => room.lamp?.at ?? room.middle

const kitchen = kitchenOf(HOUSE)
export const ITEMS = [...(HOUSE.items ?? []), ...kitchen.map((one) => one.placed)]
export const KITCHEN_ITEMS = Object.fromEntries(kitchen.map((one) => [one.placed.item, one.item]))
export const ITEM = "item."
export const BUTTON = "button."
export interface Button extends ButtonSpec { room?: string; view: "outside" | Level }
export const buttonsOf = (house: Pick<House, "buttons">): Button[] => (house.buttons ?? []).map((one) => {
  const room = ROOMS.find(({ level, inside }) => level === one.level && inside.some((rect) => has(rect, one.at[0], one.at[2])))?.id
  return { ...one, room, view: room || one.level === "upper" ? one.level : "outside" }
})
export const BUTTONS = buttonsOf(HOUSE)

const OPEN_EDGES = ROOMS.flatMap((a, i) => ROOMS.slice(i + 1).filter((b) => b.level === a.level).flatMap((b) => a.inside.flatMap((ra) => b.inside.flatMap((rb): { gap: Rect; along: "x" | "z"; between: [string, string] }[] => {
  const [xs, xe, zs, ze] = [Math.max(ra[0], rb[0]), Math.min(ra[1], rb[1]), Math.max(ra[2], rb[2]), Math.min(ra[3], rb[3])]
  if (Math.abs(xe - xs) < 1 && ze - zs > 30) return [{ gap: [xs, xs, zs, ze], along: "x", between: ra[1] === xe && rb[0] === xs ? [a.id, b.id] : [b.id, a.id] }]
  if (Math.abs(ze - zs) < 1 && xe - xs > 30) return [{ gap: [xs, xe, zs, zs], along: "z", between: ra[3] === ze && rb[2] === zs ? [a.id, b.id] : [b.id, a.id] }]
  return []
}))))
export const OPEN_SIDES: Record<string, readonly [boolean, boolean, boolean, boolean]> = Object.fromEntries(ROOMS.flatMap(({ id }) => {
  const mine = OPEN_EDGES.filter(({ between }) => between.includes(id))
  if (!mine.length) return []
  const side = (way: "x" | "z", k: 0 | 1) => mine.some(({ along, between }) => along === way && between[1 - k] === id)
  return [[id, [side("x", 0), side("x", 1), side("z", 0), side("z", 1)]]]
}))
export const SPACES: Room[][] = (() => {
  const group = new Map(ROOMS.map(({ id }) => [id, id]))
  for (const { between: [a, b] } of OPEN_EDGES) {
    const [from, to] = [group.get(b), group.get(a)!]
    for (const [id, one] of group) if (one === from) group.set(id, to)
  }
  return [...new Set(group.values())].map((id) => ROOMS.filter((room) => group.get(room.id) === id))
})()

export const DOORWAYS: { door?: string; gap: Rect; along: "x" | "z"; between: readonly [string, string]; top: number }[] = [
  ...OPENINGS.flatMap(({ id, kind, rect, axis, between: [a, b], top }) => (a && b && a !== b && kind !== "window"
    ? [{ door: ["door", "passage", "sliding"].includes(kind) ? id : undefined, gap: rect, along: axis === "x" ? "z" as const : "x" as const, between: [a, b] as const, top }] : [])),
  ...OPEN_EDGES.map((one) => ({ ...one, top: floorOf(roomOf(one.between[0])!.level) + 400 })),
]

export const STAIRS = HOUSE.stairs
export const STAIRS_VOID = STAIRS?.void

/** Pustki nad parterem: tam antresola nie ma podłogi i widać parter. */
export const VOIDS: Rect[] = (levelOf("upper")?.rooms ?? []).filter(({ kind }) => kind === "void").flatMap(({ inside }) => inside)
/** Krawędzie pustek stykające się z podłogą antresoli, jako wąskie prostokąty pod balustradę. */
export const VOID_EDGES: Rect[] = VOIDS.flatMap(([x0, x1, z0, z1]) =>
  (levelOf("upper")?.rooms ?? []).filter(({ kind }) => kind !== "void").flatMap(({ inside }) => inside).flatMap(([a, b, c, d]): Rect[] => {
    const [xs, xe, zs, ze] = [Math.max(x0, a), Math.min(x1, b), Math.max(z0, c), Math.min(z1, d)]
    if (ze - zs > 4 && Math.abs(b - x0) <= 1) return [[x0 - 4, x0, zs, ze]]
    if (ze - zs > 4 && Math.abs(a - x1) <= 1) return [[x1, x1 + 4, zs, ze]]
    if (xe - xs > 4 && Math.abs(d - z0) <= 1) return [[xs, xe, z0 - 4, z0]]
    if (xe - xs > 4 && Math.abs(c - z1) <= 1) return [[xs, xe, z1, z1 + 4]]
    return []
  }))

export interface Door {
  id: string
  name: string
  level: Level
  room: string
  look?: OpeningSpec["look"]
  tall?: number
  swing?: { at: Point; width: number; shut: number; open: number }
  pocket?: { at: Point; width: number; by: number; along: "x" | "z" }
  optional?: boolean
}
const HALF = Math.PI / 2
const NAMES: Partial<Record<OpeningSpec["kind"], string>> = { entry: "Drzwi wejściowe", passage: "Drzwi do garażu", sliding: "Drzwi tarasowe" }
export const DOORS: Door[] = OPENINGS.filter(({ kind }) => ["door", "entry", "passage", "sliding"].includes(kind)).map((one) => {
  const [a, b] = one.between
  const passing = (id: string | undefined) => !id || ["hall", "stairs"].includes(roomOf(id)!.kind)
  const room = (one.room ?? (one.into === OUTSIDE ? undefined : one.into) ?? (passing(a) ? b ?? a : a)) ?? ""
  const door: Door = { id: one.id, name: one.name ?? NAMES[one.kind] ?? `Drzwi: ${roomOf(room)?.name.toLowerCase()}`, level: one.level, room, look: one.look, optional: one.optional }
  const back = one.kind === "entry" && one !== ENTRY
  if (one.kind !== "door" && !back) return door
  const { hinge: end, side } = swingAt(one)
  if (one.pocket || one.rail) {
    const line = one.middle + (one.rail ? side * (one.thick / 2 + 3) : 0)
    const by = (one.width - 12) * (one.hinge === "end" ? 1 : -1)
    return { ...door, pocket: { at: one.axis === "x" ? [one.from, line] : [line, one.from], width: one.width, by, along: one.axis } }
  }
  const atStart = end !== "end"
  const slit = one.look === "veneer" ? 0.3 : 2
  const deep = back ? depthOf(one) : one.look === "veneer" ? one.middle + (one.into === one.between[0] ? -1 : 1) * (one.thick / 2 + 2) : one.middle + (one.into === a ? -1 : 1) * Math.max(0, one.thick / 2 - 2)
  const wide = back ? leafOf(one) : one.width
  const hinge = atStart ? one.from + slit : one.to - slit
  const shut = one.axis === "x" ? (atStart ? 0 : Math.PI) : atStart ? -HALF : HALF
  const wanted = one.axis === "x" ? (side > 0 ? -HALF : HALF) : side > 0 ? 0 : Math.PI
  const turn = Math.atan2(Math.sin(wanted - shut), Math.cos(wanted - shut))
  return { ...door, ...(back ? { look: one.look ?? "graphite", tall: one.top - one.bottom } : {}), swing: { at: one.axis === "x" ? [hinge, deep] : [deep, hinge], width: wide - 2 * slit, shut, open: shut + (one.angle ? (Math.sign(turn) * one.angle * Math.PI) / 180 : turn) } }
})

export const TERRACES = terracesOf(HOUSE, AREA.ground)
const terraced = TERRACES.map(({ over }) => over)
export const PLAIN_PATIO = HOUSE.outside.patio.flatMap((one) => minus(one, terraced))
export const PATIO = [...PLAIN_PATIO, ...terraced]
export const PATIO_TOP = -2
export const ENTRY_STEP = HOUSE.outside.step && !terraced.some(([a, b, c, d]) => { const [x0, x1, z0, z1] = HOUSE.outside.step!; return a < x1 && b > x0 && c < z1 && d > z0 }) ? HOUSE.outside.step : undefined
export const yardAt = (x: number, z: number) => (PATIO.some((rect) => has(rect, x, z)) ? wy(PATIO_TOP) : 0)
export function groundAt(x: number, z: number) {
  const [px, pz] = planAt(x, z)
  if (ENTRY_STEP && has(ENTRY_STEP, px, pz)) return wy(-17)
  const inEntry = ENTRY && px > ENTRY.from - 60 && px < ENTRY.to + 60 && pz > ENTRY.middle - 200 && pz < ENTRY.middle + 30
  return inEntry || PATIO.some((rect) => has(rect, px, pz)) ? wy(PATIO_TOP) : 0.07
}
export const YARD: { id: YardZone; name: string; label: string; button: readonly [x: number, h: number, z: number] }[] = ([
  ["przed_domem", "Przed domem", "Przed domem (przy wejściu)"], ["lampki_ogrodowe", "Lampki ogrodowe", "Lampki ogrodowe (przy ścieżce)"], ["taras", "Taras", "Taras (od strony ogrodu)"],
] as const).map(([id, name, label]) => ({ id, name, label, button: HOUSE.outside.buttons[id] }))
export const SOFFIT_LAMPS = (HOUSE.outside.lights ?? []).map(({ zone, at: [x, z] }) => ({ zone, x, z, h: Math.min(H.ceiling, ...FLATS.filter(({ over }) => has(over, x, z)).map(({ base }) => base), ...DETAILS.filter(({ over, low }) => low > 200 && has(over, x, z)).map(({ low }) => low)) }))
export const CAMERAS = HOUSE.outside.cameras ?? []
