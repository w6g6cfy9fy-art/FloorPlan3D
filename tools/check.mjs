import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { load } from "./load.mjs"

const root = fileURLToPath(new URL("..", import.meta.url))
const { isNewer, upgrade } = await load("src/utils/house-scene/house/upgrade.ts")
const problems = []
let where = ""
const bad = (text) => problems.push(`${where}: ${text}`)
const read = (path) => {
  where = relative(root, path)
  try { return JSON.parse(readFileSync(path, "utf8")) } catch (error) { bad(error.message); return null }
}
const numbers = (value, count) => Array.isArray(value) && value.length === count && value.every(Number.isFinite)

const { itemProblems } = await load("src/utils/house-scene/house/item-check.ts")
const { BUTTON_DOMAINS, ITEM_DOMAINS } = await load("src/utils/house-scene/house/item.ts")
const { peopleProblems } = await load("src/utils/house-scene/house/people.ts")
const items = new Map()
for (const shelf of ["library", "my-house/library"]) {
  const dir = join(root, shelf)
  if (!existsSync(dir)) continue
  for (const { name: id } of readdirSync(dir, { withFileTypes: true }).filter((one) => one.isDirectory())) {
    const item = read(join(dir, id, "item.json"))
    if (!item) continue
    items.set(id, item)
    for (const { pl } of itemProblems(id, item)) bad(pl)
  }
}

const KINDS = ["window", "sliding", "glass", "door", "gap", "entry", "passage", "garage"]
const ROOM_KINDS = ["hall", "stairs", "living", "dining", "kitchen", "pantry", "bathroom", "bedroom", "kid", "office", "wardrobe", "utility", "garage", "void"]
const houses = process.argv.length > 2 ? process.argv.slice(2) : [...readdirSync(join(root, "examples")).filter((one) => one.endsWith(".json")).map((one) => `examples/${one}`), ...(existsSync(join(root, "my-house/house.json")) ? ["my-house/house.json"] : [])]
for (const path of houses) {
  const found = read(join(root, path))
  if (!found) continue
  const house = upgrade(found)
  if (!house) { bad(isNewer(found) ? "dom zapisała nowsza wersja" : "to nie jest plik domu"); continue }
  const rooms = new Map()
  const ids = new Set()
  const once = (id) => { if (ids.has(id)) bad(`nazwa „${id}” powtarza się`); ids.add(id) }
  if (!house.levels?.some((one) => one.id === "ground")) bad("brakuje parteru (ground)")
  for (const { id: level, walls, openings, rooms: all } of house.levels ?? []) {
    const byId = new Map(walls.map((one) => [one.id, one]))
    for (const { id, from, to, thick } of walls) {
      if (from[0] !== to[0] && from[1] !== to[1]) bad(`ściana ${id} jest skośna, a na razie działają tylko proste`)
      if (!(thick >= 5 && thick <= 80)) bad(`ściana ${id}: grubość od 5 do 80 cm`)
    }
    const taken = new Map()
    for (const { id, wall, kind, at, width } of openings) {
      once(id)
      if (!KINDS.includes(kind)) bad(`otwór ${id}: nieznany rodzaj „${kind}”`)
      const one = byId.get(wall)
      if (!one) { bad(`otwór ${id}: nie ma ściany ${wall}`); continue }
      const long = Math.abs(one.from[0] - one.to[0]) + Math.abs(one.from[1] - one.to[1])
      if (at < 0 || at + width > long) bad(`otwór ${id} wystaje poza ścianę ${wall}, która ma ${long} cm`)
      for (const [other, a, b] of taken.get(wall) ?? []) if (at < b && at + width > a) bad(`otwory ${id} i ${other} zachodzą na siebie`)
      taken.set(wall, [...(taken.get(wall) ?? []), [id, at, at + width]])
    }
    for (const room of all) {
      once(room.id)
      rooms.set(room.id, { ...room, level })
      if (!ROOM_KINDS.includes(room.kind)) bad(`pokój ${room.id}: nieznany rodzaj „${room.kind}”`)
      for (const [x0, x1, z0, z1] of room.inside) if (!(x1 > x0 && z1 > z0)) bad(`pokój ${room.id}: prostokąt to [x od, x do, z od, z do]`)
    }
  }
  if (house.heights.upper && !house.levels.some((one) => one.id === "upper")) bad("jest wysokość piętra, ale nie ma piętra")
  for (const text of peopleProblems(house.people)) bad(text)
  const buttons = new Set()
  for (const { id, level, at, entity } of house.buttons ?? []) {
    if (!id || buttons.has(id)) bad(`przycisk: brakuje id albo „${id}” powtarza się`)
    buttons.add(id)
    if (!["ground", "upper"].includes(level) || !numbers(at, 3)) bad(`przycisk ${id}: level to ground albo upper, a at to trzy liczby`)
    if (entity && !BUTTON_DOMAINS.includes(String(entity).split(".")[0])) bad(`przycisk ${id}: encji „${entity}” nie da się podpiąć`)
  }
  for (const { id, menu = [] } of rooms.values()) for (const one of menu) if (!one.startsWith("item.") && !ITEM_DOMAINS.includes(one.split(".")[0])) bad(`pokój ${id}: „${one}” nie pasuje do menu`)
  const placed = new Set()
  for (const { id: own, item: id, room: roomId, at, turn = 0, entities = [] } of house.items ?? []) {
    for (const one of entities) if (!ITEM_DOMAINS.includes(String(one).split(".")[0])) bad(`przedmiot ${own}: encji „${one}” nie da się podpiąć`)
    if (!own || placed.has(own)) bad(`przedmiot ${id}: brakuje id albo „${own}” powtarza się`)
    placed.add(own)
    const [item, room] = [items.get(id) ?? house.library?.[id], rooms.get(roomId)]
    if (!item) bad(`nie ma przedmiotu „${id}” w bibliotece`)
    if (!room && roomId) bad(`przedmiot ${id}: nie ma pokoju „${roomId}”`)
    if (!item || !room) continue
    const [w, d] = item.size
    const [z0, z1] = item.mount === "wall" ? [0, d] : [-d / 2, d / 2]
    const corners = [[-w / 2, z0], [w / 2, z1]].map(([x, z]) => ({ 0: [x, z], 90: [z, -x], 180: [-x, -z], 270: [-z, x] })[turn].map((one, k) => one + at[k]))
    const box = [0, 1].flatMap((k) => [Math.min(corners[0][k], corners[1][k]), Math.max(corners[0][k], corners[1][k])])
    const spare = 40
    const around = [0, 1, 2, 3].map((k) => Math[k % 2 ? "max" : "min"](...room.inside.map((one) => one[k])))
    if (box[0] < around[0] - spare || box[1] > around[1] + spare || box[2] < around[2] - spare || box[3] > around[3] + spare) bad(`przedmiot ${id} nie mieści się w pokoju ${roomId}: zajmuje x ${box[0]}–${box[1]}, z ${box[2]}–${box[3]}`)
  }
  for (const [name, id] of [["stairs.room", house.stairs?.room], ["tree.room", house.tree?.room], ["heatPumpRoom", house.equipment?.heatPumpRoom]]) if (id && !rooms.has(id)) bad(`${name}: nie ma pokoju „${id}”`)
}
const keysOf = (tree, before = "") => Object.entries(tree).flatMap(([key, value]) => (typeof value === "object" ? keysOf(value, `${before}${key}.`) : [`${before}${key}`]))
const english = keysOf(read(join(root, "locales/en.json")) ?? {})
for (const file of readdirSync(join(root, "locales")).filter((one) => one.endsWith(".json"))) {
  const mine = keysOf(read(join(root, "locales", file)) ?? {})
  for (const key of english) if (!mine.includes(key)) bad(`brakuje tekstu „${key}”`)
  for (const key of mine) if (!english.includes(key)) bad(`tekstu „${key}” nie ma w en.json`)
}
if (problems.length) {
  console.error(problems.join("\n"))
  process.exit(1)
}
console.log(`W porządku: ${houses.length} dom(y), przedmioty: ${items.size}.`)
