<script setup lang="ts">
import { LITE, toggleLite } from "~/utils/house-scene/lite"
import { config, host } from "../../../app/shims"
import { useDoorbell } from "~/composables/useDoorbell"
import { useCalendar } from "~/composables/useCalendar"
import { useTravel } from "~/composables/useTravel"
import { useHeat } from "~/composables/useHeat"
import { useRooms } from "~/composables/useRooms"
import type { ButtonView } from "../../../card/types"
import type { Triple } from "~/utils/house-scene/house/format"
import { BUTTON, HAS_UPPER, LEVEL_NAMES, panelsShow, placed, POWER_ID, ROOMS, shows, TECH_ID, YARD, type RoomKind } from "~/utils/house-scene/building/plan"
import type { Chore, Covered, HouseView, RoomDevice, SceneCamera, SceneLabel, SceneState, SceneWeather, SceneWind, Yard } from "~/utils/house-scene"
import type { WaterNow } from "../../../card/water"
import { litres, SEPTIC_FULL, septicTone, useDeviceDetails, watts } from "~/composables/useDeviceDetails"
import { isDaytime } from "~/utils/daytime"
import { currentChoice, previewSky, SCENE_CHORES, sceneOverrides, type SceneChoice } from "~/utils/house-scene-preview"
import { DOES_ICONS, ITEM_ICONS } from "~/utils/item-icons"
import { newYearShow } from "~/utils/new-year"
import { seasonOf } from "~/utils/year-season"
import CameraPanel from "./CameraPanel.vue"
import DetailsPanel from "./DetailsPanel.vue"
import HeatBar from "./HeatBar.vue"
import DoorbellPanel from "./DoorbellPanel.vue"
import FrameRate from "./FrameRate.vue"
import HomeCorner from "./HomeCorner.vue"
import ItemPanel from "./ItemPanel.vue"
import RoomPanel from "./RoomPanel.vue"
import TimeBar from "./TimeBar.vue"

const emit = defineEmits<{
  failed: []
}>()

interface SceneInfo {
  panels: boolean
  battery: boolean
  coord: { lat: number; lon: number } | null
  weather: { temperature: number; description: string; scene: SceneWeather } | null
  wind?: SceneWind | null
  panelSnow: boolean
  snowLies?: boolean
  snowedAt: number | null
  snowLaidAt?: number | null
}
interface Loads {
  car: { power: number | null; plugged: boolean } | null
  heatPump: { power: number | null; defrost?: number | null } | null
  septic: { level: number | null } | null
  water?: WaterNow | null
}

const energy = useEnergy()
onMounted(energy.start)
watch(energy.data, () => { loadLoads() })
onUnmounted(energy.stop)

const SceneControls = defineAsyncComponent(() => import("./SceneControls.vue"))
const testing = !!config.testing
const choice = ref<SceneChoice>({})
const { past, at: pastAt, playing, loading: travelLoading, problem: travelProblem, moment, told, enter: travel, leave: comeBack, play: playPast, pause: pausePast, seek } = useTravel(() => !!house.value?.busy())
const chosen = computed(() => (testing && !moment.value ? choice.value : {}))
const preview = computed(() => sceneOverrides(chosen.value))

const info = ref<SceneInfo | null>(null)
const built = ref(false)
const measured = ref<Loads>({ car: null, heatPump: null, septic: null })
const now = ref(new Date())
const time = computed(() => (moment.value ? new Date(moment.value.at) : now.value))
const air = computed(() => moment.value ?? info.value)

const { waste, plans } = useCalendar(time, () => preview.value.waste)

const loads = computed<Loads>(() => {
  const { car, heatPump } = preview.value.live ?? {}
  return {
    car: !placed("suv") && !placed("wallbox") ? null : moment.value ? moment.value.loads.car : car === undefined ? measured.value.car : { power: car, plugged: car > 0 },
    heatPump: !placed("heatPump") ? null : moment.value ? moment.value.loads.heatPump : heatPump === undefined ? measured.value.heatPump : { power: heatPump },
    septic: !placed("septic") ? null : moment.value ? moment.value.loads.septic : preview.value.septic === undefined ? measured.value.septic : { level: preview.value.septic },
    water: !placed("water") ? null : moment.value ? moment.value.loads.water : preview.value.water ?? measured.value.water ?? null,
  }
})
const season = computed(() => preview.value.season ?? seasonOf(now.value))
const snowLies = computed(() => {
  const { weather, temperature } = preview.value
  if (weather?.snow) return true
  return temperature === undefined ? info.value?.snowLies ?? true : temperature <= 0
})
const seasonLook = computed(() => (season.value === "winter" && !snowLies.value ? "winter-thaw" : season.value))
const connected = computed(() => moment.value?.known ?? (!!preview.value.live || energy.connected.value))

const power = computed(() => moment.value?.power ?? preview.value.live ?? {
  pv: Math.max(energy.currentPvPower.value, 0),
  load: Math.max(energy.currentLoadPower.value, 0),
  grid: energy.currentGridPower.value,
  battery: -energy.currentBatteryPower.value,
  soc: energy.batterySoc.value,
})
const flowing = computed(() => ({
  ...(connected.value ? power.value : { pv: 0, load: 0, grid: 0, battery: 0, soc: power.value.soc }),
  car: loads.value.car?.power ?? 0,
  heatPump: loads.value.heatPump?.power ?? 0,
}))

const panelSnow = computed(() => preview.value.panelSnow ?? !!info.value?.panelSnow)

const startView = host?.draft?.start?.view ?? "outside"
const view = ref<HouseView>(startView === "upper" && !HAS_UPPER ? "outside" : startView)
const VIEWS: { key: HouseView; label: string; icon: string }[] = [
  { key: "outside", label: "Na zewnątrz", icon: "i-lucide-house" },
  { key: "ground", label: LEVEL_NAMES.ground, icon: "i-lucide-sofa" },
  ...(HAS_UPPER ? [{ key: "upper" as const, label: LEVEL_NAMES.upper, icon: "i-lucide-bed-double" }] : []),
]

const { rooms, doors, drivewayGate, presence, household: reported, cameras, wicket, menus, buttons, act, toggle, failed } = useRooms(() => moment.value)
const startRoom = host?.draft?.start?.room
const room = ref<string | null>(startRoom && ROOMS.some(({ id }) => id === startRoom) ? startRoom : null)

const { span: heatSpan, traffic, heat, loading: heatLoading, problem: heatProblem, show: warmUp, hide: coolDown } = useHeat()
const hasPresence = computed(() => Object.keys(presence.value).length > 0)
async function showHeat() {
  camera.value = null
  room.value = null
  await warmUp()
  if (heat.value && view.value === "outside") view.value = "ground"
}
watch(view, (now) => { if (now === "outside") coolDown() })
const heatTags = computed(() => ROOMS.flatMap(({ id, name, level }) => {
  const one = traffic.value?.[id]
  return one !== undefined && level === view.value && !room.value && !resting.value ? [{ id, name, visits: `${one}×` }] : []
}))
const ROOM_ICONS: Record<RoomKind, string> = {
  hall: "i-lucide-door-open", stairs: "i-lucide-footprints", living: "i-lucide-sofa", dining: "i-lucide-utensils", kitchen: "i-lucide-cooking-pot", void: "i-lucide-square-dashed", pantry: "i-lucide-package", bathroom: "i-lucide-shower-head",
  bedroom: "i-lucide-bed-double", kid: "i-lucide-bed-single", office: "i-lucide-briefcase", wardrobe: "i-lucide-shirt", utility: "i-lucide-heater", garage: "i-lucide-warehouse",
}
const nearby = computed(() => ROOMS.filter((one) => one.level === entered.value?.level && (rooms.value[one.id]?.length || menus.value[one.id]?.length || one.id === room.value))
  .map(({ id, name, kind }) => ({ id, name, icon: ROOM_ICONS[kind] ?? "i-lucide-house" })))
const entered = computed(() => ROOMS.find((one) => one.id === room.value) ?? null)
const gateButton = computed(() => {
  const gate = drivewayGate.value
  if (moment.value || gate?.operable === undefined) return null
  return { ...gate, label: gate.moving ? "Zatrzymaj bramę wjazdową" : gate.on ? "Zamknij bramę wjazdową" : gate.kind === "run" ? "Uruchom bramę wjazdową" : "Otwórz bramę wjazdową" }
})
const camera = ref<string | null>(null)
const cameraWide = ref(false)
const ownButtons = computed(() => {
  if (opened.value || resting.value || heat.value || (view.value === "outside" && !labelsWanted.value && !host?.draft)) return []
  return buttons.value.filter((one) => one.view === view.value).flatMap((one): ButtonView[] => {
    const known = one.device.temperature && one.room ? rooms.value[one.room]?.find(({ id }) => id === one.device.id) : undefined
    if (moment.value) return known ? [{ ...one, device: known }] : []
    return one.device.tree && !festive.value ? [] : [one]
  })
})
const setOf = ({ room: where, zone, device }: ButtonView) => (device.kind === "light" ? where ?? zone : undefined)
const ZONE_NAMES: Record<string, string> = Object.fromEntries(YARD.map(({ id, name }) => [id, name]))
const lightSets = computed(() => {
  const sets = new Map<string, RoomDevice[]>()
  for (const one of moment.value ? [] : ownButtons.value) {
    const id = setOf(one)
    if (id) sets.set(id, [...sets.get(id) ?? [], one.device])
  }
  return [...sets].filter(([, lights]) => lights.length > 1).map(([id, lights]) => ({
    id, lights, name: ROOMS.find((one) => one.id === id)?.name ?? ZONE_NAMES[id] ?? id, on: lights.some((one) => one.on), available: lights.some((one) => one.available),
  }))
})
const rankOf = ({ does, device }: ButtonView) => (device.kind === "light" ? 0 : device.temperature || device.gate || device.tree || does || device.id.startsWith(BUTTON) ? 1 : device.kind === "media" || device.kind === "cover" ? 2 : 3)
const menuOf = ref<string | null>(null)
const lightMenu = computed(() => lightSets.value.find((one) => one.id === menuOf.value && one.lights.length > 1) ?? null)
let dismissed = false
function pressSet(one: { id: string }) {
  menuOf.value = menuOf.value === one.id ? null : one.id
  nextTick(() => house.value?.placeButtons())
}
function closeMenu(e: Event) {
  const outside = !!lightMenu.value && !(e.target as Element | null)?.closest?.("[data-menu], [data-menu-button]")
  if (e.type === "pointerdown") dismissed = outside
  if (outside) menuOf.value = null
}
const escapeMenu = (e: KeyboardEvent) => { if (e.key === "Escape") menuOf.value = null }
onMounted(() => {
  for (const name of ["pointerdown", "wheel"]) window.addEventListener(name, closeMenu, { capture: true, passive: true })
  window.addEventListener("keydown", escapeMenu)
})
onBeforeUnmount(() => {
  for (const name of ["pointerdown", "wheel"]) window.removeEventListener(name, closeMenu, { capture: true })
  window.removeEventListener("keydown", escapeMenu)
})
function faceOf({ id, camera: picture, does, icon, device }: ButtonView) {
  const plain = { id, name: device.name, on: device.on, ready: device.available, busy: false, text: "", icon: icon ? ITEM_ICONS[icon] : picture ? "i-lucide-cctv" : device.kind === "cover" && device.careful ? "i-lucide-warehouse" : device.tree ? "i-lucide-tree-pine" : SPOT_ICONS[device.kind] }
  if (does) plain.icon = icon ? plain.icon : DOES_ICONS[does]
  if (does === "gate") return { ...plain, name: gateButton.value?.label ?? plain.name, on: !!gateButton.value && (gateButton.value.on || !!gateButton.value.moving), ready: !!gateButton.value?.operable, busy: gateAsked.value }
  if (does === "wicket") return { ...plain, on: !!wicket.value?.open, ready: !!wicket.value?.operable, busy: wicketAsked.value }
  if (picture) return { ...plain, on: camera.value === picture }
  if (device.temperature) return { ...plain, text: degrees(device), on: device.kind === "climate" && device.on, icon: icon ? plain.icon : "i-lucide-thermometer" }
  if (device.kind === "sensor") return { ...plain, text: device.value ?? "–" }
  return plain
}
function pressButton(one: ButtonView) {
  const { camera: picture, does, device } = one
  if (moment.value) return
  if (does === "gate") return moveGate()
  if (does === "wicket") return openWicket()
  if (!device.available) return
  if (picture) return openCamera(picture)
  if (device.kind === "run") return void act({ ids: [device.id], do: "run" })
  if (device.kind === "climate" || device.kind === "sensor") return showDevice(one)
  if (device.kind === "cover") return moveGarage(device)
  toggle([device])
}
const SETTLED_MS = 250
const HOLD_MS = 450
const FAR_PX = 6
let hold: ReturnType<typeof setTimeout> | undefined
let held = false
let grip: { id: string; x: number; y: number; dx: number; dy: number; lift: boolean; at: Triple | null } | null = null
function grab(event: PointerEvent, one: ButtonView, lift = false) {
  held = false
  clearTimeout(hold)
  const button = (event.currentTarget as HTMLElement).closest<HTMLElement>("[data-button]")!
  if (host?.draft && !moment.value) {
    const box = button.getBoundingClientRect()
    grip = { id: one.id, x: event.clientX, y: event.clientY, dx: box.left + box.width / 2 - event.clientX, dy: box.top + box.height / 2 - event.clientY, lift, at: null }
    held = lift
    button.setPointerCapture(event.pointerId)
  } else if (one.room && plan.value && one.device.kind === "light" && one.device.dimmable) hold = setTimeout(() => {
    held = true
    room.value = one.room!
    marked.value = { id: one.device.id, at: Date.now() }
  }, HOLD_MS)
}
function drag(event: PointerEvent) {
  if (!grip || (!grip.at && Math.hypot(event.clientX - grip.x, event.clientY - grip.y) < FAR_PX)) return
  held = true
  grip.at = house.value?.moveButton(grip.id, event.clientX + grip.dx, event.clientY + grip.dy, grip.lift) ?? grip.at
}
function letGo() {
  clearTimeout(hold)
  if (grip?.at) host?.draft?.place(grip.id, grip.at)
  grip = null
}
onBeforeUnmount(() => clearTimeout(hold))
function pressed(one: ButtonView) {
  if (!held) pressButton(one)
  held = false
}
function openCamera(id: string | undefined) {
  if (id) camera.value = id
  stayAwake()
}
watch(cameras, (all) => { if (camera.value && !all.some((one) => one.id === camera.value)) camera.value = null })
watch(camera, (id) => {
  if (!id) cameraWide.value = false
  stayAwake()
})
const intercom = computed(() => cameras.value.find((one) => one.id === "domofon"))
const { ringing, missed, blocked, ring, answer, close: hangUp, dismiss } = useDoorbell(() => intercom.value?.picture)
function onRing(test = false) {
  comeBack()
  camera.value = null
  ring(test)
}
onMounted(() => { if (host) host.ring = () => onRing() })
const wicketAsked = ref(false)
function openWicket() {
  if (!wicket.value?.operable || wicketAsked.value) return
  wicketAsked.value = true
  setTimeout(() => { wicketAsked.value = false }, GATE_PAUSE_MS)
  act({ ids: [], do: "wicket" })
}
const gateForGuest = computed(() => {
  const gate = drivewayGate.value
  return gate?.operable === undefined ? undefined : { operable: gate.operable && !gate.on && !gate.moving, label: gate.moving === "opening" ? "Brama się otwiera" : gate.on ? "Brama otwarta" : gate.kind === "run" ? "Uruchom bramę" : "Otwórz bramę" }
})
function letIn(what: "wicket" | "gate") {
  answer()
  if (what === "wicket") openWicket()
  else if (drivewayGate.value) act({ ids: [drivewayGate.value.id], do: "gate" })
}
const missedText = computed(() => {
  if (!missed.value) return ""
  const time = missed.value.at.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })
  return missed.value.times > 1 ? `Dzwoniono ${missed.value.times} razy, ostatnio o ${time}` : `Ktoś dzwonił o ${time}`
})
function seeMissed() {
  dismiss()
  openCamera(intercom.value?.id)
}
watch(() => cameraWide.value || !!ringing.value, (on) => { if (built.value && !resting.value) house.value?.rest(on) })
const GATE_PAUSE_MS = 2000
const gateAsked = ref(false)
function moveGate() {
  if (!gateButton.value?.operable || gateAsked.value) return
  gateAsked.value = true
  setTimeout(() => { gateAsked.value = false }, GATE_PAUSE_MS)
  act({ ids: [gateButton.value.id], do: "gate" })
}
const MODE_KEY = "floorplan3d.rooms"
const plan = ref(true)
try { plan.value = localStorage.getItem(MODE_KEY) !== "3d" } catch {}
function toggleMode() {
  plan.value = !plan.value
  marked.value = null
  try { localStorage.setItem(MODE_KEY, plan.value ? "plan" : "3d") } catch {}
}
if (host?.draft?.start?.plan !== undefined) plan.value = host.draft.start.plan
const look = ref<{ turn: number; tilt: 0 | 1 | 2 }>(host?.draft?.start?.look ?? { turn: 0, tilt: 0 })
const startCamera = ref(host?.draft?.start?.camera)
const turnLook = (by: 1 | -1) => { look.value = { ...look.value, turn: look.value.turn + by } }
const tiltLook = () => { look.value = { ...look.value, tilt: ((look.value.tilt + 1) % 3) as 0 | 1 | 2 } }
watch(room, (id) => { if (!id) look.value = { turn: 0, tilt: 0 } })
const marked = ref<{ id: string; at: number } | null>(null)
const SPOT_ICONS: Record<RoomDevice["kind"], string> = {
  light: "i-lucide-lightbulb", switch: "i-lucide-power", media: "i-lucide-tv", cover: "i-lucide-blinds", climate: "i-lucide-thermometer", run: "i-lucide-play", sensor: "i-lucide-activity", item: "i-lucide-box",
}
const FIXED: { key: SceneLabel; room: string; name: string; icon: string; planOnly?: boolean }[] = [
  { key: "inverter", room: POWER_ID, name: "Falownik", icon: "i-lucide-cpu" },
  { key: "battery", room: POWER_ID, name: "Bateria", icon: "i-lucide-battery-charging" },
  { key: "heatPump", room: TECH_ID, name: "Pompa ciepła", icon: "i-lucide-fan", planOnly: true },
]
const fixed = computed(() => FIXED.filter(({ key }) => (key === "battery" ? placed("battery") && info.value?.battery : key === "heatPump" ? loads.value.heatPump : placed("inverter"))))
const festive = computed(() => preview.value.festive ?? !!config.festive)
const degrees = (one: RoomDevice) => (one.available && one.current !== undefined ? `${one.current.toLocaleString("pl", { maximumFractionDigits: 1 })}°` : "–")
const picks = ref<{ id: string; in: string; alone: boolean } | null>(null)
const asked = ref<string | null>(null)
const askedButton = computed(() => (asked.value && !moment.value ? ownButtons.value.find(({ id }) => id === asked.value) : undefined))
function showDevice(one: ButtonView) {
  picks.value = null
  camera.value = null
  asked.value = asked.value === one.id ? null : one.id
}
const itemPlace = computed(() => ROOMS.find(({ id }) => id === (askedButton.value ? askedButton.value.room : room.value))?.name ?? "Na zewnątrz")
const item = computed((): RoomDevice | undefined => (askedButton.value ? deviceItem(askedButton.value) : pickedItem.value))
const deviceItem = ({ id, icon, device }: ButtonView): RoomDevice => ({ id: `urządzenie ${id}`, kind: "item", name: device.name, on: device.on, available: device.available, icon: icon ?? (device.temperature ? "thermometer" : undefined), members: [device] })
const pickedItem = computed(() => (moment.value || !picks.value || (room.value ?? "") !== picks.value.in || (!picks.value.in && view.value !== "outside") ? undefined : rooms.value[picks.value.in]?.find(({ id }) => id === picks.value!.id)))
function showItem(id: string, where: string) {
  asked.value = null
  picks.value = { id, in: where, alone: !!where && !room.value }
  camera.value = null
  if (!where && opened.value) closeDetails()
  room.value = where || null
}
function closeItem() {
  if (asked.value) return void (asked.value = null)
  if (picks.value?.alone) room.value = null
  picks.value = null
}
watch(room, (id) => { if (picks.value && picks.value.in !== (id ?? "")) picks.value = null })
function moveGarage(one: RoomDevice) {
  if (gateAsked.value) return
  gateAsked.value = true
  setTimeout(() => { gateAsked.value = false }, GATE_PAUSE_MS)
  if (one.kind === "cover") act({ ids: [one.id], do: one.moving ? "stop" : one.on ? "close" : "open" })
  else toggle([one])
}
function use(id: string) {
  if (id.startsWith("@")) {
    const key = id.slice(1) as SceneLabel
    if (!moment.value && fixed.value.some((one) => one.key === key)) void openDetails(key)
    return
  }
  const touched = moment.value ? undefined : ROOMS.find((where) => rooms.value[where.id]?.some((one) => one.kind === "item" && one.id === id))
  if (touched) return showItem(id, touched.id)
  if (!moment.value && rooms.value[""]?.some((one) => one.id === id)) return showItem(id, "")
  const pressedOne = id.startsWith(BUTTON) ? ownButtons.value.find((one) => BUTTON + one.id === id) : undefined
  if (pressedOne) pressButton(pressedOne)
}

const opened = ref<SceneLabel | null>(null)
watch([view, room, opened], () => { menuOf.value = asked.value = null })
watch(camera, (id) => { if (id) asked.value = null })
const known = computed(() => moment.value?.known ?? (!!preview.value.live || energy.hasData.value))
const { details, loading, hour, picked, dayBars } = useDeviceDetails(opened, computed(() => ({
  ...power.value, ...loads.value, water: loads.value.water ?? null, known: known.value, panelSnow: panelSnow.value,
})))

const barsReady = ref(false)
let barsTimer: ReturnType<typeof setTimeout> | undefined
watch(opened, (device) => {
  clearTimeout(barsTimer)
  barsReady.value = false
  if (device) barsTimer = setTimeout(() => { barsReady.value = true }, 850)
}, { flush: "sync" })
onBeforeUnmount(() => clearTimeout(barsTimer))

const sky = computed(() => previewSky(chosen.value, time.value, info.value?.coord ?? undefined))
const sun = computed(() => isDaytime(sky.value.sun))
const realWeather = computed<SceneWeather | null>(() => air.value?.weather?.scene ?? null)

const state = computed<SceneState | null>(() => info.value && ({
  view: view.value,
  room: plan.value ? null : room.value,
  item: item.value?.id ?? null,
  plan: plan.value ? room.value : null,
  planLook: look.value,
  rooms: rooms.value,
  doors: doors.value,
  drivewayGate: drivewayGate.value,
  wicketOpen: moment.value ? moment.value.wicketOpen : wicket.value?.open,
  past: moment.value ? (playing.value ? "play" : "jump") : undefined,
  waste: waste.value.kinds,
  presence: heat.value ? {} : presence.value,
  heat: heat.value,
  alerts: alerts.value.map(({ device }) => device),
  household: household.value,
  live: flowing.value,
  car: shows("wallbox", loads.value.car),
  flags: labels.value.map(({ key }) => key),
  carPlugged: !!loads.value.car?.plugged,
  heatPump: shows("heatPump", loads.value.heatPump),
  defrost: loads.value.heatPump?.defrost,
  septic: !!loads.value.septic,
  water: shows("water", loads.value.water) ? { flowing: !!loads.value.water?.flowing } : null,
  weatherStation: shows("station", info.value.weather || info.value.wind?.speed !== undefined),
  festive: festive.value,
  fireworks: preview.value.fireworks === undefined ? newYearShow(time.value) : preview.value.fireworks,
  weather: preview.value.weather ?? realWeather.value,
  wind: preview.value.wind ?? (preview.value.weather ? { from: info.value.wind?.from } : air.value?.wind),
  sun: sun.value,
  sky: { sun: sky.value.sun, moon: sky.value.moon },
  moonPhase: sky.value.phase,
  connected: connected.value,
  battery: shows("battery", info.value.battery),
  panels: panelsShow(info.value.panels),
  panelSnow: panelSnow.value,
  lit: true, gateway: placed("inverter"), inverter: placed("inverter"), grid: placed("powerBox"),
  dayBars: barsReady.value && !room.value ? dayBars.value : null,
  covered: room.value ? roomCovered.value : null,
}))

const household = computed(() => preview.value.household ?? reported.value)

const weatherText = computed(() => air.value?.weather && { ...air.value.weather, temperature: preview.value.temperature ?? air.value.weather.temperature })
const direction = (w: number, plus: string, minus: string) => (w > 50 ? plus : w < -50 ? minus : "")

interface Label { key: SceneLabel; name: string; value: string; note?: string; dot: string }
const labels = computed(() => {
  const { pv, load, grid, battery, soc } = power.value
  const value = (w: number | null | undefined) => (w == null ? "–" : watts(w))
  const measuredValue = (w: number) => value(known.value ? w : null)
  const { car, heatPump, septic, water } = loads.value
  const all: (Label | null | false | undefined)[] = [
    info.value?.panels && panelsShow(true) && { key: "pv", name: "Panele", value: measuredValue(pv), note: panelSnow.value ? "pod śniegiem" : "", dot: "bg-amber-400" },
    heatPump && { key: "heatPump", name: "Pompa ciepła", value: value(heatPump.power), note: heatPump.defrost ? "odszrania się" : "", dot: "bg-orange-400" },
    placed("powerBox") && { key: "grid", name: "Sieć", value: measuredValue(grid), note: known.value ? direction(grid, "pobór", "sprzedaż") : "", dot: "bg-red-400" },
    car && { key: "car", name: "Auto", value: value(car.power), note: car.power && car.power > 50 ? "ładuje się" : car.plugged ? "podłączone" : "", dot: "bg-violet-400" },
    placed("powerBox") && { key: "home", name: "Dom", value: measuredValue(load), dot: "bg-blue-400" },
    info.value?.battery && placed("battery") && { key: "battery", name: known.value ? `Bateria ${Math.round(soc)}%` : "Bateria", value: measuredValue(battery), note: known.value ? direction(battery, "ładuje się", "oddaje") : "", dot: "bg-emerald-400" },
    weatherText.value && placed("station") && { key: "weather", name: "Pogoda", value: `${weatherText.value.temperature}°C`, dot: "bg-sky-400" },
    water && { key: "water", name: "Woda", value: water.today === null ? "–" : litres(water.today), note: water.flowing ? "leci" : "", dot: "bg-cyan-400" },
    septic && { key: "septic", name: "Szambo", value: septic.level === null ? "–" : `${Math.round(septic.level)}%`, dot: septicTone(septic.level) },
  ]
  return all.filter((one): one is Label => !!one)
})

const LEAK_MINUTES = { home: 180, away: 60 }
const alerts = computed<{ device: SceneLabel; text: string }[]>(() => {
  const level = loads.value.septic?.level ?? 0
  const { flowing = false, minutes = 0 } = loads.value.water ?? {}
  const away = !!reported.value?.family.length && !Object.values(household.value?.people ?? {}).some(Boolean)
  const leak = flowing && minutes >= (away ? LEAK_MINUTES.away : LEAK_MINUTES.home)
  return [
    ...(leak ? [{ device: "water" as const, text: `Woda leci bez przerwy od ${minutes < 120 ? `${Math.round(minutes)} min` : `${Math.floor(minutes / 60)} h`}${away ? ", a nikogo nie ma w domu" : ""}` }] : []),
    ...(level >= SEPTIC_FULL ? [{ device: "septic" as const, text: `Szambo ${Math.round(level)}%, zamów wywóz` }] : []),
  ]
})

const LABELS_KEY = "floorplan3d.labels"
const labelsWanted = ref(true)
const quiet = ref(false)
const labelsShown = computed(() => labelsWanted.value && !quiet.value)
const resting = ref(false)
function rest(on: boolean) {
  resting.value = on
  if (built.value || !on) house.value?.rest(on)
  if (on) comeBack()
  if (on && built.value) goHome()
}
watch([resting, built], ([on, ready]) => document.documentElement.classList.toggle("resting", on && ready), { flush: "sync" })
try { labelsWanted.value = localStorage.getItem(LABELS_KEY) !== "hidden" } catch {}
function toggleLabels() {
  labelsWanted.value = !labelsShown.value
  quiet.value = false
  try { localStorage.setItem(LABELS_KEY, labelsWanted.value ? "shown" : "hidden") } catch {}
}

const MOTION_KEY = "floorplan3d.motion"
const moving = ref(false)
try { moving.value = localStorage.getItem(MOTION_KEY) === "on" } catch {}
function toggleMotion() {
  moving.value = !moving.value
  try { localStorage.setItem(MOTION_KEY, moving.value ? "on" : "off") } catch {}
}

const yardKey = () => `floorplan3d.yard${testing && Object.values(choice.value).some(Boolean) ? ".test" : ""}`
function readYard(): Yard["done"] {
  try { return JSON.parse(localStorage.getItem(yardKey()) ?? "{}") ?? {} } catch { return {} }
}
const yard = shallowRef<Yard>()
const IN_SNOW: Chore[] = ["shovel", "plow", "snowman"]
watch([info, seasonLook], () => {
  if (!info.value) return
  const { snowedAt, snowLaidAt } = info.value
  const done = readYard()
  for (const chore of IN_SNOW) if ((done[chore] ?? Infinity) < (snowLaidAt ?? 0)) delete done[chore]
  yard.value = { done, snowedAt }
}, { flush: "sync" })
function rememberChore(chore: Chore) {
  try { localStorage.setItem(yardKey(), JSON.stringify({ ...readYard(), [chore]: Date.now() })) } catch {}
}

const house = ref<{ busy: () => boolean; play: (chore: Chore) => void; focus: (device: SceneLabel | null, covered?: Covered) => void; placeButtons: () => void; moveButton: (id: string, x: number, y: number, lift: boolean) => Triple | null; goHome: () => void; camera: () => SceneCamera | undefined; aim: (camera: SceneCamera) => void; rest: (on: boolean) => void; frame: HTMLElement | null } | null>(null)
const panel = ref<{ panel: HTMLElement | null } | null>(null)
let cameFrom: HouseView = "outside"
const here = computed(() => fixed.value.filter((one) => one.room === room.value && (plan.value || !one.planOnly)).map(({ key }) => key))
const menuDevices = computed<SceneLabel[]>(() => {
  if (room.value) return here.value
  const all = labels.value.map((one) => one.key)
  return opened.value === "inverter" ? ["inverter", ...all] : all
})
async function openDetails(device: SceneLabel) {
  if (moment.value) return
  if (here.value.includes(device)) {
    opened.value = device
    return
  }
  camera.value = null
  picks.value = null
  if (!opened.value) cameFrom = view.value
  view.value = device === "battery" || device === "inverter" ? "ground" : "outside"
  room.value = null
  opened.value = device
  await nextTick()
  const box = panel.value?.panel
  if (box) house.value?.focus(device, coveredBy(box))
}
function coveredBy(box: HTMLElement): Covered {
  const { right, bottom } = getComputedStyle(box)
  return matchMedia("(min-width: 64rem)").matches ? { right: box.offsetWidth + parseFloat(right), bottom: 0 } : { right: 0, bottom: box.offsetHeight + parseFloat(bottom) }
}
const roomPanel = ref<{ panel: HTMLElement | null } | null>(null)
const itemPanel = ref<{ panel: HTMLElement | null } | null>(null)
const roomCovered = ref<Covered>({ right: 0, bottom: 0 })
const measureRoom = () => {
  const box = opened.value ? panel.value?.panel : (itemPanel.value ?? roomPanel.value)?.panel
  if (room.value && box) roomCovered.value = coveredBy(box)
}
watch([room, opened], async () => {
  await nextTick()
  measureRoom()
})
onMounted(() => window.addEventListener("resize", measureRoom))
onBeforeUnmount(() => window.removeEventListener("resize", measureRoom))
watch(opened, (now) => { if (!now && !room.value) view.value = cameFrom }, { flush: "sync" })
watch(room, (id) => { if (marked.value && !rooms.value[id ?? ""]?.some((one) => one.id === marked.value!.id)) marked.value = null })
function enter(id: string | null) {
  if (opened.value || dismissed || moment.value) return
  coolDown()
  room.value = id
}
function closeDetails() {
  opened.value = null
  if (!room.value) house.value?.focus(null)
}
const IDLE_MS = 60_000
const CAMERA_MS = 180_000
const LEAVE_MS = 2600
const ACTIVITY = ["pointerdown", "pointermove", "wheel", "keydown", "touchmove"] as const
let idle: ReturnType<typeof setTimeout> | undefined
const QUIET_MS = 30_000
let hush: ReturnType<typeof setTimeout> | undefined
function hushLater() {
  clearTimeout(hush)
  hush = setTimeout(() => {
    if (moment.value || !built.value) hushLater()
    else quiet.value = true
  }, QUIET_MS)
}
onMounted(hushLater)
onBeforeUnmount(() => clearTimeout(hush))
function stayAwake(e?: Event) {
  hushLater()
  if (!(e?.target instanceof Element && e.target.closest("[data-eye]"))) quiet.value = false
  host?.active?.()
  clearTimeout(idle)
  if (!host?.draft) idle = setTimeout(goHome, camera.value ? CAMERA_MS : IDLE_MS)
}
function startTravel() {
  camera.value = null
  room.value = null
  coolDown()
  void travel()
}
async function goHome() {
  if (playing.value) {
    idle = setTimeout(goHome, IDLE_MS)
    return
  }
  comeBack()
  coolDown()
  camera.value = null
  if (opened.value) closeDetails()
  if (room.value) {
    room.value = null
    idle = setTimeout(goHome, LEAVE_MS)
    return
  }
  view.value = "outside"
  await nextTick()
  house.value?.goHome()
}
onMounted(() => { if (host) host.dimmed = rest })
onMounted(() => { if (host) host.skyChanged = () => { if (!document.hidden && info.value) loadInfo() } })
onMounted(() => ACTIVITY.forEach((name) => window.addEventListener(name, stayAwake, { capture: true, passive: true })))
onBeforeUnmount(() => {
  clearTimeout(idle)
  ACTIVITY.forEach((name) => window.removeEventListener(name, stayAwake, { capture: true }))
})
let waiting: Chore | null = null
watch(seasonLook, () => {
  built.value = false
  opened.value = null
  room.value = null
}, { flush: "sync" })
const placeNow = () => ({ view: view.value, room: room.value, plan: plan.value, look: { ...look.value }, camera: house.value?.camera() })
const DRAWN_MS = 60
async function replace() {
  const now = host!.draft!.latest()
  if (now) {
    view.value = now.view === "upper" && !HAS_UPPER ? "outside" : now.view
    room.value = ROOMS.some(({ id }) => id === now.room) ? now.room : null
    plan.value = now.plan ?? plan.value
    await nextTick()
    look.value = now.look ?? look.value
    measureRoom()
    await nextTick()
    if (now.camera) house.value?.aim(now.camera)
    await new Promise((resolve) => setTimeout(resolve, DRAWN_MS))
  }
  host!.draft!.built(placeNow)
}
function onBuilt() {
  built.value = true
  startCamera.value = undefined
  if (host?.draft) setTimeout(replace, SETTLED_MS)
  if (resting.value) house.value?.rest(true)
  if (waiting) house.value?.play(waiting)
  waiting = null
}
async function play(chore: Chore) {
  choice.value = { ...choice.value, weather: "slonce", ...SCENE_CHORES[chore].needs }
  waiting = chore
  await nextTick()
  if (built.value) onBuilt()
}

let clock: ReturnType<typeof setInterval> | undefined
let minute: ReturnType<typeof setTimeout> | undefined
function keepTime() {
  now.value = new Date()
  minute = setTimeout(keepTime, 60_050 - (Date.now() % 60_000))
}
let ticks = 0
async function loadInfo() {
  try { info.value = await ask<SceneInfo>("scene") } catch {}
}
async function loadLoads() {
  try { measured.value = await ask<Loads>("devices") } catch {}
}
onMounted(() => {
  keepTime()
  clock = setInterval(() => {
    loadLoads()
    if (++ticks % 15 === 0 || !info.value) loadInfo()
  }, 60_000)
  loadLoads().finally(loadInfo)
})
onBeforeUnmount(() => {
  clearInterval(clock)
  clearTimeout(minute)
})
</script>

<template>
  <HouseScene :key="seasonLook" ref="house" :state="state" :season="season" :snow="snowLies" :quick="!!host?.draft?.start" :camera="startCamera" tall zoomable pickable :yard="yard" :still="!moving" @chore="rememberChore" @pick="openDetails" @room="enter" @leave="room = null" @turn="turnLook" @device="dismissed || use($event)" @built="onBuilt" @failed="emit('failed')">
    <div v-for="label in labels" :key="label.key" :data-label="label.key" class="absolute left-0 top-0 transition-opacity duration-300" :class="[opened && 'opacity-0', (!labelsShown || resting) && 'opacity-0 invisible']">
      <span data-label-line class="absolute left-0 top-0 h-px w-px origin-top bg-white/50" />
      <button
        type="button" data-label-text
        class="flag absolute left-0 top-0 whitespace-nowrap rounded-lg bg-gray-950/60 px-2 py-1 text-left leading-tight ring-1 ring-white/20 hover:bg-gray-800/80"
        :class="!opened && 'pointer-events-auto cursor-pointer'" :disabled="!!opened"
        @pointerdown.stop @click="openDetails(label.key)"
      >
        <p class="flex items-center gap-1.5 text-xs text-gray-300">
          <span class="size-2 rounded-full" :class="label.dot" />
          {{ label.name }}
          <UIcon name="i-lucide-chevron-right" class="-mr-1 size-3.5 text-gray-400" />
        </p>
        <p class="text-base sm:text-xl font-semibold text-white tabular-nums">
          {{ label.value }}
          <span v-if="label.note" class="text-xs font-medium text-gray-300">{{ label.note }}</span>
        </p>
      </button>
    </div>
    <template v-for="one in ownButtons" :key="`przycisk ${one.id}`">
      <button
        v-for="face in [faceOf(one)]" :key="face.id" type="button" :data-button="one.id" :data-set="setOf(one)" :data-rank="rankOf(one)" :disabled="!face.ready && !host?.draft" :aria-label="face.text ? `${face.name}: ${face.text}` : face.name" :title="face.name" :aria-pressed="face.on" :aria-busy="face.busy"
        class="invisible absolute left-0 top-0 flex h-9 min-w-9 items-center justify-center gap-1 whitespace-nowrap rounded-full text-sm font-semibold tabular-nums ring-1 pointer-events-auto cursor-pointer select-none [-webkit-touch-callout:none] transition-[opacity,visibility,background-color] duration-300 disabled:text-gray-500"
        :class="[face.text ? 'bg-gray-950/70 px-2.5 text-white ring-white/25 hover:bg-gray-800' : face.on ? 'bg-amber-400 text-gray-950 ring-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.7)]' : 'bg-gray-950/75 text-gray-200 ring-white/25 hover:bg-gray-800', host?.draft && 'touch-none', host?.draft && !face.ready && 'text-gray-500']"
        @pointerdown.stop="grab($event, one)" @pointermove="drag" @pointerup="letGo()" @pointercancel="letGo()" @pointerleave="grip || letGo()" @contextmenu.prevent @click="pressed(one)"
      >
        <UIcon :name="face.busy ? 'i-lucide-loader-circle' : face.icon" class="size-4" :class="[face.busy && 'animate-spin', face.text && (face.on ? 'text-amber-400' : 'text-sky-300')]" />{{ face.text }}
        <span v-if="host?.draft && (view === 'outside' || room)" data-lift class="absolute -top-6 left-1/2 grid size-5 -translate-x-1/2 cursor-ns-resize place-items-center rounded-full bg-sky-500 text-white" title="Przeciągnij, żeby zmienić wysokość" @pointerdown.stop="grab($event, one, true)"><UIcon name="i-lucide-move-vertical" class="size-3.5" /></span>
      </button>
    </template>
    <button
      v-for="one in lightSets" :key="`zbiór ${one.id}`" type="button" :data-group="one.id" :disabled="!one.available"
      :aria-label="`Wybierz światła: ${one.name}`" :title="one.name" :aria-expanded="lightMenu?.id === one.id" data-menu-button
      class="invisible absolute left-0 top-0 grid size-9 place-items-center rounded-full ring-1 pointer-events-auto cursor-pointer transition-[opacity,visibility,background-color] duration-300 disabled:text-gray-500"
      :class="one.on ? 'bg-amber-400 text-gray-950 ring-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.7)]' : 'bg-gray-950/75 text-gray-300 ring-white/25 hover:bg-gray-800'"
      @pointerdown.stop @click="pressSet(one)"
    >
      <UIcon name="i-lucide-lightbulb" class="size-4" />
      <span class="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-gray-950 text-[10px] font-semibold text-white ring-1 ring-white/30">{{ one.lights.length }}</span>
    </button>
    <div :data-menu="lightMenu?.id" class="absolute left-0 top-0 z-10">
      <Transition enter-active-class="transition duration-200 ease-out" leave-active-class="transition duration-150" enter-from-class="opacity-0 scale-50" leave-to-class="opacity-0 scale-75">
        <div
          v-if="lightMenu" :key="lightMenu.id" role="group" :aria-label="`Światła: ${lightMenu.name}`"
          class="pointer-events-auto glass w-60 max-h-[60dvh] overflow-y-auto overscroll-contain rounded-3xl p-2 text-white"
          @pointerdown.stop @wheel.stop
        >
          <p class="px-3 pb-1 pt-1.5 text-sm font-medium text-gray-300">{{ lightMenu.name }}</p>
          <button
            v-for="one in lightMenu.lights" :key="one.id" type="button" role="switch" :aria-checked="one.on" :disabled="!one.available"
            class="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-2xl px-3 py-1.5 text-left text-sm font-medium hover:bg-white/10 disabled:cursor-default disabled:opacity-40"
            @click="toggle([one])"
          >
            <UIcon name="i-lucide-lightbulb" class="size-5 shrink-0" :class="one.on ? 'text-amber-400' : 'text-gray-500'" />
            <span class="min-w-0 flex-1 leading-tight">{{ one.name }}</span>
            <span class="flex h-5 w-9 shrink-0 rounded-full p-0.5 transition-colors" :class="one.on ? 'bg-amber-400' : 'bg-white/20'">
              <span class="size-4 rounded-full bg-white transition-transform" :class="one.on && 'translate-x-4'" />
            </span>
          </button>
          <button
            type="button" class="mt-1 min-h-10 w-full cursor-pointer rounded-2xl bg-white/10 px-3 text-sm font-medium hover:bg-white/20" @click="toggle(lightMenu.lights)"
          >
            {{ lightMenu.on ? "Zgaś wszystkie" : "Zapal wszystkie" }}
          </button>
        </div>
      </Transition>
    </div>
    <span
      v-for="one in heatTags" :key="`ruch ${one.id}`" :data-room="one.id" :title="`${one.name}: wykryć: ${one.visits.slice(0, -1)}`"
      class="invisible absolute left-0 top-0 flex h-8 items-center whitespace-nowrap rounded-full bg-gray-950/75 px-3 text-sm font-semibold text-white tabular-nums ring-1 ring-white/25 transition-[opacity,visibility] duration-300"
    >{{ one.visits }}</span>
    <HomeCorner v-if="!opened && !room && !resting" :now="time" :past="!!moment" :told="told?.text" :household="household" :family="reported?.family ?? []" :waste="waste" :plans="moment ? [] : plans" @person="moment || host?.showPerson($event)" />
    <p v-if="weatherText && !opened && !room && !camera" class="absolute top-5 right-5 text-sm text-gray-300">
      <button type="button" class="pointer-events-auto cursor-pointer hover:text-white" @pointerdown.stop @click="openDetails('weather')">
        {{ weatherText.temperature }}°C, {{ weatherText.description }}
      </button>
    </p>
    <template #tools>
      <UButton
        v-if="!opened && view === 'outside'" data-eye :icon="labelsShown ? 'i-lucide-eye' : 'i-lucide-eye-off'" color="neutral" variant="ghost" class="rounded-xl"
        :aria-label="labelsShown ? 'Ukryj liczby przy urządzeniach' : 'Pokaż liczby przy urządzeniach'" :aria-pressed="!labelsShown" @click="toggleLabels()"
      />
      <UButton
        v-if="!opened" icon="i-lucide-zap" :color="LITE ? 'primary' : 'neutral'" variant="ghost" class="rounded-xl"
        :aria-label="LITE ? 'Wyłącz tryb lekki' : 'Włącz tryb lekki'" :title="LITE ? 'Tryb lekki: włączony' : 'Tryb lekki: wyłączony'" :aria-pressed="LITE" @click="toggleLite()"
      />
      <UButton
        v-if="!opened && view === 'outside' && !LITE" icon="i-lucide-rotate-3d" :color="moving ? 'primary' : 'neutral'" variant="ghost" class="rounded-xl"
        :aria-label="moving ? 'Zatrzymaj ruch planszy' : 'Włącz ruch planszy'" :aria-pressed="moving" @click="toggleMotion()"
      />
      <UButton
        v-if="!opened" :disabled="!!moment" :icon="plan ? 'i-lucide-map' : 'i-lucide-box'" color="neutral" variant="ghost" class="rounded-xl"
        :aria-label="plan ? 'Pokoje na planie. Przełącz na wchodzenie do środka' : 'Pokoje od środka. Przełącz na plan'" :title="plan ? 'Pokoje: plan' : 'Pokoje: 3D'" @click="toggleMode()"
      />
      <UButton
        v-if="!opened" icon="i-lucide-history" :color="past ? 'primary' : 'neutral'" variant="ghost" class="rounded-xl" :loading="travelLoading"
        :aria-label="past ? 'Wróć do teraz' : 'Cofnij czas: ostatnia doba'" :aria-pressed="!!past" title="Wehikuł czasu" @click="past ? comeBack() : startTravel()"
      />
      <UButton
        v-if="!opened && cameras.length" :disabled="!!moment" icon="i-lucide-cctv" color="neutral" variant="ghost" class="rounded-xl"
        aria-label="Pokaż kamery" title="Kamery" @click="openCamera(cameras[0]?.id)"
      />
      <UButton
        v-if="!opened && hasPresence" :disabled="!!moment" icon="i-lucide-flame" :color="heat ? 'primary' : 'neutral'" variant="ghost" class="rounded-xl" :loading="heatLoading && !heat"
        :aria-label="heat ? 'Ukryj mapę ciepła' : 'Mapa ciepła: gdzie najczęściej ktoś się pojawia'" :aria-pressed="!!heat" title="Mapa ciepła" @click="heat ? coolDown() : showHeat()"
      />
    </template>
  </HouseScene>
  <Transition enter-active-class="transition duration-500" leave-active-class="transition duration-300" enter-from-class="opacity-0 max-lg:translate-y-8 lg:translate-x-8" leave-to-class="opacity-0 max-lg:translate-y-8 lg:translate-x-8">
    <DetailsPanel
      v-if="opened && details" ref="panel" :details="details" :device="opened" :devices="menuDevices" :hour="hour" :loading="loading"
      @close="closeDetails" @open="openDetails" @pick="picked = $event"
    />
  </Transition>
  <Transition enter-active-class="transition duration-500" leave-active-class="transition duration-300" enter-from-class="opacity-0 max-lg:translate-y-8 lg:translate-x-8" leave-to-class="opacity-0 max-lg:translate-y-8 lg:translate-x-8">
    <RoomPanel
      v-if="entered && !opened && !camera && !item" :id="entered.id" ref="roomPanel" :name="entered.name" :rooms="nearby" :devices="(!moment && menus[entered.id]) || (rooms[entered.id] ?? [])"
      :about="`${entered.level === 'ground' ? 'Parter' : 'Piętro'}, ${entered.area.toLocaleString('pl')} m²`"
      :plan="plan" :marked="marked" @mode="toggleMode()" @turn="turnLook" @tilt="tiltLook()"
      @leave="room = null" @open="room = $event" @toggle="toggle" @act="act" @more="host?.showMore($event)" @item="showItem($event.id, entered!.id)"
    />
  </Transition>
  <Transition enter-active-class="transition duration-500" leave-active-class="transition duration-300" enter-from-class="opacity-0 max-lg:translate-y-8 lg:translate-x-8" leave-to-class="opacity-0 max-lg:translate-y-8 lg:translate-x-8">
    <ItemPanel v-if="item && !opened && !camera" :key="item.id" ref="itemPanel" :item="item" :about="itemPlace" @close="closeItem()" @toggle="toggle" @act="act" @more="host?.showMore($event)" />
  </Transition>
  <Transition enter-active-class="transition duration-500" leave-active-class="transition duration-300" enter-from-class="opacity-0 max-lg:translate-y-8 lg:translate-x-8" leave-to-class="opacity-0 max-lg:translate-y-8 lg:translate-x-8">
    <CameraPanel v-if="camera" :id="camera" v-model:wide="cameraWide" :cameras="cameras" @close="camera = null" @open="openCamera" />
  </Transition>
  <div v-if="missed && !moment && !ringing && !camera && !opened && !room && !resting" class="fixed left-4 bottom-36 lg:left-8 lg:bottom-14 z-20 glass flex items-center gap-1 rounded-2xl p-1.5 text-sm font-medium text-white">
    <button type="button" class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-1.5 hover:bg-white/10" @click="seeMissed()">
      <img v-if="missed.photo" :src="missed.photo" alt="" class="size-11 rounded-lg object-cover">
      <UIcon v-else name="i-lucide-bell" class="size-5 text-amber-400" />{{ missedText }}
    </button>
    <UButton icon="i-lucide-x" color="neutral" variant="ghost" aria-label="Ukryj nieodebrany dzwonek" @click="dismiss()" />
  </div>
  <Transition enter-active-class="transition duration-300" leave-active-class="transition duration-200" enter-from-class="opacity-0 scale-95" leave-to-class="opacity-0 scale-95">
    <DoorbellPanel
      v-if="ringing" :at="ringing.at" :silent="ringing.silent" :quiet-to="ringing.quietTo" :blocked="blocked" :camera="intercom" :gate="gateForGuest"
      :wicket="wicket?.operable === undefined ? undefined : { operable: wicket.operable, open: wicket.open }"
      @close="hangUp()" @mute="answer()" @wicket="letIn('wicket')" @gate="letIn('gate')"
    />
  </Transition>
  <p v-if="failed" role="alert" class="absolute top-16 inset-x-0 z-50 mx-auto w-fit rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white">{{ failed }}</p>
  <Transition enter-active-class="transition duration-500" leave-active-class="transition duration-300" enter-from-class="opacity-0 -translate-y-4" leave-to-class="opacity-0 -translate-y-4">
    <div v-if="alerts.length && built && !moment && !opened && !room && !camera && !ringing && !resting" role="status" class="absolute inset-x-0 z-20 flex flex-col items-center gap-2 pointer-events-none max-lg:bottom-20 lg:top-5">
      <button
        v-for="one in alerts" :key="one.device" type="button" class="pointer-events-auto glass flex cursor-pointer items-center gap-2.5 rounded-full px-4 py-2 text-sm font-medium text-white ring-1 ring-red-500/60"
        @click="openDetails(one.device)"
      >
        <span class="relative flex size-2.5"><span class="absolute inset-0 animate-ping rounded-full bg-red-500 motion-reduce:hidden" /><span class="relative size-2.5 rounded-full bg-red-500" /></span>
        {{ one.text }}
      </button>
    </div>
  </Transition>
  <p v-if="heatProblem" role="alert" class="absolute top-16 inset-x-0 z-50 mx-auto w-fit rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white">{{ heatProblem }}</p>
  <p v-if="travelProblem" role="alert" class="absolute top-16 inset-x-0 z-50 mx-auto w-fit rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white">{{ travelProblem }}</p>
  <div v-if="built && !opened && !room && !camera" class="absolute bottom-3 lg:bottom-5 inset-x-0 z-20 flex flex-col lg:flex-row items-center lg:items-end justify-center gap-2 pointer-events-none">
    <Transition
      enter-active-class="transition-all duration-600 ease-[cubic-bezier(0.22,1,0.36,1)]" leave-active-class="transition-all duration-400 ease-in-out"
      enter-from-class="opacity-0 lg:w-0! lg:px-0! lg:-mr-2 max-lg:translate-y-8 max-lg:scale-95" leave-to-class="opacity-0 lg:w-0! lg:px-0! lg:-mr-2 max-lg:translate-y-8 max-lg:scale-95"
    >
      <TimeBar v-if="past" :past="past" :at="pastAt" :playing="playing" :place="info?.coord ?? undefined" @seek="seek" @play="playPast" @pause="pausePast" @leave="comeBack" />
    </Transition>
    <Transition
      enter-active-class="transition-all duration-600 ease-[cubic-bezier(0.22,1,0.36,1)]" leave-active-class="transition-all duration-400 ease-in-out"
      enter-from-class="opacity-0 lg:w-0! lg:px-0! lg:-mr-2 max-lg:translate-y-8 max-lg:scale-95" leave-to-class="opacity-0 lg:w-0! lg:px-0! lg:-mr-2 max-lg:translate-y-8 max-lg:scale-95"
    >
      <HeatBar v-if="heat" :span="heatSpan" :loading="heatLoading" @pick="warmUp" @leave="coolDown" />
    </Transition>
    <div role="group" aria-label="Widok domu" class="pointer-events-auto glass flex gap-1 rounded-3xl p-2">
      <UButton
        v-for="one in VIEWS" :key="one.key" class="rounded-2xl px-3 py-2 whitespace-nowrap sm:px-4" :icon="one.icon" :color="view === one.key ? 'primary' : 'neutral'" :variant="view === one.key ? 'solid' : 'ghost'"
        :aria-pressed="view === one.key" @click="view = one.key"
      >
        {{ one.label }}
      </UButton>
    </div>
  </div>
  <FrameRate v-if="config.fps && !resting && !moment" class="fixed left-2 lg:bottom-2 z-20" :class="room || opened || camera ? 'max-lg:top-16' : heat || alerts.length ? 'max-lg:hidden' : 'max-lg:bottom-20'" />
  <SceneControls
    v-if="testing && state && !opened && !room && !camera && !moment" v-model="choice" :current="currentChoice(state, season)" :season="season" :snow="snowLies" :temperature="weatherText?.temperature" :time="sky.at"
    class="house-conditions absolute top-4 -right-1 sm:-right-5 z-20" @play="play" @ring="onRing(true)" />
</template>
