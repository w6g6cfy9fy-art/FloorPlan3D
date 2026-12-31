<script setup lang="ts">
import { computed } from "vue"
import type { FloorKind, KitchenSpec, OpeningSpec, PartSpec, RoofArea, RoofSide, RoomKind } from "../src/utils/house-scene/house/format"
import { OWN } from "./claude"
import { ITEM_DOMAINS } from "../src/utils/house-scene/house/item"
import { ITEM_ICONS, buttonIconOf } from "../src/utils/item-icons"
import CloseButton from "./CloseButton.vue"
import EntityFields from "./EntityFields.vue"
import EntityPicker from "./EntityPicker.vue"
import { DEVICE_KINDS, DOES, GARAGE, KIND_DOMAINS, SETUP, THINGS, doorField, kindOf, outdoorOnly, renameRoom, roomFields, setKind as setDevice, setValue, type DeviceKind } from "./entities"
import NumberField from "./NumberField.vue"
import { copiesOf, lengthwise, lookOf, narrowOf, spanOf } from "../src/utils/house-scene/house/parts"
import { COUNTER, frontOf, LOOKS, roomHigh, TOPS, wideOf } from "../src/utils/house-scene/house/kitchen"
import { laidOf } from "../src/utils/house-scene/house/panels"
import RoofColors from "./RoofColors.vue"
import { OUTSIDE, panesOf, swingOf } from "../src/utils/house-scene/house/leaf"
import { OVERHANG, PITCH_OF, ridgeOf } from "../src/utils/house-scene/house/roofs"
import { numberAt } from "./complete"
import { language, t } from "./i18n"
import { axisOf, besides, cornered, cornerOf, freeId, GLAZED, longOf, mainEntryOf, metres, moveEnd, partnerOf, roomAt, setThick, slug, wrap } from "./model"
import { COLORS, commit, commitRoads, doc, fence, fresh, level, library, pick, ui } from "./store"

const emit = defineEmits<{ remove: []; rotate: [] }>()
const ROOMS: RoomKind[] = ["hall", "stairs", "living", "dining", "kitchen", "pantry", "bathroom", "bedroom", "kid", "office", "wardrobe", "utility", "garage", "void"]
const FLOORS: FloorKind[] = ["oak", "chevron", "tile", "slab", "concrete"]
const KINDS: OpeningSpec["kind"][] = ["window", "sliding", "glass", "door", "gap", "entry", "passage", "garage"]
const wall = computed(() => (pick.value?.type === "wall" ? pick.value.one : null))
const opening = computed(() => (pick.value?.type === "opening" ? pick.value.one : null))
const room = computed(() => (pick.value?.type === "room" ? pick.value.one : null))
const stairs = computed(() => (pick.value?.type === "stairs" ? pick.value.one : null))
const item = computed(() => (pick.value?.type === "item" ? pick.value.one : null))
const button = computed(() => (pick.value?.type === "button" ? pick.value.one : null))
function resizeRoad(value: number) {
  const before = fence()
  road.value!.rect[1] = road.value!.rect[0] + value
  commitRoads(before)
}
const road = computed(() => (pick.value?.type === "road" ? pick.value.one : null))
const roof = computed(() => (pick.value?.type === "roof" ? pick.value.one : null))
const panels = computed(() => (pick.value?.type === "panels" ? pick.value.one : null))
const flatPanels = computed(() => !doc.house!.roofs?.find(({ id }) => id === panels.value?.roof)?.slopes)
const fitting = computed(() => (panels.value ? laidOf({ roofs: doc.house!.roofs, panels: [panels.value] }, doc.house!.levels.find(({ id }) => id === "upper")?.rooms.flatMap(({ inside }) => inside))[0]?.spots.length ?? 0 : 0))
const kitchen = computed(() => (pick.value?.type === "kitchen" ? pick.value.one : null))
const kitchenWide = computed(() => (kitchen.value ? wideOf(doc.house!, kitchen.value) : 0))
const sideways = computed(() => !!kitchen.value && frontOf(doc.house!, kitchen.value)[0] === "x")
function setSpot(key: "sink" | "hob", on: boolean) {
  const one = kitchen.value!
  if (key === "hob" && !on) delete one.oven
  const other = one[key === "sink" ? "hob" : "sink"]
  const wide = kitchenWide.value
  put(one, key, on ? Math.round(other === undefined ? wide / 2 : other < wide / 2 ? Math.max(other + 70, wide * 0.7) : Math.min(other - 70, wide * 0.3)) : undefined)
}
function setKitchenSize(along: boolean, value: number) {
  const one = kitchen.value!
  const [x0, x1, z0, z1] = one.over
  one.over = along !== sideways.value ? [x0, x0 + value, z0, z1] : [x0, x1, z0, z0 + value]
  if (!along && ["x-", "z-"].includes(frontOf(doc.house!, one))) one.over = sideways.value ? [x1 - value, x1, z0, z1] : [x0, x1, z1 - value, z1]
  commit()
}
function setKitchenLook<K extends "look" | "top">(key: K, value: string) {
  ui.kitchen[key] = value as (typeof ui.kitchen)[K]
  put(kitchen.value! as KitchenSpec, key, value as KitchenSpec[K])
}
const part = computed(() => (pick.value?.type === "part" ? pick.value.one : null))
const span = computed(() => (part.value ? spanOf(doc.house!, part.value) : { low: 0, high: 0 }))
function setNarrow(width: number) {
  const one = part.value!
  const [x0, x1, z0, z1] = one.over
  const [cx, cz, half] = [(x0 + x1) / 2, (z0 + z1) / 2, width / 2]
  const wide = one.kind === "post"
  one.over = [wide || lengthwise(one) === "z" ? cx - half : x0, wide || lengthwise(one) === "z" ? cx + half : x1, wide || lengthwise(one) === "x" ? cz - half : z0, wide || lengthwise(one) === "x" ? cz + half : z1]
  commit()
}
function setPartLook(look: string) {
  delete part.value!.color
  put(part.value!, "look", look as PartSpec["look"])
}
const SIDES: RoofSide[] = ["z+", "z-", "x-", "x+"]
const wallHigh = computed(() => { const { ceiling, upper = ceiling + 34, upperCeiling = upper + 265 } = doc.house!.heights; return roof.value?.level === "upper" ? upperCeiling - upper : ceiling })
function setSlopes(slopes: RoofArea["slopes"]) {
  const one = roof.value!
  one.slopes = ui.roof.slopes = slopes
  delete one.pitch
  commit()
}
function setRidge(ridge: "x" | "z") {
  put(roof.value!, "ridge", ridge)
}
function setLow(side: RoofSide) {
  put(roof.value!, "low", side)
}
const thing = computed(() => (pick.value?.type === "thing" ? pick.value.one.id : null))
const itemName = (one: { item: string; name?: string }) => one.name || (library.value[one.item]?.name[language.value] ?? one.item)
const inRoom = computed(() => (doc.house?.items ?? []).filter((one) => one.room === room.value?.id && one.entities?.length).map((one) => ({ id: `item.${one.id}`, name: itemName(one) })))
const host = computed(() => level.value?.walls.find(({ id }) => id === opening.value?.wall))
const backDoor = computed(() => opening.value?.kind === "entry" && mainEntryOf(doc.house!)?.id !== opening.value.id)
function makeMain() {
  const now = level.value!
  now.openings = [opening.value!, ...now.openings.filter((one) => one !== opening.value)]
  commit()
}
const hostAxis = computed(() => (host.value ? axisOf(host.value) : "x"))
const slides = computed(() => opening.value?.kind === "door" && !!(opening.value.pocket || opening.value.rail))
const swing = computed(() => (opening.value && level.value && (["door", "entry", "passage"].includes(opening.value.kind) || opening.value.swing && opening.value.kind === "sliding") ? swingOf(opening.value, hostAxis.value, besides(level.value, opening.value), !backDoor.value) : null))
const ways = computed(() => besides(level.value!, opening.value!).map((room, i) => ({ side: i ? 1 : -1, id: room?.id ?? OUTSIDE, name: room?.name ?? t("field.outside") })))
const setInto = (side: number) => put(opening.value!, "into", ways.value.find((one) => one.side === side)!.id)
function setOpens(way: string) {
  const one = opening.value!
  delete one.pocket
  delete one.rail
  if (way === "pocket" || way === "rail") one[way] = true
  commit()
}
const sensor = computed(() => !!opening.value && ["door", "entry", "passage", "sliding"].includes(opening.value.kind))
const HIGH = { window: 235, sliding: 235, glass: 235, door: 207, gap: 207, entry: 225, passage: 207, garage: 205 }

function put<T extends object, K extends keyof T>(one: T, key: K, value: T[K] | undefined) {
  if (value === undefined || value === "") delete one[key]
  else one[key] = value
  commit()
}
function split(count: number | undefined) {
  delete opening.value!.posts
  put(opening.value!, "panes", count)
}
const text = (event: Event) => (event.target as HTMLInputElement).value
function setLong(value: number) {
  const one = wall.value!
  const k = axisOf(one) === "x" ? 0 : 1
  moveEnd(level.value!, one, "to", one.from[k] + value * (Math.sign(one.to[k] - one.from[k]) || 1))
  commit()
}
function setWidth(value: number) {
  const one = opening.value!
  const [first, last] = (["from", "to"] as const).map((end) => !!partnerOf(level.value!, one, end))
  if (first && last) return
  const stop = one.at + one.width
  one.width = Math.min(value, last ? stop : longOf(host.value!) - (first ? one.at : 0))
  one.at = last ? stop - one.width : Math.min(one.at, longOf(host.value!) - one.width)
  commit()
}
function setHeight(key: "low" | "high", value: number) {
  for (const one of cornered(level.value!, opening.value!)) one[key] = value
  commit()
}
const turning = computed(() => {
  const [one, wall] = [opening.value, host.value]
  if (!one || !wall || !level.value || !GLAZED.includes(one.kind) || one.gable) return null
  const far = { from: one.at, to: longOf(wall) - one.at - one.width }
  const others = level.value.openings.filter((other) => other !== one && other.wall === one.wall)
  const ends = (["from", "to"] as const).filter((end) => far[end] < 300 && !others.some((other) => (end === "from" ? other.at < one.at : other.at > one.at)) && cornerOf(level.value!, wall, end) && !partnerOf(level.value!, one, end))
  return ends.sort((a, b) => far[a] - far[b])[0] ?? null
})
function turnCorner() {
  if (wrap(level.value!, opening.value!, turning.value!, 100, () => freeId(doc.house!, "okno"))) commit()
  else ui.notice = t("opening.noCorner")
}
function rename(value: string) {
  const one = room.value!
  one.name = value.trim() || t(`room.${one.kind}`)
  if (fresh.has(one.id) && slug(one.name) !== one.id) {
    const [old, id] = [one.id, freeId(doc.house!, slug(one.name))]
    one.id = id
    fresh.add(id)
    renameRoom(old, id)
    for (const other of doc.house!.items ?? []) if (other.room === old) other.room = id
    for (const other of level.value!.openings) for (const key of ["into", "room"] as const) if (other[key] === old) other[key] = id
    ui.selected = { type: "room", id }
  }
  commit()
}
function setKind(kind: RoomKind) {
  const one = room.value!
  const plain = one.name === t(`room.${one.kind}`)
  one.kind = kind
  if (kind === "garage") one.floor = "concrete"
  if (plain) rename(t(`room.${kind}`))
  else commit()
}
const house = computed(() => doc.house!)
const showsHouse = computed(() => !pick.value && ui.tool === "house")
const showsSetup = computed(() => !pick.value && ui.tool === "setup")
function close() {
  if (pick.value) ui.selected = null
  else ui.tool = "select"
}
const LAMPS = ["light", "switch", "input_boolean"]
const home = computed(() => (button.value && level.value ? roomAt(level.value, button.value.at[0], button.value.at[2]) : undefined))
function setEntity(id: string | undefined) {
  const one = button.value!
  if (id?.startsWith("light.") && home.value && !one.lamp && !doc.house!.buttons!.some((other) => other.entity === id && other.lamp)) one.lamp = [one.at[0], one.at[2]]
  if (id && kindOf(one) === "garage") setValue("garage_door", id)
  put(one, "entity", id)
}
const device = computed(() => (button.value && !button.value.lamp ? kindOf(button.value) : null))
const kinds = computed(() => DEVICE_KINDS.filter((one) => one === device.value || !home.value || !outdoorOnly(one)))
function changeDevice(kind: DeviceKind) {
  setDevice(button.value!, kind)
  commit()
}
</script>

<template>
  <div v-if="pick || showsHouse || showsSetup" class="relative flex" data-inspector>
    <div class="panel w-64 space-y-3 overflow-y-auto p-4">
      <template v-if="wall">
        <h2>{{ t("tool.wall") }}</h2>
        <NumberField :label="t('field.length')" :model-value="longOf(wall)" :min="20" :max="4000" @update:model-value="setLong" />
        <NumberField :label="t('field.thick')" :model-value="wall.thick" :min="5" :max="80" @update:model-value="(value) => { setThick(level!, wall!, value); commit() }" />
        <label>{{ t("field.skin") }}
          <select :value="wall.outside ?? ''" @change="put(wall!, 'outside', (text($event) || undefined) as 'wood')">
            <option value="">{{ t("skin.none") }}</option><option v-for="one in ['plaster', 'wood', 'graphite']" :key="one" :value="one">{{ t(`skin.${one}`) }}</option>
          </select>
        </label>
        <label class="flex! flex-row! items-center gap-2"><input type="checkbox" class="w-auto!" :checked="!!wall.niche" @change="put(wall!, 'niche', ($event.target as HTMLInputElement).checked ? { depth: 15 } : undefined)">{{ t("field.niche") }}</label>
        <template v-if="wall.niche">
          <NumberField :label="t('field.depth')" :model-value="wall.niche.depth" :min="5" :max="40" @update:model-value="(value) => put(wall!, 'niche', { ...wall!.niche!, depth: value })" />
          <label>{{ t("field.boards") }}<input type="color" :value="wall.niche.color ?? '#35363a'" @change="put(wall!, 'niche', { ...wall!.niche!, color: ($event.target as HTMLInputElement).value })"></label>
        </template>
        <label class="flex! flex-row! items-center gap-2"><input type="checkbox" class="w-auto!" :checked="!!wall.frame" @change="put(wall!, 'frame', ($event.target as HTMLInputElement).checked ? { width: 30, depth: 12 } : undefined)">{{ t("field.frame") }}</label>
        <template v-if="wall.frame">
          <NumberField :label="t('field.frameWidth')" :model-value="wall.frame.width" :min="10" :max="100" @update:model-value="(value) => put(wall!, 'frame', { ...wall!.frame!, width: value })" />
          <NumberField :label="t('field.depth')" :model-value="wall.frame.depth" :min="5" :max="40" @update:model-value="(value) => put(wall!, 'frame', { ...wall!.frame!, depth: value })" />
        </template>
      </template>
      <template v-else-if="opening">
        <h2>{{ t(backDoor ? 'opening.back' : `opening.${opening.kind}`) }}</h2>
        <template v-if="backDoor"><p class="small">{{ t("opening.backHint") }}</p><UButton block color="neutral" variant="soft" icon="i-lucide-star" :label="t('opening.makeMain')" data-main @click="makeMain" /></template>
        <label>{{ t("field.kind") }}<select :value="opening.kind" @change="put(opening!, 'kind', text($event) as 'door')"><option v-for="one in KINDS" :key="one" :value="one">{{ t(`opening.${one}`) }}</option></select></label>
        <label v-if="sensor">{{ t("field.name") }}<input :value="opening.name ?? ''" @change="put(opening!, 'name', text($event) || undefined)"></label>
        <NumberField :label="t('field.width')" :model-value="opening.width" :min="20" :max="1200" @update:model-value="setWidth" />
        <template v-if="['window', 'sliding', 'glass'].includes(opening.kind)">
          <NumberField :label="t('field.low')" :model-value="opening.low ?? 0" :min="0" :max="250" @update:model-value="(value) => setHeight('low', value)" />
          <NumberField :label="t('field.panes')" :model-value="opening.posts ? opening.posts.length + 1 : opening.panes ?? 1" :min="1" :max="8" @update:model-value="split" />
        </template>
        <NumberField :label="t('field.high')" :model-value="opening.high ?? HIGH[opening.kind]" :min="60" :max="400" @update:model-value="(value) => setHeight('high', value)" />
        <label v-if="opening.kind === 'sliding'">{{ t("field.opens") }}<select :value="opening.swing ? 'swing' : 'slide'" data-terrace @change="put(opening!, 'swing', text($event) === 'swing' || undefined)"><option v-for="one in ['slide', 'balcony']" :key="one" :value="one === 'slide' ? one : 'swing'">{{ t(`opens.${one}`) }}</option></select></label>
        <template v-if="swing">
          <label v-if="opening.kind === 'sliding' && panesOf(opening).length > 2">{{ t("field.wings") }}<select :value="opening.wings ?? 2" data-wings @change="put(opening!, 'wings', Number(text($event)) === 1 ? 1 : undefined)"><option v-for="one in [2, 1]" :key="one" :value="one">{{ t(`opens.wings${one}`) }}</option></select></label>
          <label v-if="opening.kind === 'door'">{{ t("field.opens") }}<select :value="opening.rail ? 'rail' : opening.pocket ? 'pocket' : 'swing'" data-opens @change="setOpens(text($event))"><option v-for="one in ['swing', 'rail', 'pocket']" :key="one" :value="one">{{ t(`opens.${one}`) }}</option></select></label>
          <label v-if="opening.kind !== 'sliding' || opening.wings === 1 || panesOf(opening).length < 3">{{ t(slides ? "field.slides" : "field.hinge") }}<select :value="swing.hinge" data-hinge @change="put(opening!, 'hinge', text($event) as 'start')"><option v-for="one in (['start', 'end'] as const)" :key="one" :value="one">{{ t(`${slides ? "to" : "side"}.${hostAxis}${one === "end" ? "+" : "-"}`) }}</option></select></label>
          <label v-if="!opening.pocket">{{ t(opening.rail ? "field.railSide" : "field.into") }}<select :value="swing.side" data-into @change="setInto(Number(text($event)))"><option v-for="one in ways" :key="one.side" :value="one.side">{{ one.name }}</option></select></label>
        </template>
        <template v-if="opening.kind === 'door'">
          <label>{{ t("field.color") }}<select :value="opening.look ?? 'cream'" @change="put(opening!, 'look', text($event) as 'cream')"><option v-for="one in ['cream', 'graphite', 'veneer']" :key="one" :value="one">{{ t(`look.${one}`) }}</option></select></label>
        </template>
        <UButton v-if="turning" block color="neutral" variant="soft" icon="i-lucide-corner-down-right" :label="t('opening.corner')" data-corner @click="turnCorner" />
        <EntityFields v-if="opening.kind === 'garage'" :key="`g${opening.id}`" :fields="GARAGE" />
        <EntityFields v-else-if="sensor" :key="`d${opening.id}`" :fields="doorField(opening.id)" />
      </template>
      <template v-else-if="room">
        <h2>{{ room.name }}</h2>
        <label>{{ t("field.kind") }}<select :value="room.kind" @change="setKind(text($event) as RoomKind)"><option v-for="one in ROOMS" :key="one" :value="one">{{ t(`room.${one}`) }}</option></select></label>
        <label>{{ t("field.name") }}<input :value="room.name" @change="rename(text($event))"></label>
        <label>{{ t("field.floor") }}<select :value="room.floor" @change="put(room!, 'floor', text($event) as FloorKind)"><option v-for="one in FLOORS" :key="one" :value="one">{{ t(`floor.${one}`) }}</option></select></label>
        <EntityFields :key="`r${room.id}`" :fields="roomFields(room.id)" />
        <EntityPicker :key="room.id" :label="t('menu.title')" :domains="ITEM_DOMAINS" :extra="inRoom" order :model-value="room.menu ?? []" @update:model-value="(ids) => put(room!, 'menu', ids.length ? ids : undefined)" />
        <p class="small">{{ t(room.menu?.length ? "menu.own" : "menu.auto") }}</p>
        <p class="small">{{ t("field.area") }}: {{ room.area ?? metres(room.inside) }} m²</p>
      </template>
      <template v-else-if="stairs">
        <h2>{{ t("tool.stairs") }}</h2>
        <template v-if="stairs.flights.length === 1">
          <label class="flex! flex-row! items-center gap-2"><input type="checkbox" class="w-auto!" :checked="!!stairs.flights[0]!.spiral" @change="put(stairs!.flights[0]!, 'spiral', ($event.target as HTMLInputElement).checked || undefined)">{{ t("field.spiral") }}</label>
          <label v-if="stairs.flights[0]!.spiral" class="flex! flex-row! items-center gap-2"><input type="checkbox" class="w-auto!" :checked="!!stairs.flights[0]!.ccw" @change="put(stairs!.flights[0]!, 'ccw', ($event.target as HTMLInputElement).checked || undefined)">{{ t("field.ccw") }}</label>
          <label>{{ t("field.way") }}<select :value="stairs.flights[0]!.up" @change="put(stairs!.flights[0]!, 'up', text($event) as 'x+')"><option v-for="one in ['z+', 'z-', 'x+', 'x-']" :key="one" :value="one">{{ t(`way.${one}`) }}</option></select></label>
          <NumberField :label="t('field.steps')" :model-value="stairs.flights[0]!.steps" :min="8" :max="24" @update:model-value="(value) => put(stairs!.flights[0]!, 'steps', value)" />
        </template>
      </template>
      <template v-else-if="item">
        <h2>{{ item.name || (library[item.item]?.name[language] ?? item.item) }}</h2>
        <p class="small">{{ library[item.item]?.size.join(" × ") }} cm</p>
        <label>{{ t("field.name") }}<input :value="item.name ?? ''" :placeholder="library[item.item]?.name[language]" @change="put(item!, 'name', text($event).trim() || undefined)"></label>
        <EntityPicker :key="item.id" :label="t('item.entities')" :domains="ITEM_DOMAINS" order :model-value="item.entities ?? []" @update:model-value="(ids) => put(item!, 'entities', ids.length ? ids : undefined)" />
        <p class="small">{{ t(item.entities?.length ? "item.ready" : "item.hint") }}</p>
        <UButton block color="neutral" variant="soft" icon="i-lucide-rotate-cw" :label="`${t('action.rotate')} (R)`" @click="emit('rotate')" />
        <UButton v-if="item.item.startsWith(OWN)" block color="neutral" variant="soft" icon="i-lucide-send" :label="t('claude.share')" data-share @click="ui.claude = { kind: 'own', id: item.item }" />
      </template>
      <template v-else-if="road">
        <h2>{{ t(road.id === "driveway" ? "road.driveway" : "road.path") }}</h2>
        <NumberField :label="t('field.width')" :model-value="road.rect[1] - road.rect[0]" :min="60" :max="1200" @update:model-value="resizeRoad" />
        <p class="small">{{ t(road.id === "driveway" ? "road.driveHint" : "road.pathHint") }}</p>
      </template>
      <template v-else-if="thing">
        <h2>{{ t(`thing.${thing}`) }}</h2>
        <EntityFields :key="thing" :fields="THINGS[thing] ?? []" />
        <p class="small">{{ t(thing === "inverter" || thing === "battery" ? "thing.hintInside" : "thing.hint") }}</p>
      </template>
      <template v-else-if="button">
        <h2 class="flex items-center gap-2"><UIcon :name="buttonIconOf(button, doc.house?.entities?.garage_door)" class="size-5 text-amber-400" />{{ button.name || t(button.lamp ? "button.lamp" : `button.${device}`) }}</h2>
        <label v-if="device">{{ t("field.kind") }}<select :value="device" @change="changeDevice(text($event) as DeviceKind)"><option v-for="one in kinds" :key="one" :value="one">{{ t(`button.${one}`) }}</option></select></label>
        <EntityFields v-if="button.does" :key="`${button.id} ${button.does}`" :fields="DOES[button.does]" />
        <EntityPicker v-else :key="`${button.id} ${device}`" :label="t(button.lamp ? 'button.light' : `ask.${device}`)" :domains="button.lamp ? LAMPS : KIND_DOMAINS[device!]!" one :model-value="button.entity ? [button.entity] : []" @update:model-value="([id]) => setEntity(id)" />
        <label v-if="typeof button.lamp === 'string'">{{ t("button.zone") }}<select :value="button.lamp" @change="put(button!, 'lamp', text($event) as 'taras')"><option v-for="one in (['przed_domem', 'lampki_ogrodowe', 'taras'] as const)" :key="one" :value="one">{{ t(`zone.${one}`) }}</option></select></label>
        <label>{{ t("field.name") }}<input :value="button.name ?? ''" @change="put(button!, 'name', text($event).trim() || undefined)"></label>
        <NumberField :label="t('button.height')" :model-value="button.at[1]" :min="0" :max="800" @update:model-value="(value) => put(button!, 'at', [button!.at[0], value, button!.at[2]])" />
        <div role="group" :aria-label="t('button.icon')" class="space-y-1">
          <p class="small">{{ t("button.icon") }}</p>
          <div class="flex flex-wrap gap-1"><UButton v-for="(picture, one) in ITEM_ICONS" :key="one" :icon="picture" size="xs" :color="button.icon === one ? 'primary' : 'neutral'" :variant="button.icon === one ? 'solid' : 'soft'" :aria-label="one" :aria-pressed="button.icon === one" @click="put(button!, 'icon', button!.icon === one ? undefined : one)" /></div>
        </div>
        <label v-if="button.lamp" class="flex! flex-row! items-center gap-2"><input type="checkbox" class="w-auto!" :checked="!button.hidden" @change="put(button!, 'hidden', ($event.target as HTMLInputElement).checked ? undefined : true)">{{ t("button.shown") }}</label>
        <p class="small">{{ t("button.hint") }}</p>
      </template>
      <template v-else-if="part">
        <h2>{{ t(`build.${part.kind}`) }}</h2>
        <template v-if="part.kind === 'deck'">
          <label>{{ t("build.floor") }}<select :value="part.floor ?? 'paving'" data-part-floor @change="put(part!, 'floor', text($event) as 'deck')"><option value="paving">{{ t("build.paving") }}</option><option value="deck">{{ t("build.deck2") }}</option></select></label>
          <label v-if="part.level === 'upper'">{{ t("build.rail") }}<select :value="part.rail ?? 'glass'" data-part-rail @change="put(part!, 'rail', text($event) as 'bars')"><option v-for="one in ['glass', 'bars', 'none']" :key="one" :value="one">{{ t(`build.${one}`) }}</option></select></label>
        </template>
        <template v-else>
          <NumberField :label="t(part.kind === 'post' ? 'build.size' : 'build.width')" :model-value="part.kind === 'post' || !part.along ? narrowOf(part) : part.along === 'x' ? part.over[3] - part.over[2] : part.over[1] - part.over[0]" :min="3" :max="200" data-part-width @update:model-value="setNarrow" />
          <NumberField v-if="part.kind !== 'girder'" :label="t('build.count')" :model-value="copiesOf(part).length" :min="1" :max="60" data-part-count @update:model-value="(value) => put(part!, 'count', value > 1 ? Math.round(value) : undefined)" />
          <NumberField v-if="(part.count ?? 1) > 1" :label="t('build.step')" :model-value="part.step ?? 60" :min="5" :max="1000" data-part-step @update:model-value="(value) => put(part!, 'step', value)" />
          <label v-if="part.kind === 'post' && (part.count ?? 1) > 1">{{ t("build.row") }}<select :value="lengthwise(part)" data-part-row @change="put(part!, 'along', text($event) as 'x')"><option value="x">{{ t("build.rowX") }}</option><option value="z">{{ t("build.rowZ") }}</option></select></label>
        </template>
        <template v-if="part.kind !== 'deck' || part.level === 'upper'">
          <NumberField :label="t('build.low')" :model-value="span.low" :min="-100" :max="span.high - 5" data-part-low @update:model-value="(value) => put(part!, 'low', value)" />
          <NumberField :label="t('build.high')" :model-value="span.high" :min="span.low + 5" :max="1200" data-part-high @update:model-value="(value) => put(part!, 'high', value)" />
          <p class="small">{{ t("build.from") }}</p>
          <label v-if="part.kind !== 'deck'">{{ t("field.skin") }}<select :value="lookOf(part)" data-part-look @change="setPartLook(text($event))"><option v-for="one in ['plaster', 'wood', 'graphite']" :key="one" :value="one">{{ t(`skin.${one}`) }}</option></select></label>
          <RoofColors :model-value="part.color ?? ''" @update:model-value="(value) => put(part!, 'color', value)" />
          <UButton v-if="part.color" block size="sm" color="neutral" variant="soft" :label="t('build.noColor')" @click="put(part!, 'color', undefined)" />
        </template>
        <p v-if="part.kind !== 'post'" class="small">{{ t("build.edges") }}</p>
      </template>
      <template v-else-if="panels">
        <h2>{{ t("panels.title") }}</h2>
        <NumberField :label="t('panels.columns')" :model-value="panels.columns" :min="1" :max="60" data-panel-columns @update:model-value="(value) => put(panels!, 'columns', Math.round(value))" />
        <NumberField :label="t('panels.rows')" :model-value="panels.rows" :min="1" :max="20" data-panel-rows @update:model-value="(value) => put(panels!, 'rows', Math.round(value))" />
        <label>{{ t("panels.way") }}<select :value="!!panels.turned === flatPanels ? 'tall' : 'wide'" data-panel-way @change="put(panels!, 'turned', (text($event) === 'tall') === flatPanels || undefined)"><option value="tall">{{ t("panels.tall") }}</option><option value="wide">{{ t("panels.wide") }}</option></select></label>
        <label v-if="flatPanels">{{ t("panels.face") }}<select :value="panels.face ?? 'z+'" data-panel-face @change="put(panels!, 'face', text($event) as RoofSide)"><option v-for="one in SIDES" :key="one" :value="one">{{ t(`to.${one}`) }}</option></select></label>
        <p class="small" data-panel-count>{{ t("panels.count") }}: {{ fitting }}{{ fitting < panels.columns * panels.rows ? `. ${t("panels.cut")}` : "" }}</p>
        <EntityFields key="panels" :fields="THINGS.panels!" />
        <p class="small">{{ t("panels.move") }}</p>
      </template>
      <template v-else-if="kitchen">
        <h2>{{ t(`kitchen.${kitchen.kind}`) }}</h2>
        <NumberField :label="t('kitchen.wide')" :model-value="kitchen.over[sideways ? 3 : 1] - kitchen.over[sideways ? 2 : 0]" :min="30" :max="1500" data-kitchen-wide @update:model-value="(value) => setKitchenSize(true, value)" />
        <NumberField :label="t('kitchen.deep')" :model-value="kitchen.over[sideways ? 1 : 3] - kitchen.over[sideways ? 0 : 2]" :min="30" :max="600" data-kitchen-deep @update:model-value="(value) => setKitchenSize(false, value)" />
        <NumberField :label="t('kitchen.high')" :model-value="kitchen.high ?? (kitchen.kind === 'tall' ? roomHigh(house, kitchen.level) - 4 : COUNTER)" :min="40" :max="kitchen.kind === 'tall' ? 400 : 130" data-kitchen-high @update:model-value="(value) => put(kitchen!, 'high', value)" />
        <label>{{ t("kitchen.front") }}<select :value="frontOf(house, kitchen)" data-kitchen-front @change="put(kitchen!, 'front', text($event) as RoofSide)"><option v-for="one in SIDES" :key="one" :value="one">{{ t(`to.${one}`) }}</option></select></label>
        <label>{{ t("kitchen.look") }}<select :value="kitchen.look ?? 'wood'" data-kitchen-look @change="setKitchenLook('look', text($event))"><option v-for="(_, one) in LOOKS" :key="one" :value="one">{{ t(`kitchen.${one}`) }}</option></select></label>
        <label v-if="kitchen.kind === 'tall'">{{ t("kitchen.fill") }}<select :value="kitchen.fill ?? ''" data-kitchen-fill @change="put(kitchen!, 'fill', (text($event) || undefined) as 'oven')"><option value="">{{ t("kitchen.shelves") }}</option><option value="fridge">{{ t("kitchen.fridge") }}</option><option value="oven">{{ t("kitchen.oven") }}</option></select></label>
        <template v-else>
          <label>{{ t("kitchen.top") }}<select :value="kitchen.top ?? 'quartz'" data-kitchen-top @change="setKitchenLook('top', text($event))"><option v-for="(_, one) in TOPS" :key="one" :value="one">{{ t(`kitchen.${one}Top`) }}</option></select></label>
          <label v-for="one in (['sink', 'hob'] as const)" :key="one" class="flex! flex-row! items-center gap-2"><input type="checkbox" class="w-auto!" :data-kitchen-has="one" :checked="kitchen[one] !== undefined" @change="setSpot(one, ($event.target as HTMLInputElement).checked)">{{ t(`kitchen.${one}`) }}</label>
          <label v-if="kitchen.hob !== undefined" class="flex! flex-row! items-center gap-2"><input type="checkbox" class="w-auto!" data-kitchen-has="oven" :checked="!!kitchen.oven" @change="put(kitchen!, 'oven', ($event.target as HTMLInputElement).checked || undefined)">{{ t("kitchen.under") }}</label>
          <label v-if="kitchen.kind === 'counter'" class="flex! flex-row! items-center gap-2"><input type="checkbox" class="w-auto!" data-kitchen-has="hanging" :checked="!!kitchen.hanging" @change="put(kitchen!, 'hanging', ($event.target as HTMLInputElement).checked || undefined)">{{ t("kitchen.hanging") }}</label>
          <p v-if="kitchen.sink !== undefined || kitchen.hob !== undefined" class="small">{{ t("kitchen.spots") }}</p>
        </template>
        <p class="small">{{ t("kitchen.edges") }}</p>
      </template>
      <template v-else-if="roof">
        <h2>{{ t("tool.roof") }}</h2>
        <label>{{ t("roof.kind") }}<select :value="roof.slopes" data-roof-slopes @change="setSlopes(Number(text($event)) as 2)"><option v-for="one in [0, 1, 2, 4]" :key="one" :value="one">{{ t(`roof.slopes${one}`) }}</option></select></label>
        <label v-if="roof.slopes === 2">{{ t("roof.ridge") }}<select :value="ridgeOf(roof)" @change="setRidge(text($event) as 'x')"><option value="z">{{ t("roof.ridgeZ") }}</option><option value="x">{{ t("roof.ridgeX") }}</option></select></label>
        <label v-if="roof.slopes === 1">{{ t("roof.low") }}<select :value="roof.low ?? 'z-'" @change="setLow(text($event) as RoofSide)"><option v-for="one in SIDES" :key="one" :value="one">{{ t(`side.${one}`) }}</option></select></label>
        <template v-if="roof.slopes">
          <NumberField :label="`${t('field.pitch')} (°)`" :model-value="roof.pitch ?? PITCH_OF[roof.slopes]" :min="3" :max="60" @update:model-value="(value) => put(roof!, 'pitch', value)" />
          <NumberField :label="t('roof.overhang')" :model-value="roof.overhang ?? OVERHANG" :min="0" :max="200" @update:model-value="(value) => put(roof!, 'overhang', value)" />
          <NumberField :label="t('roof.high')" :model-value="roof.high ?? wallHigh" :min="10" :max="600" @update:model-value="(value) => put(roof!, 'high', value === wallHigh ? undefined : value)" />
        </template>
        <RoofColors :model-value="roof.color ?? COLORS[0]!" @update:model-value="(value) => put(roof!, 'color', value)" />
        <p class="small">{{ t("roof.edges") }}</p>
      </template>
      <template v-else-if="showsSetup">
        <h2>{{ t("tool.setup") }}</h2>
        <details v-for="one in SETUP" :key="one.id" class="space-y-3 border-t border-white/10 pt-3" :data-setup="one.id">
          <summary class="cursor-pointer text-sm text-white">{{ t(`setup.${one.id}`) }}</summary>
          <EntityFields :fields="one.fields" />
        </details>
        <p class="small">{{ t("setup.hint") }}</p>
      </template>
      <template v-else>
        <h2>{{ t("tool.house") }}</h2>
        <label>{{ t("field.name") }}<input :value="house.name" @change="put(house, 'name', text($event))"></label>
        <label>{{ t("field.number") }}<input :value="house.number?.text ?? ''" maxlength="5" @change="put(house, 'number', text($event) ? { text: text($event), at: house.number?.at ?? numberAt(house) } : undefined)"></label>
        <NumberField :label="t('field.ceiling')" :model-value="house.heights.ceiling" :min="200" :max="500" @update:model-value="(value) => put(house.heights, 'ceiling', value)" />
        <NumberField v-if="house.heights.upper" :label="t('field.upper')" :model-value="house.heights.upper" :min="house.heights.ceiling + 10" :max="600" @update:model-value="(value) => put(house.heights, 'upper', value)" />
      </template>
      <UButton v-if="pick" block color="error" variant="soft" icon="i-lucide-trash-2" :label="t('action.delete')" @click="emit('remove')" />
    </div>
    <CloseButton @click="close" />
  </div>
</template>
