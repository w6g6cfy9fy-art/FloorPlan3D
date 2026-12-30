<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue"
import type { DeviceId, KitchenSpec, OpeningSpec, PanelField, PartSpec, Point, Rect, RoomKind, WallSpec, YardZone } from "../src/utils/house-scene/house/format"
import { groundsOf } from "../src/utils/house-scene/house/grounds"
import { alongOf, freeOf, frontOf, kitchenItem, spotOn, wideOf } from "../src/utils/house-scene/house/kitchen"
import { fieldIn, laidOf, snapField } from "../src/utils/house-scene/house/panels"
import { CAR_SIZE, CM, plotOf, type Placed } from "../src/utils/house-scene/house/plot"
import { LAMP_DROPS } from "../src/utils/house-scene/house/adopt"
import { buttonIconOf } from "../src/utils/item-icons"
import { freeItemId } from "../src/utils/house-scene/house/upgrade"
import { outdoorOnly, setKind } from "./entities"
import { t } from "./i18n"
import {
  alongWall, around, axisOf, besides, closed, cornered, cornerOf, freeId, longOf, mainEntryOf, metres, moveEnd, moveWall, nearestWall, openingRect, overlap, partnerOf, faceNear, placeAt, rectOf, regionAt, roofSpotAt, roomAt, splitAt, type Turn, wrap,
} from "./model"
import { leafOf, panesOf, swingOf, wingsOf } from "../src/utils/house-scene/house/leaf"
import { boundsOf, moveSide, ringsOf } from "../src/utils/house-scene/house/ring"
import { copiesOf, lookOf, narrowOf, ringOf } from "../src/utils/house-scene/house/parts"
import { OVERHANG, roofOf } from "../src/utils/house-scene/house/roofs"
import { commit, commitRoads, devices, doc, fence, fresh, level, library, planUrl, removeThing, result, roadAt, ui } from "./store"
import { frameOf, lowFirst, topView } from "./topview"

const svg = ref<SVGSVGElement | null>(null)
const size = reactive({ w: 800, h: 600 })
const view = reactive({ x: -200, z: -200, k: 2 })
const cursor = ref<Point>([0, 0])
const start = ref<Point | null>(null)
const typed = ref("")
const guides = ref<{ x?: number; z?: number }>({})
const fine = ref(false)
const turn = ref<Turn>(0)
const calibration = ref<Point[]>([])
const emit = defineEmits<{ calibrate: [points: [Point, Point]] }>()
type Drag = { kind: "layPanels"; from: Point } | { kind: "kitchen"; from: Point; id: string } | { kind: "panels" | "moveKitchen"; id: string; dx: number; dz: number } | { kind: "kitchenEdge"; id: string; side: number } | { kind: "kitchenSpot"; id: string; key: "sink" | "hob" } | { kind: "part"; id: string; dx: number; dz: number } | { kind: "partEdge"; id: string; side: number } | { kind: "roof"; from: Point; id: string } | { kind: "roofEdge"; id: string; side: number } | { kind: "pan"; px: number; pz: number; x: number; z: number; moved: boolean } | { kind: "wall"; id: string; last: number } | { kind: "end"; id: string; end: "from" | "to" }
  | { kind: "opening"; id: string; grab: number } | { kind: "edge"; id: string; start: boolean; off: number; was: OpeningSpec; all: string; turned: boolean; origin?: Point } | { kind: "item" | "button" | "lamp" | "thing"; id: string; dx: number; dz: number } | { kind: "plan"; dx: number; dz: number } | { kind: "stairs" | "road"; from: Point } | { kind: "moveRoad"; id: string; dx: number; dz: number }
let drag: Drag | null = null
let fenceWas: ReturnType<typeof fence> | null = null

const point = (event: PointerEvent | WheelEvent | DragEvent): Point => {
  const box = svg.value!.getBoundingClientRect()
  return [view.x + (event.clientX - box.left) * view.k, view.z + (event.clientY - box.top) * view.k]
}
const grid = (value: number) => { const step = fine.value ? 1 : 5; return Math.round(value / step) * step }
function snap([x, z]: Point): Point {
  const reach = 9 * view.k
  const lines = (k: 0 | 1, value: number) => {
    let best: number | undefined
    for (const one of doc.house!.levels.flatMap(({ walls }) => walls)) for (const end of [one.from, one.to]) if (Math.abs(end[k] - value) < reach && Math.abs(end[k] - value) < Math.abs((best ?? Infinity) - value)) best = end[k]
    if (ui.tool === "build") for (const one of [...(doc.house!.parts ?? []).flatMap((part) => (part.kind === "deck" ? ringOf(part).map((spot) => spot[k]) : [part.over[2 * k]!, (part.over[2 * k]! + part.over[2 * k + 1]!) / 2, part.over[2 * k + 1]!])), ...(ui.build.part === "deck" ? [...path.value.map((spot) => spot[k]), ...(start.value ? [start.value[k]] : []), ...doc.house!.levels.flatMap(({ walls }) => walls.map(rectOf)).flatMap((rect) => [rect[2 * k]!, rect[2 * k + 1]!])] : [])]) if (Math.abs(one - value) < reach && Math.abs(one - value) < Math.abs((best ?? Infinity) - value)) best = one
    return best
  }
  const [gx, gz] = fine.value ? [undefined, undefined] : [lines(0, x), lines(1, z)]
  guides.value = { x: gx, z: gz }
  return [gx ?? grid(x), gz ?? grid(z)]
}
const target = computed<Point>(() => {
  const from = start.value
  if (!from) return cursor.value
  const [dx, dz] = [cursor.value[0] - from[0], cursor.value[1] - from[1]]
  const long = Number(typed.value)
  if (Math.abs(dx) >= Math.abs(dz)) return [long ? from[0] + long * (Math.sign(dx) || 1) : cursor.value[0], from[1]]
  return [from[0], long ? from[1] + long * (Math.sign(dz) || 1) : cursor.value[1]]
})
const lining = computed(() => ui.tool === "build" && ui.build.part !== "post")
const thick = computed(() => (ui.build.part === "deck" ? 6 : ui.build.thick[ui.build.part]))
const path = ref<Point[]>([])
const draftWall = computed(() => {
  if (!lining.value || !start.value) return null
  const wall = { from: start.value, to: target.value, thick: thick.value }
  return { rect: rectOf(wall), long: Math.round(longOf(wall)) }
})

function addPart(part: Omit<PartSpec, "id" | "level">) {
  const all = (doc.house!.parts ??= [])
  const id = freeItemId(all, part.kind)
  all.push({ id, level: ui.level, ...part })
  ui.selected = { type: "part", id }
  commit()
}
const parts = computed(() => (doc.house?.parts ?? []).filter((one) => one.level === ui.level).map((one) => ({ one, rects: copiesOf(one) })))
const otherParts = computed(() => (doc.house?.parts ?? []).filter((one) => one.level !== ui.level).flatMap(copiesOf))
const draftPost = computed<Rect | null>(() => {
  const [[x, z], half] = [cursor.value, thick.value / 2]
  return ui.tool === "build" && ui.build.part === "post" ? [x - half, x + half, z - half, z + half] : null
})
const partSides = (one: PartSpec): { rect: Rect; side: number; along: "x" | "z" }[] => {
  const all = [...grips(one.over, "x"), ...grips(one.over, "z")].map((rect, side) => ({ rect, side, along: side < 2 ? "x" as const : "z" as const }))
  if (one.kind === "deck") return ringOf(one).map((a, side, ring) => {
    const b = ring[(side + 1) % ring.length]!
    const reach = 7 * view.k
    return { side, along: a[0] === b[0] ? "x" : "z", rect: a[0] === b[0] ? [a[0] - reach, a[0] + reach, Math.min(a[1], b[1]), Math.max(a[1], b[1])] : [Math.min(a[0], b[0]), Math.max(a[0], b[0]), a[1] - reach, a[1] + reach] }
  })
  return one.kind === "post" ? [] : all.filter(({ side }) => (side < 2) === (one.over[1] - one.over[0] > one.over[3] - one.over[2]))
}
function addWall() {
  const from = start.value
  if (!from || !level.value) return
  const to = target.value
  const long = Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1])
  if (long < 20) return
  if (ui.build.part === "deck") {
    if (!path.value.length) path.value = [from]
    path.value.push(to)
    const home = [...level.value.walls.map(rectOf), ...level.value.rooms.flatMap(({ inside }) => inside)]
    const rings = ringsOf(path.value, home)
    ;[start.value, typed.value] = [rings.length ? null : to, ""]
    if (!rings.length) return
    path.value = []
    for (const shape of rings) addPart({ kind: "deck", over: boundsOf(shape), shape })
    return
  }
  if (ui.build.part === "girder" || ui.build.part === "beam") {
    const { part } = ui.build
    const along = from[1] === to[1] ? "x" : "z"
    const [x0, x1, z0, z1] = rectOf({ from, to, thick: thick.value })
    const end = part === "beam" ? thick.value / 2 : 0
    addPart({ kind: part, over: along === "x" ? [x0 + end, x1 - end, z0, z1] : [x0, x1, z0 + end, z1 - end], along })
    start.value = part === "beam" ? null : to
    typed.value = ""
    return
  }
  const [a, b] = from[0] + from[1] <= to[0] + to[1] ? [from, to] : [to, from]
  const wall: WallSpec = { id: freeId(doc.house!, `sciana_${level.value.walls.length + 1}`), from: [...a] as Point, to: [...b] as Point, thick: thick.value, ...(thick.value >= 25 ? { outside: "plaster" as const } : {}) }
  level.value.walls.push(wall)
  start.value = to
  typed.value = ""
  commit()
}

const SIZES: Record<OpeningSpec["kind"], [width: number, low?: number, high?: number, panes?: number]> = {
  window: [120, 85, 235], sliding: [240, 0, 235, 2], glass: [200, 0, 240, 2], door: [90], gap: [100], entry: [100], passage: [90], garage: [480],
}
const slide = ([from, to]: readonly [number, number], width: number, middle: number) => Math.max(from, Math.min(to - width, grid(middle - width / 2)))
function gapAt(wall: WallSpec, middle: number): [number, number] {
  const k = axisOf(wall) === "x" ? 0 : 1
  const line = wall.from[1 - k]!
  let [from, to] = [0, longOf(wall)]
  for (const one of level.value!.walls) {
    if (one.id === wall.id || axisOf(one) === axisOf(wall)) continue
    const ends = [one.from[1 - k]!, one.to[1 - k]!]
    if (Math.min(...ends) > line + wall.thick / 2 || Math.max(...ends) < line - wall.thick / 2) continue
    const at = Math.abs(one.from[k]! - wall.from[k]!)
    if (at <= middle) from = Math.max(from, at + one.thick / 2)
    else to = Math.min(to, at - one.thick / 2)
  }
  return [from, to]
}
const holding = ref(false)
const NARROWEST = 30
const grips = ([x0, x1, z0, z1]: Rect, along: "x" | "z") => {
  const reach = Math.min(7 * view.k, (along === "x" ? x1 - x0 : z1 - z0) / 4)
  return along === "x" ? [[x0 - reach, x0 + reach, z0, z1], [x1 - reach, x1 + reach, z0, z1]] as Rect[] : [[x0, x1, z0 - reach, z0 + reach], [x0, x1, z1 - reach, z1 + reach]] as Rect[]
}
const onOpening = ([x, z]: Point) => drawn.value.some(({ rect: [x0, x1, z0, z1] }) => x > x0 - 7 * view.k && x < x1 + 7 * view.k && z > z0 && z < z1)
const draftOpening = computed(() => {
  if (ui.tool !== "opening" || !level.value || holding.value || onOpening(raw.value)) return null
  const wall = nearestWall(level.value, cursor.value, 30 * view.k)
  if (!wall) return null
  const [wanted, low, high, panes] = SIZES[ui.kind]
  const middle = alongWall(wall, cursor.value)
  const free = gapAt(wall, middle)
  const width = Math.min(wanted, free[1] - free[0] - 10)
  if (width < 40) return null
  return { wall, spec: { wall: wall.id, kind: ui.kind, at: slide(free, width, middle), width, ...(low !== undefined ? { low, high } : {}), ...(panes ? { panes } : {}) } }
})
function addOpening() {
  const draft = draftOpening.value
  if (!draft || !level.value) return
  const names = { window: "okno", sliding: "taras", glass: "szyba", door: "drzwi", gap: "przejscie", entry: "wejscie", passage: "do_garazu", garage: "brama" }
  if (["garage", "passage"].includes(ui.kind)) for (const one of doc.house!.levels) one.openings = one.openings.filter(({ kind }) => kind !== ui.kind)
  const one: OpeningSpec = { id: freeId(doc.house!, names[ui.kind]), ...draft.spec }
  if (one.kind === "door") {
    const [a, b] = besides(level.value, one)
    const k = axisOf(draft.wall) === "x" ? 1 : 0
    one.hinge = "start"
    one.into = (cursor.value[k] < draft.wall.from[k] ? a ?? b : b ?? a)?.id
  }
  level.value.openings.push(one)
  ui.selected = { type: "opening", id: one.id }
  commit()
}
const solids = computed(() => [...(level.value?.walls.map(rectOf) ?? []), ...(ui.level === "upper" && doc.house?.stairs ? [doc.house.stairs.void] : [])])
const draftRoom = computed(() => (ui.tool === "room" && level.value && !roomAt(level.value, ...raw.value) ? regionAt([...solids.value, ...level.value.rooms.flatMap(({ inside }) => inside)], raw.value) : []))
const raw = ref<Point>([0, 0])
function guess(area: number): RoomKind {
  const has = (kind: string) => level.value!.rooms.some((one) => one.kind === kind)
  if (ui.level === "upper") return area < 5 ? "wardrobe" : area < 9 ? "bathroom" : "bedroom"
  return area < 3.5 ? "wardrobe" : area < 7 ? (has("bathroom") ? "utility" : "bathroom") : area > 18 && !has("living") ? "living" : !has("kitchen") ? "kitchen" : !has("hall") ? "hall" : "office"
}
function newRoom(kind: RoomKind, inside: Rect[]) {
  const name = t(`room.${kind}`)
  const floor = { bathroom: "slab", utility: "tile", garage: "concrete" }[kind as string] ?? (ui.level === "upper" ? "oak" : "chevron")
  const id = freeId(doc.house!, kind === "living" ? "salon" : { hall: "hol", stairs: "hol_gora", kitchen: "kuchnia", dining: "jadalnia", pantry: "spizarnia", bathroom: "lazienka", bedroom: "sypialnia", kid: "pokoj", office: "gabinet", wardrobe: "garderoba", utility: "kotlownia", garage: "garaz", void: "pustka" }[kind]!)
  fresh.add(id)
  return { id, name, kind, floor: floor as "oak", inside }
}
function addRoom() {
  if (!draftRoom.value.length) return void (ui.notice = t("canvas.openRoom"))
  const room = newRoom(guess(metres(draftRoom.value)), draftRoom.value)
  level.value!.rooms.push(room)
  ui.selected = { type: "room", id: room.id }
  commit()
}
const draftSplit = computed(() => {
  if (ui.tool !== "split" || !level.value) return null
  const room = roomAt(level.value, ...raw.value)
  if (!room) return null
  const k = ui.split === "x" ? 0 : 1
  const at = snap(raw.value)[k]
  const cut = splitAt(room.inside, ui.split, at, raw.value[1 - k]!)
  return cut && { room, ...cut, lines: cut.lines.map(([a, b]) => (k ? [a, at, b, at] : [at, a, at, b])) }
})
function split() {
  const draft = draftSplit.value
  if (!draft) return
  const give = metres(draft.low) < metres(draft.high) ? draft.low : draft.high
  const other = give === draft.low ? draft.high : draft.low
  const kept = draft.room.inside.filter((one) => ![...give, ...other].some((piece) => overlap(one, piece)))
  draft.room.inside = [...other, ...kept]
  delete draft.room.area
  const room = newRoom(guess(metres(give)), give)
  level.value!.rooms.push(room)
  for (const one of doc.house!.items ?? []) if (one.room === draft.room.id) one.room = roomAt(level.value!, one.at[0], one.at[1])?.id ?? one.room
  ui.selected = { type: "room", id: room.id }
  commit()
}
const draftStairs = ref<Rect | null>(null)

const typing = (event: KeyboardEvent) => (event.target as HTMLElement).matches?.("input, select, textarea")
function key(event: KeyboardEvent) {
  if (typing(event) || event.ctrlKey || event.metaKey) return
  fine.value = event.altKey
  if (lining.value && start.value) {
    if (/^\d$/.test(event.key) && typed.value.length < 5) return void (typed.value += event.key)
    if (event.key === "Backspace") return void (typed.value = typed.value.slice(0, -1))
    if (event.key === "Enter") return addWall()
  }
  if (event.key === "Escape") {
    if (start.value || calibration.value.length) [start.value, typed.value, calibration.value, path.value] = [null, "", [], []]
    else if (ui.device || ui.dragging) [ui.device, ui.dragging, ghost.value] = ["", "", null]
    else if (ui.tool !== "select") ui.tool = "select"
    else ui.selected = null
  } else if (event.key === "Delete" || event.key === "Backspace") remove()
  else if (event.key.toLowerCase() === "r") rotate()
}
const keyUp = (event: KeyboardEvent) => { fine.value = event.altKey }
function rotate() {
  if (ui.tool === "split") return void (ui.split = ui.split === "x" ? "z" : "x")
  if (ui.selected?.type === "item" && !ui.dragging) {
    const { id } = ui.selected
    const one = doc.house!.items?.find((item) => item.id === id)
    if (!one) return
    one.turn = (((one.turn ?? 0) + 90) % 360) as Turn
    commit()
  } else turn.value = ((turn.value + 90) % 360) as Turn
}
function dropPanels(gone: (one: PanelField) => boolean) {
  doc.house!.panels = doc.house!.panels?.filter((one) => !gone(one))
  if (!doc.house!.panels?.length) delete doc.house!.panels
}
function remove() {
  const [at, now] = [ui.selected, level.value]
  if (!at || !now) return
  if (at.type === "thing") removeThing(at.id as DeviceId)
  else if (at.type === "panels") dropPanels((one) => one.id === at.id)
  else if (at.type === "kitchen") {
    doc.house!.kitchen = doc.house!.kitchen?.filter(({ id }) => id !== at.id)
    if (!doc.house!.kitchen?.length) delete doc.house!.kitchen
  } else if (at.type === "item") doc.house!.items = doc.house!.items?.filter(({ id }) => id !== at.id)
  else if (at.type === "roof") {
    doc.house!.roofs = doc.house!.roofs?.filter(({ id }) => id !== at.id)
    if (!doc.house!.roofs?.length) delete doc.house!.roofs
    dropPanels((one) => one.roof === at.id)
  } else if (at.type === "part") {
    doc.house!.parts = doc.house!.parts?.filter(({ id }) => id !== at.id)
    if (!doc.house!.parts?.length) delete doc.house!.parts
  } else if (at.type === "button") doc.house!.buttons = doc.house!.buttons?.filter(({ id }) => id !== at.id)
  else if (at.type === "road") {
    const { outside } = doc.house!
    const before = fence()
    if (at.id === "driveway") delete outside.driveway
    else outside.path = outside.path?.filter((_, i) => i !== Number(at.id))
    if (!outside.path?.length) delete outside.path
    ui.selected = null
    return commitRoads(before)
  } else if (at.type === "stairs") delete doc.house!.stairs
  else if (at.type === "wall") {
    now.walls = now.walls.filter(({ id }) => id !== at.id)
    now.openings = now.openings.filter(({ wall }) => wall !== at.id)
  } else if (at.type === "opening") now.openings = now.openings.filter(({ id }) => id !== at.id)
  else {
    now.rooms = now.rooms.filter(({ id }) => id !== at.id)
    doc.house!.items = doc.house!.items?.filter(({ room }) => room !== at.id)
    for (const one of now.openings) for (const field of ["into", "room"] as const) if (one[field] === at.id) delete one[field]
  }
  ui.selected = null
  commit()
}
defineExpose({ fit, remove, rotate })

const placed = computed(() => lowFirst(doc.house?.items ?? [], library.value).flatMap((one) => {
  const item = library.value[one.item]
  return item && (one.room ? level.value?.rooms.some(({ id }) => id === one.room) : ui.level === "ground") ? [{ one, item }] : []
}))
const buttons = computed(() => (doc.house?.buttons ?? []).filter((one) => one.level === ui.level))
const lamps = computed(() => buttons.value.flatMap((one) => (Array.isArray(one.lamp) ? [{ id: one.id, at: one.at, lamp: one.lamp as Point }] : [])))
function nearZone(x: number, z: number) {
  const zones = Object.entries(result()!.outside.buttons) as [YardZone, readonly [number, number, number]][]
  return zones.sort(([, a], [, b]) => Math.hypot(a[0] - x, a[2] - z) - Math.hypot(b[0] - x, b[2] - z))[0]![0]
}
const plot = computed(() => (doc.house && ui.level === "ground" ? plotOf(doc.house) : null))
const onPlot = (x: number, z: number) => !!plot.value && Math.hypot(x - plot.value.middle[0], z - plot.value.middle[1]) < plot.value.radius - 20
const outlined = computed(() => !!doc.house && (doc.house.levels[0]!.rooms.length > 0 || closed(doc.house.levels[0]!.walls.map(rectOf))))
type Side = "heatPump" | "powerBox" | "wallbox" | "water" | "inverter" | "battery"
interface Thing { id: Placed | Side; at: Point; box: Rect; round?: boolean; fill: string; name: string }
const BUILDING = ["plan", "build", "opening", "room", "split", "stairs", "roof", "kitchen"]
const things = computed<Thing[]>(() => {
  const now = plot.value
  if (!now || !doc.house!.levels[0]!.rooms.length || !hasEntry.value || BUILDING.includes(ui.tool)) return []
  const whole = result()!
  const { equipment } = whole
  const { placeOf } = plotOf(whole)
  const right = around(doc.house!.levels[0]!.walls.map(rectOf))[1]
  const thing = (id: Thing["id"], at: Point, box: Rect, fill: string, round = false): Thing => ({ id, at, box, fill, round, name: t(`thing.${id}`) })
  const [w, d] = CAR_SIZE.map((one) => one / CM / 2) as [number, number]
  return [
    thing("suv", placeOf("suv"), [-w, w, -d, d], "#2563eb"), thing("sedan", placeOf("sedan"), [-w, w, -d, d], "#111827"),
    thing("septic", placeOf("septic"), [-62, 62, -62, 62], "#8b8f94", true), thing("station", placeOf("station"), [-45, 45, -45, 45], "#e2e8f0", true),
    thing("heatPump", [right, equipment.heatPump], [8, 108, -55, 55], "#475569"), thing("powerBox", [right, equipment.powerBox], [0, 30, -40, 40], "#64748b"),
    thing("wallbox", equipment.wallbox, [-20, 20, 0, 24], "#a78bfa"), thing("water", equipment.water, [-20, 20, 0, 24], "#38bdf8"),
    thing("inverter", [equipment.inverter.at, equipment.inverter.wall], [-46, 46, 0, 42], "#f59e0b"), thing("battery", [equipment.inverter.battery, equipment.inverter.wall], [-55, 55, 0, 60], "#34d399"),
  ].filter(({ id }) => devices.value.includes(id))
})
function moveThing(id: Thing["id"], [x, z]: Point) {
  const { outside, equipment } = doc.house!
  if (id === "suv" || id === "sedan" || id === "septic" || id === "station") {
    if (onPlot(x, z)) (outside.places ??= {})[id] = [x, z]
    return
  }
  const [x0, x1, z0, z1] = around(doc.house!.levels[0]!.walls.map(rectOf))
  const within = (value: number, a: number, b: number, half = 25) => Math.max(a + half, Math.min(b - half, value))
  if (id === "inverter" || id === "battery") {
    const room = roomAt(level.value!, x, z)
    const rect = room?.inside.find(([a, b, c, d]) => x >= a && x <= b && z >= c && z <= d)
    if (!room || !rect) return
    if (doc.extra.auto && !doc.extra.kept?.includes("inverter")) {
      Object.assign(equipment, JSON.parse(JSON.stringify({ inverter: result()!.equipment.inverter, room: result()!.equipment.room })))
      doc.extra.kept = [...doc.extra.kept ?? [], "inverter"]
    }
    const { inverter } = equipment
    const other = id === "inverter" ? "battery" : "at"
    const now = within(x, rect[0], rect[1], 55)
    inverter[id === "inverter" ? "at" : "battery"] = now
    if (equipment.room !== room.id || inverter.wall !== rect[2] || Math.abs(inverter[other] - now) < 105) inverter[other] = now - 115 - 55 < rect[0] || (now + 170 < rect[1] && inverter[other] > now) ? now + 115 : now - 115
    Object.assign(equipment, { room: room.id })
    inverter.wall = rect[2]
    return
  }
  if (doc.extra.auto) {
    equipment[id] = JSON.parse(JSON.stringify(result()!.equipment[id])) as never
    doc.extra.kept = [...new Set([...doc.extra.kept ?? [], id])]
  }
  if (id === "heatPump" || id === "powerBox") equipment[id] = within(z, z0, z1)
  else equipment[id] = [within(x, x0, x1), equipment[id][1]]
}
const grounds = computed(() => (plot.value ? groundsOf(result()!) : null))
const mainEntry = computed(() => doc.house && mainEntryOf(doc.house)?.id)
const hasEntry = computed(() => !!doc.house?.levels[0]!.openings.some(({ kind }) => kind === "entry"))
const road = computed(() => {
  const [now, all] = [plot.value, grounds.value]
  if (!now || !all) return []
  const strip = (from: number, to: number, start: number): Rect => { const [[x0, z0], [x1, z1]] = [now.toPlan(from, start), now.toPlan(to, now.size.middle + now.size.radius)]; return [x0, x1, z0, z1] }
  const { drive, from, last, wicket } = all
  const { driveway, path } = doc.house!.outside
  return [...(driveway || hasEntry.value ? [strip(drive[0], drive[1], from)] : []), ...(!path?.length && !hasEntry.value ? [] : [last ? strip(last[0], last[1], last[2]) : strip(wicket[0] - 0.08, wicket[1] + 0.06, 2.86)])]
})
const ownRoads = computed(() => {
  const { driveway, path = [] } = doc.house!.outside
  return ui.level === "ground" ? [...(driveway ? [{ id: "driveway", rect: road.value[0] ?? driveway }] : []), ...path.map((rect, i) => ({ id: String(i), rect }))] : []
})
const paved = computed(() => (plot.value && doc.house!.levels[0]!.walls.length ? result()!.outside.patio : []))
const green = computed(() => {
  const now = plot.value
  const all = grounds.value
  return now && all && doc.house!.levels[0]!.rooms.length ? [...all.trees.map(([x, z]) => ({ at: now.toPlan(x, z), r: 0.85 / CM })), ...all.bushes.map(([x, z, r]) => ({ at: now.toPlan(x, z), r: r / CM }))] : []
})
const underlay = computed(() => doc.extra.plans[ui.level])

const roofs = computed(() => (ui.tool === "roof" ? (doc.house?.roofs ?? []).filter((one) => one.level === ui.level).map((one) => ({ one, seams: one.slopes ? roofOf(one, 0).seams : [], reach: one.slopes ? roofOf(one, 0).reach : one.over })) : []))
const draftRoof = computed(() => (ui.tool === "roof" && !ui.roof.panels && doc.house && !draftStairs.value && !roofs.value.some(({ one: { over: [x0, x1, z0, z1] } }) => raw.value[0] > x0 && raw.value[0] < x1 && raw.value[1] > z0 && raw.value[1] < z1) ? roofSpotAt(doc.house, ui.level, raw.value) : undefined))
const faced = ([x, z]: Point): Point => (fine.value ? [grid(x), grid(z)] : [faceNear(doc.house!, 0, x, 10 * view.k) ?? grid(x), faceNear(doc.house!, 1, z, 10 * view.k) ?? grid(z)])
function addRoof(over: Rect) {
  const all = (doc.house!.roofs ??= [])
  const id = freeItemId(all, "roof")
  all.push({ id, level: ui.level, over, slopes: ui.roof.slopes, color: ui.roof.color })
  ui.selected = { type: "roof", id }
  commit()
}
const roofUnder = ([x, z]: Point) => doc.house!.roofs?.findLast(({ level, over: [x0, x1, z0, z1], slopes, overhang = OVERHANG }) => { const out = slopes ? overhang : 0; return level === ui.level && x > x0 - out && x < x1 + out && z > z0 - out && z < z1 + out })
const upstairs = computed(() => doc.house?.levels.find(({ id }) => id === "upper")?.rooms.flatMap(({ inside }) => inside) ?? [])
const showsRoofs = computed(() => ui.tool === "roof" && !!doc.house)
const laid = computed(() => (showsRoofs.value ? laidOf(doc.house!, upstairs.value).filter(({ roof }) => roof.level === ui.level) : []))
const wantedField = (over: Rect) => { const roof = roofUnder([(over[0] + over[1]) / 2, (over[2] + over[3]) / 2]); const field = roof && fieldIn(roof, over); return field && !fine.value ? snapField(doc.house!, upstairs.value, field) : field }
const draftPanels = computed(() => {
  if (!showsRoofs.value || !ui.roof.panels) return []
  const [x, z] = raw.value
  const field = wantedField(draftStairs.value ?? [x, x, z, z])
  return field ? laidOf({ roofs: doc.house!.roofs, panels: [{ id: "draft", ...field }] }, upstairs.value).flatMap(({ cells }) => cells) : []
})
function addPanels(over: Rect) {
  const field = wantedField(over)
  if (!field || !laidOf({ roofs: doc.house!.roofs, panels: [{ id: "draft", ...field }] }, upstairs.value).length) return void (ui.notice = t("canvas.panelsHere"))
  const all = (doc.house!.panels ??= [])
  const id = freeItemId(all, "panels")
  all.push({ id, ...field })
  ui.selected = { type: "panels", id }
  commit()
}
const kitchen = computed(() => (doc.house?.kitchen ?? []).filter((one) => one.level === ui.level).flatMap((one) => {
  const drawn = kitchenItem(doc.house!, one)
  if (!drawn) return []
  const [over, front] = [freeOf(doc.house!.kitchen!, one), frontOf(doc.house!, one)]
  const deep = front[0] === "z" ? over[3] - over[2] : over[1] - over[0]
  const spots = (["sink", "hob"] as const).flatMap((key) => (one[key] === undefined || one.kind === "tall" ? [] : [{ key, at: spotOn(over, front, Math.min(one[key], wideOf(doc.house!, one)), deep / 2) }]))
  return [{ one, over, item: drawn.item, placed: drawn.placed, spots }]
}))
function addKitchen(over: Rect) {
  if (!roomAt(level.value!, (over[0] + over[1]) / 2, (over[2] + over[3]) / 2)) return void (ui.notice = t("canvas.kitchenHere"))
  const all = (doc.house!.kitchen ??= [])
  const { kind, look, top } = ui.kitchen
  const id = freeItemId(all, kind)
  const one: KitchenSpec = { id, kind, level: ui.level, over, ...(look ? { look } : {}), ...(top && kind !== "tall" ? { top } : {}) }
  one.front = frontOf(doc.house!, one)
  all.push(one)
  ui.selected = { type: "kitchen", id }
  commit()
}
function stuck([x0, x1, z0, z1]: Rect): Rect {
  const by = ([a, b]: readonly [number, number], k: 0 | 1) => { const shifts = fine.value ? [] : [a, b].flatMap((side) => { const face = faceNear(doc.house!, k, side, 8 * view.k); return face === undefined ? [] : [face - side] }); return shifts.sort((p, q) => Math.abs(p) - Math.abs(q))[0] ?? 0 }
  const [dx, dz] = [by([x0, x1], 0), by([z0, z1], 1)]
  return [x0 + dx, x1 + dx, z0 + dz, z1 + dz]
}
function holdEdge(id: string, at: Point, end?: "from" | "to"): Drag {
  const now = level.value!
  const one = now.openings.find((opening) => opening.id === id)!
  const along = alongWall(now.walls.find((wall) => wall.id === one.wall)!, at)
  const start = end ? end === "from" : along < one.at + one.width / 2
  const turned = !!partnerOf(now, one, start ? "from" : "to")
  return { kind: "edge", id, start, off: along - (start ? one.at : one.at + one.width), was: JSON.parse(JSON.stringify(one)), all: JSON.stringify(now.openings), turned, ...(turned && !end ? { origin: at } : {}) }
}
function down(event: PointerEvent) {
  if (event.button === 2 || !level.value) return
  ;(document.activeElement as HTMLElement | null)?.blur?.()
  svg.value!.setPointerCapture(event.pointerId)
  const at = point(event)
  raw.value = at
  cursor.value = snap(at)
  const pan = () => { drag = { kind: "pan", px: event.clientX, pz: event.clientY, x: view.x, z: view.z, moved: false } }
  if (event.button === 1) return pan()
  if (ui.scaling) {
    calibration.value = [...calibration.value, at]
    if (calibration.value.length === 2) {
      emit("calibrate", calibration.value as [Point, Point])
      calibration.value = []
    }
    return
  }
  if (ui.tool === "build" && ui.build.part === "post") return void addPart({ kind: "post", over: draftPost.value! })
  if (lining.value) return start.value ? addWall() : void (start.value = cursor.value)
  const hit = (event.target as Element).closest<SVGElement>("[data-hit]")
  const [type, id = ""] = (hit?.dataset.hit ?? "").split(":")
  if (ui.tool === "opening" && type !== "opening" && type !== "edge") return draftOpening.value ? addOpening() : pan()
  if (ui.tool === "room") return addRoom()
  if (ui.tool === "split") return draftSplit.value ? split() : pan()
  if (ui.tool === "stairs" && ui.level === "ground") return void (drag = { kind: "stairs", from: cursor.value })
  if (ui.tool === "road" && ui.level === "ground") return void (drag = { kind: "road", from: cursor.value })
  if (type === "kitchenEdge") return void (drag = { kind: "kitchenEdge", id, side: Number(hit?.dataset.side) })
  if (type === "kitchenSpot") return void (drag = { kind: "kitchenSpot", id, key: hit!.dataset.spot as "sink" })
  if (type === "kitchen" && ui.tool === "select") {
    ui.selected = { type, id }
    const { over } = doc.house!.kitchen!.find((one) => one.id === id)!
    return void (drag = { kind: "moveKitchen", id, dx: over[0] - at[0], dz: over[2] - at[1] })
  }
  if (ui.tool === "kitchen") return void (drag = { kind: "kitchen", from: at, id: type === "kitchen" ? id : "" })
  if (ui.tool === "roof") {
    const side = Number(hit?.dataset.side)
    if (type === "panels") {
      ui.selected = { type, id }
      const one = doc.house!.panels!.find((panels) => panels.id === id)!
      return void (drag = { kind: "panels", id, dx: one.at[0] - at[0], dz: one.at[1] - at[1] })
    }
    if (ui.roof.panels) return void (drag = { kind: "layPanels", from: at })
    if (type === "roofEdge") return void (drag = { kind: "roofEdge", id, side })
    return void (drag = { kind: "roof", from: at, id: type === "roof" ? id : "" })
  }
  if (ui.tool === "plan" && underlay.value) return void (drag = { kind: "plan", dx: underlay.value.x - at[0], dz: underlay.value.z - at[1] })
  if (ui.dragging) {
    hover(at)
    return settle()
  }
  if (((ui.tool === "device" && ui.device) || ui.tool === "light") && type !== "button" && type !== "lamp") {
    const all = (doc.house!.buttons ??= [])
    const own = freeItemId(all, ui.tool === "light" ? "light" : "button")
    if (ui.level === "ground" && !roomAt(level.value, ...at) && !onPlot(...at)) return void (ui.notice = t("canvas.onPlot"))
    const [x, z] = [grid(at[0]), grid(at[1])]
    const room = roomAt(level.value, ...at)
    if (ui.tool === "light" && !room && ui.level === "upper") return void (ui.notice = t("canvas.openLight"))
    if (ui.device && outdoorOnly(ui.device) && (room || ui.level === "upper")) return void (ui.notice = t("canvas.outdoors"))
    const { ceiling, upper = ceiling + 34, upperCeiling = upper + 265 } = doc.house!.heights
    const under = (ui.level === "upper" ? upperCeiling - upper : ceiling) - (room?.lamp?.drop ?? LAMP_DROPS[room?.lamp?.style ?? ""] ?? 0) - 10
    all.push({ id: own, level: ui.level, at: [x, room ? (ui.tool === "light" ? under : 120) : 200, z], ...(ui.tool === "light" ? { lamp: room ? [x, z] as Point : nearZone(x, z) } : {}) })
    if (ui.device) setKind(all.at(-1)!, ui.device)
    ui.device = ""
    ui.selected = { type: "button", id: own }
    return commit()
  }
  if (type === "end") {
    const [wallId, end] = [id, hit!.dataset.end as "from" | "to"]
    drag = { kind: "end", id: wallId, end }
  } else if (type === "wall") {
    ui.selected = { type, id }
    const wall = level.value.walls.find((one) => one.id === id)!
    drag = { kind: "wall", id, last: at[axisOf(wall) === "x" ? 1 : 0] - wall.from[axisOf(wall) === "x" ? 1 : 0] }
  } else if (type === "edge") {
    ui.selected = { type: "opening", id }
    holding.value = true
    drag = holdEdge(id, at)
  } else if (type === "opening") {
    ui.selected = { type, id }
    holding.value = true
    const one = level.value.openings.find((opening) => opening.id === id)!
    drag = { kind: "opening", id, grab: alongWall(level.value.walls.find((wall) => wall.id === one.wall)!, at) - one.at - one.width / 2 }
  } else if (type === "button") {
    ui.selected = { type, id }
    const one = buttons.value.find((button) => button.id === id)!
    drag = { kind: "button", id, dx: one.at[0] - at[0], dz: one.at[2] - at[1] }
  } else if (type === "lamp") {
    ui.selected = { type: "button", id }
    const lamp = buttons.value.find((button) => button.id === id)!.lamp as Point
    drag = { kind: "lamp", id, dx: lamp[0] - at[0], dz: lamp[1] - at[1] }
  } else if (type === "road") {
    ui.selected = { type, id }
    const rect = roadAt(id)!
    fenceWas = fence()
    drag = { kind: "moveRoad", id, dx: rect[0] - at[0], dz: rect[2] - at[1] }
  } else if (type === "part") {
    ui.selected = { type, id }
    const { over } = doc.house!.parts!.find((part) => part.id === id)!
    drag = { kind: "part", id, dx: over[0] - at[0], dz: over[2] - at[1] }
  } else if (type === "partEdge") {
    drag = { kind: "partEdge", id, side: Number(hit?.dataset.side) }
  } else if (type === "thing") {
    ui.selected = { type, id }
    const one = things.value.find((thing) => thing.id === id)!
    drag = { kind: "thing", id, dx: one.at[0] - at[0], dz: one.at[1] - at[1] }
  } else if (type === "item") {
    ui.selected = { type, id }
    const one = doc.house!.items!.find((item) => item.id === id)!
    drag = { kind: "item", id, dx: one.at[0] - at[0], dz: one.at[1] - at[1] }
  } else {
    if (type === "room") ui.selected = { type, id }
    else ui.selected = type === "stairs" ? { type } : null
    pan()
  }
}
function move(event: PointerEvent) {
  if (!level.value) return
  const at = point(event)
  raw.value = at
  fine.value = event.altKey
  cursor.value = snap(at)
  if (ui.dragging) hover(at)
  if (!drag) return
  if (drag.kind === "pan") {
    const [dx, dz] = [event.clientX - drag.px, event.clientY - drag.pz]
    if (Math.hypot(dx, dz) > 3) drag.moved = true
    if (drag.moved) Object.assign(view, { x: drag.x - dx * view.k, z: drag.z - dz * view.k })
  } else if (drag.kind === "wall") {
    const { id, last } = drag
    const wall = level.value.walls.find((one) => one.id === id)!
    const k = axisOf(wall) === "x" ? 1 : 0
    const by = grid(at[k] - last) - wall.from[k]
    if (Math.abs(at[k] - last - wall.from[k]) > 3 * view.k || fine.value) moveWall(level.value, id, by, doc.house!.items, doc.house!.roofs, doc.house!.kitchen)
  } else if (drag.kind === "end") {
    const { id, end } = drag
    const wall = level.value.walls.find((one) => one.id === id)!
    moveEnd(level.value, wall, end, cursor.value[axisOf(wall) === "x" ? 0 : 1])
  } else if (drag.kind === "edge") {
    if (drag.origin) {
      const [dx, dz] = [Math.abs(at[0] - drag.origin[0]), Math.abs(at[1] - drag.origin[1])]
      if (Math.max(dx, dz) < 4 * view.k) return
      const one = level.value.openings.find((opening) => opening.id === (drag as { id: string }).id)!
      const wall = level.value.walls.find((other) => other.id === one.wall)!
      const end = drag.start ? "from" : "to"
      const [other, corner] = [partnerOf(level.value, one, end), cornerOf(level.value, wall, end)]
      if (other && corner && (dx > dz ? "x" : "z") !== axisOf(wall)) {
        ui.selected = { type: "opening", id: other.id }
        drag = holdEdge(other.id, drag.origin, corner.end)
      } else delete drag.origin
    }
    const { id, start, off, was, turned } = drag
    level.value.openings = JSON.parse(drag.all)
    const one = level.value.openings.find((opening) => opening.id === id)!
    const wall = level.value.walls.find((other) => other.id === one.wall)!
    const end = was.at + was.width
    const near = level.value.openings.filter((other) => other.id !== id && other.wall === one.wall)
    const free = gapAt(wall, was.at + was.width / 2)
    const low = Math.max(free[0], ...near.map((other) => other.at + other.width).filter((side) => side <= was.at + 1))
    const high = Math.min(free[1], ...near.map((other) => other.at).filter((side) => side >= end - 1))
    const to = grid(alongWall(wall, at) - off)
    if (start) one.at = Math.min(Math.max(to, low), end - NARROWEST)
    one.width = start ? end - one.at : Math.max(Math.min(to, high), was.at + NARROWEST) - was.at
    drag.turned = false
    const past = start ? low - to : to - high
    const corner = (start ? low === free[0] : high === free[1]) && cornerOf(level.value, wall, start ? "from" : "to")
    if (corner && past > (turned ? 0 : corner.wall.thick / 2)) {
      const round = Math.abs(alongWall(corner.wall, at) - (corner.end === "from" ? 0 : longOf(corner.wall)))
      drag.turned = wrap(level.value, one, start ? "from" : "to", Math.max(100, grid(round)), () => freeId(doc.house!, "okno"))
    }
    if (was.posts) one.posts = was.posts.map((post) => Math.round((post * one.width) / was.width))
  } else if (drag.kind === "opening") {
    const { id, grab } = drag
    const one = level.value.openings.find((opening) => opening.id === id)!
    if (cornered(level.value, one).length > 1) return
    const wall = level.value.walls.find((other) => other.id === one.wall)!
    const middle = alongWall(wall, at) - grab
    const free = gapAt(wall, middle)
    if (free[1] - free[0] >= one.width) one.at = slide(free, one.width, middle)
  } else if (drag.kind === "item") {
    const { id } = drag
    const one = doc.house!.items!.find((item) => item.id === id)!
    const item = library.value[one.item]!
    const where = item.mount === "wall" ? at : [at[0] + drag.dx, at[1] + drag.dz] as Point
    const next = placeAt(level.value, item, where, one.turn ?? 0, grid, onPlot)
    if (next) Object.assign(one, next)
  } else if (drag.kind === "roofEdge") {
    const { id, side } = drag
    const one = doc.house!.roofs!.find((roof) => roof.id === id)!
    const next = [...one.over] as [number, number, number, number]
    const wanted = faced(at)[side < 2 ? 0 : 1]
    next[side] = side % 2 ? Math.max(next[side - 1]! + 60, wanted) : Math.min(next[side + 1]! - 60, wanted)
    one.over = next
  } else if (drag.kind === "part") {
    const { id, dx, dz } = drag
    const one = doc.house!.parts!.find((part) => part.id === id)!
    const [x0, x1, z0, z1] = one.over
    const [x, z] = [grid(at[0] + dx), grid(at[1] + dz)]
    if (Math.hypot(x - x0, z - z0) <= 3 * view.k && !fine.value) return
    one.over = [x, x + x1 - x0, z, z + z1 - z0]
    if (one.shape) one.shape = one.shape.map(([px, pz]): Point => [px + x - x0, pz + z - z0])
  } else if (drag.kind === "partEdge") {
    const { id, side } = drag
    const one = doc.house!.parts!.find((part) => part.id === id)!
    if (one.kind === "deck") {
      const ring = ringOf(one)
      one.shape = moveSide(ring, side, faced(at)[ring[side]![0] === ring[(side + 1) % ring.length]![0] ? 0 : 1])
      one.over = boundsOf(one.shape)
      return
    }
    const next = [...one.over] as [number, number, number, number]
    const [wanted, least] = [faced(at)[side < 2 ? 0 : 1], narrowOf(one) + 5]
    next[side] = side % 2 ? Math.max(next[side - 1]! + least, wanted) : Math.min(next[side + 1]! - least, wanted)
    one.over = next
  } else if (drag.kind === "panels") {
    const { id, dx, dz } = drag
    const next: Point = [grid(at[0] + dx), grid(at[1] + dz)]
    const roof = roofUnder(next)
    if (roof && fieldIn(roof, [next[0], next[0], next[1], next[1]])) {
      const one = doc.house!.panels!.find((other) => other.id === id)!
      const field = { ...one, at: next, roof: roof.id }
      Object.assign(one, fine.value ? field : snapField(doc.house!, upstairs.value, field, id), { id })
    }
  } else if (drag.kind === "moveKitchen") {
    const { id, dx, dz } = drag
    const one = doc.house!.kitchen!.find((other) => other.id === id)!
    const [x0, x1, z0, z1] = one.over
    const [x, z] = [grid(at[0] + dx), grid(at[1] + dz)]
    if (Math.hypot(x - x0, z - z0) <= 3 * view.k && !fine.value) return
    one.over = [-1e6, -1e6, -1e6, -1e6]
    const next = stuck([x, x + x1 - x0, z, z + z1 - z0])
    one.over = roomAt(level.value, (next[0] + next[1]) / 2, (next[2] + next[3]) / 2) ? next : [x0, x1, z0, z1]
  } else if (drag.kind === "kitchenEdge") {
    const { id, side } = drag
    const one = doc.house!.kitchen!.find((other) => other.id === id)!
    const next = [...one.over] as [number, number, number, number]
    one.over = [-1e6, -1e6, -1e6, -1e6]
    const wanted = faced(at)[side < 2 ? 0 : 1]
    next[side] = side % 2 ? Math.max(next[side - 1]! + 30, wanted) : Math.min(next[side + 1]! - 30, wanted)
    one.over = next
  } else if (drag.kind === "kitchenSpot") {
    const { id, key } = drag
    const one = doc.house!.kitchen!.find((other) => other.id === id)!
    const wide = wideOf(doc.house!, one)
    one[key] = Math.round(Math.max(30, Math.min(wide - 30, alongOf(freeOf(doc.house!.kitchen!, one), frontOf(doc.house!, one), at))))
  } else if (drag.kind === "roof" || drag.kind === "layPanels" || drag.kind === "kitchen") {
    if (!draftStairs.value && Math.hypot(at[0] - drag.from[0], at[1] - drag.from[1]) < 8 * view.k) return
    const [[ax, az], [bx, bz]] = [faced(drag.from), faced(at)]
    draftStairs.value = [Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz)]
  } else if (drag.kind === "moveRoad") {
    const rect = roadAt(drag.id)!
    const [x, z] = [grid(at[0] + drag.dx), grid(at[1] + drag.dz)]
    Object.assign(rect, [x, x + rect[1] - rect[0], z, z + rect[3] - rect[2]])
  } else if (drag.kind === "thing") {
    moveThing(drag.id as Thing["id"], [grid(at[0] + drag.dx), grid(at[1] + drag.dz)])
  } else if (drag.kind === "button") {
    const { id, dx, dz } = drag
    const one = doc.house!.buttons!.find((button) => button.id === id)!
    const next: Point = [grid(at[0] + dx), grid(at[1] + dz)]
    if (ui.level === "upper" || onPlot(...next)) one.at = [next[0], one.at[1], next[1]]
  } else if (drag.kind === "lamp") {
    const { id, dx, dz } = drag
    const one = doc.house!.buttons!.find((button) => button.id === id)!
    const lamp = one.lamp as Point
    const next: Point = [grid(at[0] + dx), grid(at[1] + dz)]
    if (!roomAt(level.value, ...next)) return
    one.at = [one.at[0] + next[0] - lamp[0], one.at[1], one.at[2] + next[1] - lamp[1]]
    one.lamp = next
  } else if (drag.kind === "plan") Object.assign(underlay.value!, { x: at[0] + drag.dx, z: at[1] + drag.dz })
  else if (drag.kind === "road" || drag.kind === "stairs") {
    const [[ax, az], [bx, bz]] = [drag.from, cursor.value]
    draftStairs.value = [Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz)]
  }
}
const PANEL = 300
function uncover() {
  const { type, id } = { id: "", ...ui.selected }
  const rect = type === "opening" ? drawn.value.find(({ one }) => one.id === id)?.rect : type === "kitchen" ? doc.house!.kitchen?.find((one) => one.id === id)?.over : type === "part" && !start.value ? doc.house!.parts?.find((one) => one.id === id)?.over : null
  if (!rect || size.w < 3 * PANEL) return
  const hidden = rect[1] + 10 * view.k - (view.x + (size.w - PANEL) * view.k)
  if (hidden > 0) view.x += hidden
}
function up() {
  const was = drag
  drag = null
  holding.value = false
  uncover()
  if (!was || was.kind === "pan") return
  if (was.kind === "roof") {
    const over = draftStairs.value
    draftStairs.value = null
    if (over) return over[1] - over[0] < 60 || over[3] - over[2] < 60 ? undefined : addRoof(over)
    if (was.id) return void (ui.selected = { type: "roof", id: was.id })
    const found = roofSpotAt(doc.house!, ui.level, was.from)
    if (found) addRoof(found)
    else ui.notice = t("canvas.roofHere")
    return
  }
  if (was.kind === "layPanels") {
    const [x, z] = was.from
    const over = draftStairs.value ?? [x, x, z, z]
    draftStairs.value = null
    return addPanels(over)
  }
  if (was.kind === "kitchen") {
    const over = draftStairs.value
    draftStairs.value = null
    if (!over && was.id) return void (ui.selected = { type: "kitchen", id: was.id })
    if (!over) return void (ui.notice = t("canvas.kitchenHow"))
    return over[1] - over[0] < 30 || over[3] - over[2] < 30 ? undefined : addKitchen(over)
  }
  if (was.kind === "road") {
    const over = draftStairs.value
    draftStairs.value = null
    if (!over || over[1] - over[0] < 60 || over[3] - over[2] < 60) return
    const { outside } = doc.house!
    const before = fence()
    if (ui.road === "driveway") outside.driveway = over
    else (outside.path ??= []).push(over)
    return commitRoads(before)
  }
  if (was.kind === "moveRoad" && fenceWas) return commitRoads(fenceWas)
  if (was.kind === "stairs") {
    const over = draftStairs.value
    draftStairs.value = null
    if (!over || over[1] - over[0] < 60 || over[3] - over[2] < 60) return
    doc.house!.stairs = { flights: [{ over, up: over[1] - over[0] > over[3] - over[2] ? "x+" : "z-", steps: 17 }], void: over, room: "" }
    ui.tool = "select"
    ui.selected = { type: "stairs" }
  }
  commit()
}
function wheel(event: WheelEvent) {
  const at = point(event)
  const k = Math.min(8, Math.max(0.2, view.k * Math.exp(Math.max(-60, Math.min(60, event.deltaY)) * 0.003)))
  Object.assign(view, { x: at[0] - ((at[0] - view.x) * k) / view.k, z: at[1] - ((at[1] - view.z) * k) / view.k, k })
}
const ghost = ref<ReturnType<typeof placeAt>>(null)
function over(event: DragEvent) {
  if (!library.value[ui.dragging] || !level.value) return
  event.preventDefault()
  hover(point(event))
}
function hover(at: Point) {
  const item = library.value[ui.dragging]
  ghost.value = item && level.value ? placeAt(level.value, item, at, turn.value, grid, onPlot) : null
}
function drop(event: DragEvent) {
  event.preventDefault()
  settle()
  ghost.value = null
  ui.dragging = ""
}
function settle() {
  const item = ui.dragging
  if (!item) return
  if (!ghost.value) ui.notice = t("canvas.inRoom")
  else {
    const all = (doc.house!.items ??= [])
    const id = freeItemId(all, item)
    all.push({ id, item, ...ghost.value })
    ui.selected = { type: "item", id }
    ghost.value = null
    ui.dragging = ""
    commit()
  }
}

function fit(whole = false) {
  const { middle: [mx, mz], radius } = plot.value ?? { middle: [0, 0], radius: 0 }
  const rects: Rect[] = whole && radius ? [[mx - radius, mx + radius, mz - radius, mz + radius]] : [...doc.house?.levels.flatMap(({ walls }) => walls.map(rectOf)) ?? [], ...(doc.house?.parts ?? []).flatMap(copiesOf)]
  const plan = underlay.value
  if (plan && !rects.length) rects.push([plan.x - plan.width / 2, plan.x + plan.width / 2, plan.z - plan.height / 2, plan.z + plan.height / 2])
  const [x0, x1, z0, z1] = rects.length ? around(rects) : [0, 1200, 0, 1000]
  const [left, right] = size.w > 1000 ? [250, 285] : [size.w * 0.08, size.w * 0.08]
  const k = Math.max((x1 - x0) / (size.w - left - right), (z1 - z0) / (size.h * 0.78))
  Object.assign(view, { k, x: (x0 + x1) / 2 - ((size.w + left - right) * k) / 2, z: (z0 + z1) / 2 - (size.h * k) / 2 })
}
watch(() => [ui.tool, ui.level, ui.build.part], () => { [start.value, typed.value, calibration.value, guides.value, path.value] = [null, "", [], {}, []] })
watch(() => ui.tool, (tool) => { if (tool === "road") nextTick(() => fit(true)) })
let observer: ResizeObserver | undefined
onMounted(() => {
  let first = true
  observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry!.contentRect
    if (!width || !height) return
    Object.assign(view, { x: view.x + ((size.w - width) * view.k) / 2, z: view.z + ((size.h - height) * view.k) / 2 })
    Object.assign(size, { w: width, h: height })
    if (first) fit()
    first = false
  })
  observer.observe(svg.value!)
  addEventListener("keydown", key)
  addEventListener("keyup", keyUp)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  removeEventListener("keydown", key)
  removeEventListener("keyup", keyUp)
})

const step = computed(() => (view.k > 2.5 ? 100 : 50))
const picked = (type: string, id: string) => ui.selected?.type === type && (!("id" in ui.selected) || ui.selected.id === id)
const COLORS: Partial<Record<RoomKind, string>> = { bathroom: "#1d4b5c", utility: "#3a4252", garage: "#353b45", kitchen: "#5a4a25", living: "#4d3b26", bedroom: "#3a355c", kid: "#4a3455", office: "#26483f", wardrobe: "#403a34", void: "#14181f" }
const drawn = computed(() => (level.value?.openings ?? []).flatMap((one) => {
  const wall = level.value!.walls.find(({ id }) => id === one.wall)
  if (!wall) return []
  let [x0, x1, z0, z1] = openingRect(one, wall)
  for (const end of ["from", "to"] as const) {
    const other = partnerOf(level.value!, one, end)
    const half = other ? level.value!.walls.find(({ id }) => id === other.wall)!.thick / 2 : 0
    if (!half) continue
    if (axisOf(wall) === "x") { if (Math.abs(x0 - wall[end][0]) < 1) x0 -= half; else x1 += half }
    else if (Math.abs(z0 - wall[end][1]) < 1) z0 -= half
    else z1 += half
  }
  let leaf = ""
  let gate = ""
  if (one.kind === "garage") {
    const [a, b] = besides(level.value!, one)
    const deep = a && !b ? -210 : 210
    gate = axisOf(wall) === "x" ? `M${x0} ${deep < 0 ? z0 : z1}v${deep}H${x1}v${-deep}` : `M${deep < 0 ? x0 : x1} ${z0}h${deep}V${z1}h${-deep}`
  }
  if (one.kind === "door" && (one.pocket || one.rail)) {
    const side = axisOf(wall) === "x"
    const { hinge, side: out } = swingOf(one, axisOf(wall), besides(level.value!, one), false)
    const [way, line] = [hinge === "end" ? 1 : -1, (side ? (z0 + z1) / 2 : (x0 + x1) / 2) + (one.rail ? out * (wall.thick / 2 + 4) : 0)]
    const [from, to] = side ? [x0, x1] : [z0, z1]
    const [a, b, far] = way > 0 ? [from, to, to + one.width - 12] : [to, from, from - one.width + 12]
    const tip = Math.min(18, one.width / 4) * way
    leaf = side ? `M${a} ${line}H${b}M${far - tip} ${line - 9}L${far} ${line}L${far - tip} ${line + 9}` : `M${line} ${a}V${b}M${line - 9} ${far - tip}L${line} ${far}L${line + 9} ${far - tip}`
    gate = side ? `M${b} ${line}H${far}` : `M${line} ${b}V${far}`
  }
  const side = axisOf(wall) === "x"
  const [low, line] = side ? [x0, (z0 + z1) / 2] : [z0, (x0 + x1) / 2]
  const at = (along: number, off = 0) => (side ? `${along} ${line + off}` : `${line + off} ${along}`)
  const arc = (hinge: number, way: 1 | -1, w: number, out: 1 | -1) => `M${at(hinge)}L${at(hinge, out * w)}A${w} ${w} 0 0 ${(way * out > 0) === side ? 0 : 1} ${at(hinge + way * w)}`
  if (["door", "entry", "passage"].includes(one.kind) && !one.pocket && !one.rail) {
    const { hinge, side: out } = swingOf(one, axisOf(wall), besides(level.value!, one), one.id === mainEntry.value)
    leaf = hinge === "end" ? arc(low + one.width, -1, leafOf(one), out) : arc(low, 1, leafOf(one), out)
  }
  if (one.kind === "sliding") {
    const edges = panesOf(one)
    const first = openingRect(one, wall)[side ? 0 : 2]
    if (one.swing) {
      const { side: out } = swingOf(one, axisOf(wall), besides(level.value!, one), false)
      leaf = wingsOf(one, [!!partnerOf(level.value!, one, "from"), !!partnerOf(level.value!, one, "to")]).map((end) => (end === "start" ? arc(first, 1, edges[1]!, out) : arc(first + one.width, -1, one.width - edges.at(-2)!, out))).join("")
    } else if (edges.length > 2) {
      const index = Math.min(one.sash ?? 0, edges.length - 2)
      const way = index ? -1 : 1
      const from = first + (index ? edges[index]! : edges[1]!)
      const to = from + way * ((one.slide ?? one.width / (edges.length - 1) - 8))
      const tip = Math.min(18, one.width / 6) * way
      leaf = `M${at(first + edges[index]!)}L${at(first + edges[index + 1]!)}M${at(to - tip, -9)}L${at(to)}L${at(to - tip, 9)}`
      gate = `M${at(from)}L${at(to)}`
    }
  }
  return [{ one, rect: [x0, x1, z0, z1] as Rect, leaf, gate, along: axisOf(wall) }]
}))
const other = computed(() => (ui.level === "upper" ? doc.house?.levels.find(({ id }) => id === "ground")?.walls.map(rectOf) ?? [] : []))
const label = (inside: Rect[]) => { const best = inside.reduce((a, b) => ((a[1] - a[0]) * (a[3] - a[2]) >= (b[1] - b[0]) * (b[3] - b[2]) ? a : b)); return [(best[0] + best[1]) / 2, (best[2] + best[3]) / 2] }
const box = ([x0, x1, z0, z1]: Rect) => ({ x: x0, y: z0, width: x1 - x0, height: z1 - z0 })
const spot = ({ at, turn: way = 0 }: { at: Point; turn?: number }) => `translate(${at[0]} ${at[1]}) rotate(${-way})`
const arrow = computed(() => {
  const flight = doc.house?.stairs?.flights[0]
  if (!flight) return ""
  const [[x0, x1, z0, z1], up] = [flight.over, flight.up]
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2]
  return { "x+": `M${x0 + 15} ${cz}H${x1 - 15}m-15 -12l15 12l-15 12`, "x-": `M${x1 - 15} ${cz}H${x0 + 15}m15 -12l-15 12l15 12`, "z+": `M${cx} ${z0 + 15}V${z1 - 15}m-12 -15l12 15l12 -15`, "z-": `M${cx} ${z1 - 15}V${z0 + 15}m-12 15l12 -15l12 15` }[up]
})
</script>

<template>
  <svg
    ref="svg" class="plan h-full w-full touch-none outline-none" :class="{ drawing: !['select', 'house', 'setup', 'item', 'light', 'device', 'people'].includes(ui.tool) || !!ui.device || !!ui.dragging || ui.scaling }" :viewBox="`${view.x} ${view.z} ${size.w * view.k} ${size.h * view.k}`"
    @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @wheel.prevent="wheel" @contextmenu.prevent="start = null" @dragover="over" @dragleave="ghost = null" @drop="drop"
  >
    <defs>
      <pattern id="grid" :width="step" :height="step" patternUnits="userSpaceOnUse"><path :d="`M${step} 0H0V${step}`" fill="none" stroke="#fff" stroke-opacity=".07" :stroke-width="view.k" /></pattern>
    </defs>
    <rect :x="view.x" :y="view.z" :width="size.w * view.k" :height="size.h * view.k" fill="url(#grid)" />
    <template v-if="plot && (outlined || road.length)">
      <clipPath id="plot"><circle :cx="plot.middle[0]" :cy="plot.middle[1]" :r="plot.radius" /></clipPath>
      <circle :cx="plot.middle[0]" :cy="plot.middle[1]" :r="plot.radius" fill="#14532d" fill-opacity=".28" stroke="#4ade80" stroke-opacity=".55" :stroke-width="view.k * 1.5" pointer-events="none" data-plot />
      <g clip-path="url(#plot)" pointer-events="none">
        <rect v-for="(rect, i) in road" :key="`r${i}`" v-bind="box(rect)" fill="#64748b" fill-opacity=".35" />
        <rect v-for="(rect, i) in paved" :key="`p${i}`" v-bind="box(rect)" fill="#94a3b8" fill-opacity=".3" />
        <circle v-for="(one, i) in green" :key="`g${i}`" :cx="one.at[0]" :cy="one.at[1]" :r="one.r" fill="#22c55e" fill-opacity=".3" />
      </g>
    </template>
    <image
      v-if="underlay" :href="planUrl(underlay.file)" :x="underlay.x - underlay.width / 2" :y="underlay.z - underlay.height / 2" :width="underlay.width" :height="underlay.height"
      preserveAspectRatio="none" :opacity="ui.scaling ? Math.max(0.85, underlay.opacity) : underlay.opacity" :transform="`rotate(${underlay.turn} ${underlay.x} ${underlay.z})`" pointer-events="none"
    />
    <rect v-for="{ id, rect } in ownRoads" :key="`q${id}`" v-bind="box(rect)" clip-path="url(#plot)" :data-hit="`road:${id}`" class="cursor-move" fill="#94a3b8" fill-opacity=".45" :stroke="picked('road', id) ? '#fbbf24' : '#e2e8f0'" :stroke-width="view.k * 1.5" />
    <rect v-for="(rect, i) in other" :key="`o${i}`" v-bind="box(rect)" fill="#94a3b8" opacity=".18" pointer-events="none" />

    <g v-for="room in level?.rooms" :key="room.id" :data-hit="`room:${room.id}`">
      <rect v-for="(rect, i) in room.inside" :key="i" v-bind="box(rect)" :fill="COLORS[room.kind] ?? '#3f3a30'" :fill-opacity="underlay ? 0.45 : 0.8" :stroke="picked('room', room.id) ? '#fbbf24' : 'none'" :stroke-width="view.k * 2" />
    </g>
    <g v-if="doc.house?.stairs" data-hit="stairs" :stroke="picked('stairs', '') ? '#fbbf24' : '#e2e8f0'" fill="none" :stroke-width="view.k * 1.3">
      <rect v-bind="box(doc.house.stairs.void)" fill="#0f172a" fill-opacity=".45" />
      <circle v-if="doc.house.stairs.flights[0]?.spiral" :cx="(doc.house.stairs.void[0] + doc.house.stairs.void[1]) / 2" :cy="(doc.house.stairs.void[2] + doc.house.stairs.void[3]) / 2" :r="Math.min(doc.house.stairs.void[1] - doc.house.stairs.void[0], doc.house.stairs.void[3] - doc.house.stairs.void[2]) / 2" />
      <path :d="arrow" />
    </g>
    <rect v-for="(rect, i) in otherParts" :key="`q${i}`" v-bind="box(rect)" fill="none" stroke="#94a3b8" stroke-opacity=".7" :stroke-width="view.k" :stroke-dasharray="view.k * 5" pointer-events="none" />
    <g v-for="{ one, rects } in parts" :key="`p${one.id}`" :data-hit="`part:${one.id}`" class="cursor-move">
      <polygon v-if="one.kind === 'deck'" :points="ringOf(one).join(' ')" :fill="one.color ?? '#cbd5e1'" fill-opacity=".35" :stroke="picked('part', one.id) ? '#fbbf24' : '#e2e8f0'" :stroke-width="view.k * (picked('part', one.id) ? 2 : 1)" />
      <rect v-for="(rect, i) in one.kind === 'deck' ? [] : rects" :key="i" v-bind="box(rect)" :fill="one.color ?? { plaster: '#cbd5e1', wood: '#a16207', graphite: '#475569' }[lookOf(one)]" :fill-opacity="one.kind === 'post' ? 0.95 : 0.6" :stroke="picked('part', one.id) ? '#fbbf24' : '#e2e8f0'" :stroke-width="view.k * (picked('part', one.id) ? 2 : 1)" :stroke-dasharray="one.kind === 'girder' ? view.k * 5 : undefined" />
      <template v-if="ui.tool === 'select' && picked('part', one.id)"><rect v-for="{ rect, side, along } in partSides(one)" :key="`g${side}`" v-bind="box(rect)" :data-hit="`partEdge:${one.id}`" :data-side="side" class="edge" :style="{ cursor: along === 'x' ? 'ew-resize' : 'ns-resize' }" /></template>
    </g>
    <g v-for="{ one, over, item, placed: spotted, spots } in kitchen" :key="`k${one.id}`" :data-hit="`kitchen:${one.id}`" :class="ui.tool === 'kitchen' ? 'grip cursor-pointer' : 'cursor-move'">
      <g :transform="spot(spotted)" v-html="topView(item)" />
      <rect v-bind="box(over)" fill="transparent" :stroke="picked('kitchen', one.id) ? '#fbbf24' : 'none'" :stroke-width="view.k * 2" />
      <template v-if="picked('kitchen', one.id) && (ui.tool === 'select' || ui.tool === 'kitchen')">
        <rect v-for="(edge, i) in ui.tool === 'select' ? [...grips(one.over, 'x'), ...grips(one.over, 'z')] : []" :key="`g${i}`" v-bind="box(edge)" :data-hit="`kitchenEdge:${one.id}`" :data-side="i" class="edge" :style="{ cursor: i < 2 ? 'ew-resize' : 'ns-resize' }" />
        <circle v-for="{ key, at } in spots" :key="key" :cx="at[0]" :cy="at[1]" :r="view.k * 7" :fill="key === 'sink' ? '#38bdf8' : '#f97316'" stroke="#fff" :stroke-width="view.k * 1.5" :data-hit="`kitchenSpot:${one.id}`" :data-spot="key" class="grip cursor-grab"><title>{{ t(`kitchen.${key}`) }}</title></circle>
      </template>
    </g>
    <g v-for="one in things" :key="`h${one.id}`" :transform="`translate(${one.at[0]} ${one.at[1]})`" :data-hit="`thing:${one.id}`" class="cursor-move">
      <title>{{ one.name }}</title>
      <circle v-if="one.round" :r="one.box[1]" :fill="one.fill" fill-opacity=".75" :stroke="picked('thing', one.id) ? '#fbbf24' : '#e2e8f0'" :stroke-width="view.k * 1.5" />
      <rect v-else v-bind="box(one.box)" :rx="one.box[3] > 100 ? 30 : 4" :fill="one.fill" fill-opacity=".8" :stroke="picked('thing', one.id) ? '#fbbf24' : '#e2e8f0'" :stroke-width="view.k * 1.5" />
      <text v-if="one.box[3] > 40 && one.box[3] < 400" :x="(one.box[0] + one.box[1]) / 2" :y="one.box[3] + 16 * view.k" text-anchor="middle" :font-size="11 * view.k" class="name" pointer-events="none">{{ one.name }}</text>
    </g>
    <g v-for="{ one, item } in placed" :key="`i${one.id}`" :transform="spot(one)" :data-hit="`item:${one.id}`" class="cursor-move">
      <g v-html="topView(item)" />
      <rect :x="frameOf(item)[0]" :y="frameOf(item)[1]" :width="frameOf(item)[2]" :height="frameOf(item)[3]" fill="transparent" :stroke="picked('item', one.id) ? '#fbbf24' : 'none'" :stroke-width="view.k * 2" />
    </g>
    <g v-if="ghost && library[ui.dragging]" :transform="spot(ghost)" opacity=".7" pointer-events="none"><g v-html="topView(library[ui.dragging]!)" /></g>

    <g :opacity="underlay ? 0.75 : 1">
      <rect v-for="wall in level?.walls" :key="wall.id" v-bind="box(rectOf(wall))" :data-hit="`wall:${wall.id}`" :fill="picked('wall', wall.id) ? '#fbbf24' : wall.outside ? '#dbe2ea' : '#aeb9c6'" class="wall" />
    </g>
    <g v-for="{ one, rect, leaf, gate, along } in drawn" :key="one.id" :data-hit="`opening:${one.id}`" class="cursor-move" :class="{ grip: ui.tool === 'opening' }">
      <rect v-bind="box(rect)" :fill="picked('opening', one.id) ? '#f59e0b' : ['window', 'sliding', 'glass'].includes(one.kind) ? '#38bdf8' : one.kind === 'gap' ? '#334155' : one.kind === 'garage' ? '#64748b' : one.kind === 'entry' && one.id !== mainEntry ? '#c08457' : '#b45309'" stroke="#0b1220" :stroke-width="view.k" />
      <text v-if="picked('opening', one.id)" :x="(rect[0] + rect[1]) / 2 + (along === 'x' ? 0 : (rect[1] - rect[0]) / 2 + view.k * 8)" :y="along === 'x' ? rect[2] - view.k * 8 : (rect[2] + rect[3]) / 2" :text-anchor="along === 'x' ? 'middle' : 'start'" :font-size="view.k * 13" class="name" pointer-events="none" data-width>{{ Math.round(one.width) }} cm</text>
      <path v-if="gate" :d="gate" fill="none" stroke="#fbbf24" stroke-opacity=".7" :stroke-width="view.k * 1.2" :stroke-dasharray="view.k * 5" pointer-events="none" data-gate />
      <path v-if="leaf" data-leaf :d="leaf" fill="none" stroke="#fbbf24" :stroke-width="view.k * 1.2" pointer-events="none" />
    </g>
    <g v-if="ui.tool === 'select' || ui.tool === 'opening'">
      <template v-for="{ one, rect, along } in drawn" :key="`e${one.id}`">
        <rect v-for="(side, i) in grips(rect, along)" :key="i" v-bind="box(side)" :data-hit="`edge:${one.id}`" :data-side="i" class="edge" :class="{ grip: ui.tool === 'opening' }" :style="{ cursor: along === 'x' ? 'ew-resize' : 'ns-resize' }" />
      </template>
    </g>
    <g v-for="{ one, seams, reach } in roofs" :key="`f${one.id}`" :data-hit="`roof:${one.id}`" class="grip cursor-pointer">
      <rect v-bind="box(reach)" :fill="one.color ?? '#2b2f35'" fill-opacity=".25" />
      <rect v-bind="box(one.over)" :fill="one.color ?? '#2b2f35'" fill-opacity=".72" :stroke="picked('roof', one.id) ? '#fbbf24' : '#e2e8f0'" :stroke-width="view.k * 2" />
      <line v-for="([a, b], i) in seams" :key="i" :x1="a[0]" :y1="a[1]" :x2="b[0]" :y2="b[1]" stroke="#fff" :stroke-width="view.k * 1.5" />
      <template v-if="picked('roof', one.id)"><rect v-for="(edge, i) in [...grips(one.over, 'x'), ...grips(one.over, 'z')]" :key="`g${i}`" v-bind="box(edge)" :data-hit="`roofEdge:${one.id}`" :data-side="i" class="edge grip" :style="{ cursor: i < 2 ? 'ew-resize' : 'ns-resize' }" /></template>
    </g>
    <g v-for="{ spec, cells } in laid" :key="`y${spec.id}`" :data-hit="`panels:${spec.id}`" class="grip cursor-move">
      <rect v-for="(cell, i) in cells" :key="i" v-bind="box(cell)" fill="#16233d" :stroke="picked('panels', spec.id) ? '#fbbf24' : '#93c5fd'" :stroke-width="view.k * (picked('panels', spec.id) ? 1.6 : 0.8)" />
    </g>
    <g v-if="ui.tool !== 'roof'"><g v-for="room in level?.rooms" :key="`t${room.id}`" pointer-events="none" text-anchor="middle" :font-size="Math.min(26, 12.5 * view.k)" class="name">
      <text :x="label(room.inside)[0]" :y="label(room.inside)[1]">{{ room.name }}</text>
      <text :x="label(room.inside)[0]" :y="label(room.inside)[1]! + Math.min(26, 14 * view.k)" opacity=".7">{{ (room.area ?? metres(room.inside)).toFixed(1) }} m²</text>
    </g></g>

    <g v-for="{ id, at, lamp } in lamps" :key="`l${id}`">
      <line :x1="lamp[0]" :y1="lamp[1]" :x2="at[0]" :y2="at[2]" stroke="#fbbf24" :stroke-width="view.k" :stroke-dasharray="view.k * 3" pointer-events="none" />
      <circle :data-hit="`lamp:${id}`" :cx="lamp[0]" :cy="lamp[1]" :r="view.k * 16" fill="#fbbf24" fill-opacity=".25" stroke="#fbbf24" :stroke-width="view.k" class="cursor-grab" />
    </g>
    <g v-for="one in buttons" :key="`b${one.id}`" :transform="`translate(${one.at[0]} ${one.at[2]})`" :data-hit="`button:${one.id}`" class="cursor-grab">
      <circle :r="view.k * 11" fill="#0b1220" :stroke="picked('button', one.id) ? '#fbbf24' : '#e2e8f0'" :fill-opacity="one.hidden ? 0.4 : 0.9" :stroke-dasharray="one.entity || one.does ? undefined : view.k * 4" :stroke-width="view.k * 2" />
      <foreignObject :x="view.k * -7" :y="view.k * -7" :width="view.k * 14" :height="view.k * 14" pointer-events="none"><UIcon :name="buttonIconOf(one, doc.house?.entities?.garage_door)" class="block" :style="{ width: `${view.k * 14}px`, height: `${view.k * 14}px`, color: picked('button', one.id) ? '#fbbf24' : '#e2e8f0' }" /></foreignObject>
    </g>

    <template v-if="ui.tool === 'select'">
      <template v-for="wall in level?.walls.filter(({ id }) => picked('wall', id))" :key="`e${wall.id}`">
        <circle v-for="end in (['from', 'to'] as const)" :key="end" :cx="wall[end][0]" :cy="wall[end][1]" :r="view.k * 7" fill="#fff" stroke="#d97706" :stroke-width="view.k * 2" :data-hit="`end:${wall.id}`" :data-end="end" class="cursor-grab" />
      </template>
    </template>

    <g pointer-events="none">
      <template v-if="lining || ui.tool === 'stairs'">
        <line v-if="guides.x !== undefined" :x1="guides.x" :x2="guides.x" :y1="view.z" :y2="view.z + size.h * view.k" stroke="#f472b6" :stroke-width="view.k * 0.8" :stroke-dasharray="view.k * 5" />
        <line v-if="guides.z !== undefined" :y1="guides.z" :y2="guides.z" :x1="view.x" :x2="view.x + size.w * view.k" stroke="#f472b6" :stroke-width="view.k * 0.8" :stroke-dasharray="view.k * 5" />
        <circle :cx="cursor[0]" :cy="cursor[1]" :r="view.k * 4" fill="#fbbf24" />
      </template>
      <polyline v-if="path.length > 1" :points="path.join(' ')" fill="none" stroke="#fbbf24" stroke-opacity=".8" :stroke-width="6" data-deck-path />
      <template v-if="draftWall">
        <rect v-bind="box(draftWall.rect)" fill="#fbbf24" opacity=".6" />
        <text :x="(draftWall.rect[0] + draftWall.rect[1]) / 2" :y="draftWall.rect[2] - view.k * 8" text-anchor="middle" :font-size="view.k * 15" class="name">{{ typed || draftWall.long }} cm</text>
      </template>
      <rect v-if="draftPost" v-bind="box(draftPost)" fill="#fbbf24" opacity=".6" data-draft-post />
      <rect v-if="draftOpening" v-bind="box(openingRect(draftOpening.spec, draftOpening.wall))" fill="#fbbf24" opacity=".85" />
      <rect v-for="(rect, i) in draftRoom" :key="`d${i}`" v-bind="box(rect)" fill="#fbbf24" opacity=".35" />
      <rect v-for="(cell, i) in draftPanels" :key="`w${i}`" v-bind="box(cell)" fill="#fbbf24" fill-opacity=".55" stroke="#fff" :stroke-width="view.k" data-draft-panel />
      <rect v-if="draftRoof" v-bind="box(draftRoof)" fill="#fbbf24" opacity=".35" data-draft-roof />
      <line v-for="(line, i) in draftSplit?.lines" :key="`s${i}`" :x1="line[0]" :y1="line[1]" :x2="line[2]" :y2="line[3]" data-draft-split stroke="#fbbf24" :stroke-width="view.k * 3" />
      <template v-if="draftStairs">
        <rect v-bind="box(draftStairs)" fill="#fbbf24" :opacity="ui.tool === 'roof' && ui.roof.panels ? 0.15 : 0.5" />
        <text v-if="ui.tool === 'kitchen'" :x="(draftStairs[0] + draftStairs[1]) / 2" :y="draftStairs[2] - view.k * 8" text-anchor="middle" :font-size="view.k * 14" class="name">{{ Math.round(draftStairs[1] - draftStairs[0]) }} × {{ Math.round(draftStairs[3] - draftStairs[2]) }} cm</text>
      </template>
      <template v-if="ui.scaling">
        <circle v-for="(one, i) in calibration" :key="`c${i}`" :cx="one[0]" :cy="one[1]" :r="view.k * 5" fill="#f43f5e" />
        <line v-if="calibration[0]" :x1="calibration[0][0]" :y1="calibration[0][1]" :x2="raw[0]" :y2="raw[1]" stroke="#f43f5e" :stroke-width="view.k * 2" />
      </template>
      <text :x="view.x + (size.w * view.k) / 2" :y="view.z + 26 * view.k" text-anchor="middle" :font-size="12 * view.k" fill="#94a3b8">↑ {{ t("canvas.garden") }}</text>
      <text :x="view.x + (size.w * view.k) / 2" :y="view.z + (size.h - 58) * view.k" text-anchor="middle" :font-size="12 * view.k" fill="#94a3b8">↓ {{ t("canvas.street") }}</text>
    </g>
  </svg>
</template>
