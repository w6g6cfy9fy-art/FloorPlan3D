import * as THREE from "three"
import { createAnimation } from "./animation"
import { createFestive } from "./building/festive-lights"
import { createCut } from "./building/cut"
import { createDrivewayGate } from "./building/driveway-gate"
import { createBins } from "./building/bins"
import { createWicket } from "./building/wicket"
import { createHome } from "./building/home"
import { createRooms } from "./building/rooms"
import { createLamps } from "./building/lamps"
import { createWindows } from "./building/windows"
import { LITE } from "./lite"
import { createVoidBlur } from "./building/void-blur"
import { createControls } from "./controls"
import { createBattery } from "./devices/battery"
import { createPowerBox } from "./devices/power-box"
import { createCables } from "./devices/cables"
import { createCar } from "./devices/car"
import { createDayBars } from "./devices/day-bars"
import { createDefrost } from "./devices/defrost"
import { createGateway } from "./devices/gateway"
import { createHeatPump } from "./devices/heat-pump"
import { createSeptic } from "./devices/septic"
import { createWater } from "./devices/water"
import { createWeatherStation } from "./devices/weather-station"
import { createInverter } from "./devices/inverter"
import { createIntro } from "./intro"
import { createLabels } from "./labels"
import { createCampfire } from "./resident/campfire"
import { createCarCable } from "./resident/car-cable"
import { createChores } from "./resident/chores"
import { createDog } from "./resident/dog"
import { createHousehold, WORKERS } from "./resident/household"
import { createMowing } from "./resident/mowing"
import { createPerson } from "./resident/person"
import { createRaking } from "./resident/raking"
import { createSnowClearing } from "./resident/snow-clearing"
import { createSnowman } from "./resident/snowman"
import { createSparkler } from "./resident/sparkler"
import { createUmbrella } from "./resident/umbrella"
import { createYardMemory } from "./resident/yard"
import { createBirds } from "./sky/birds"
import { createHorizon } from "./sky/dusk-and-storm"
import { createFireworks } from "./sky/fireworks"
import { SMOKE_RATE, createMist } from "./sky/mist"
import { createMoon } from "./sky/moon-and-stars"
import { createRainfall } from "./sky/rainfall"
import { createHeaven } from "./sky/heaven"
import { createSun } from "./sky/sun-and-clouds"
import { DURATION, createTimeline, type ProgressKey } from "./timeline"
import { createLawn } from "./world/lawn"
import { createLeaves } from "./world/leaves"
import { createPlants } from "./world/plants"
import { createSeasonLook } from "./world/season"
import { CAR_MOVED, INTRO_SECONDS, LOGO_SHARE } from "./constants"
import { createSharpness } from "./sharpness"
import { createStage } from "./stage"
import { lookKey } from "./rest"
import type { HouseScene, SceneOptions, SceneState } from "./types"

export type { Chore, Covered, DayRow, Household, HouseScene, HouseView, Presence, RoomDevice, SceneLabel, SceneLive, SceneOptions, SceneState, SceneWeather, SceneWind, Yard } from "./types"

const SETTLE_SECONDS = { fresh: 15, change: 5, gate: 15 }
const SLOW_SECONDS = 2
const WAKE_SECONDS = 0.5

export function createHouseScene(
  canvas: HTMLCanvasElement,
  frame: HTMLElement,
  initial: SceneState,
  options: SceneOptions,
): HouseScene {
  const stage = createStage(canvas, frame, initial, options)
  const { shared, renderer, scene, camera } = stage

  const season = createSeasonLook(stage)
  const yard = createYardMemory(stage)
  const heaven = createHeaven(stage)
  const timeline = createTimeline(stage, { heaven })
  const lawn = createLawn(stage, { yard, season })
  const plants = createPlants(stage, { season, lawn })
  const windows = createWindows(stage)
  const leaves = createLeaves(stage, { season, plants })
  const home = createHome(stage, { season, windows })
  const cut = createCut(stage, { home })
  const rooms = createRooms(stage, { home, cut, windows })
  const car = createCar(stage)
  const heatPump = createHeatPump(stage, { season })
  const weatherStation = createWeatherStation(stage, { season })
  const septic = createSeptic(stage, { season })
  const water = createWater(stage)
  const drivewayGate = createDrivewayGate(stage)
  const wicket = createWicket(stage, { walkers: () => residents })
  const bins = createBins(stage)
  const lamps = createLamps(stage, { season, windows })
  const festive = createFestive(stage, { plants, home })

  const before = new Set(stage.world.children)
  const person = createPerson(stage, WORKERS)
  const household = createHousehold(stage, { car, drivewayGate, wicket })
  const dog = createDog(stage, { season, person })
  const campfire = createCampfire(stage, { season, plants, person })
  const snowClearing = createSnowClearing(stage, { yard, season, plants, person })
  const birds = createBirds(stage, { season })
  const mowing = createMowing(stage, { lawn, person })
  const umbrella = createUmbrella(stage, { person, snowClearing })
  const snowman = createSnowman(stage, { yard, season, plants, person })
  const raking = createRaking(stage, { yard, season, leaves, person, snowClearing })
  const carCable = createCarCable(stage, { person })
  const sparkler = createSparkler(stage, { person })
  const chores = createChores(stage, {
    yard, season, lawn, home, household, person, dog, campfire, snowClearing, mowing, umbrella, snowman, raking, car, carCable,
    sparkler, timeline,
  })
  const residents = stage.world.children.filter((one) => !before.has(one))

  const mist = createMist(stage)
  const defrost = createDefrost(stage, { heatPump, smokeTexture: mist.smokeTexture })
  const inverter = createInverter(stage, { home })
  const gateway = createGateway(stage, { inverter })
  const battery = createBattery(stage, { inverter })
  const powerBox = createPowerBox(stage, { season })
  const cables = createCables(stage, { car })
  const dayBars = createDayBars(stage)

  const sun = createSun(stage)
  const rainfall = createRainfall(stage, { lawn })
  const moon = createMoon(stage)
  const horizon = createHorizon(stage)
  const fireworks = createFireworks(stage, { sun })

  const controls = createControls(stage, { festive, rooms }, renderStill)
  const animation = createAnimation(stage, {
    lawn, plants, windows, leaves, home, cut, rooms, car, heatPump, defrost, septic, water, weatherStation, drivewayGate, wicket, bins, lamps, festive, person, household, campfire, birds, chores,
    mist, inverter, gateway, battery, powerBox, cables, dayBars, sun, rainfall, moon, horizon, fireworks, timeline, heaven,
    controls, residents,
  })
  const intro = createIntro(stage, { lawn, home, cut, festive, moon })
  const labels = createLabels(stage, { controls })

  let started = false
  let resting = false
  let busyUntil = 0
  let speed = 1
  let startedAt = 0
  let minute: ReturnType<typeof setInterval> | undefined
  let prepared = false

  let last = performance.now()
  const sharpness = createSharpness(lawn.coarse)

  const voidBlur = createVoidBlur(stage)
  function draw(dt = 1) {
    controls.placeCamera()
    renderer.render(scene, camera)
    if (shared.state.view === "upper" && !shared.state.room) voidBlur.blur()
    rooms.placeButtons()
    labels.placeLabels(Math.min(1, dt * 5))
  }
  const density = (mode?: "still") => Math.min(window.devicePixelRatio, LITE ? 1 : 2, Math.sqrt(sharpness.pixels(mode) / Math.max(canvas.clientWidth * canvas.clientHeight, 1)))
  function keepSmooth(gap: number) {
    const moved = controls.moved()
    if (shared.intro < 1) return
    sharpness.watch(gap, last / 1000, moved, controls.drag.x !== null, canvas.clientWidth * canvas.clientHeight * Math.min(window.devicePixelRatio, 2) ** 2)
    const wanted = density()
    if (Math.abs(wanted / renderer.getPixelRatio() - 1) > 0.03) renderer.setPixelRatio(wanted)
  }
  function tick(now: number) {
    const gap = (now - last) / 1000
    last = now
    const real = Math.min(gap, 0.05)
    speed = THREE.MathUtils.clamp(speed + (calm() ? -real / SLOW_SECONDS : real / WAKE_SECONDS), 0, 1)
    const dt = real * speed
    step(dt, gap)
    draw(dt)
    if (frozen()) runLoop()
  }
  function step(dt: number, gap: number) {
    shared.elapsed += dt
    heaven.move(dt)
    const goal = timeline.targets()
    if (shared.intro < 1) intro.stepIntro(dt)
    else for (const k of Object.keys(timeline.progress) as ProgressKey[]) {
      const most = dt / (DURATION[k] ?? 0.9)
      timeline.progress[k] += THREE.MathUtils.clamp(goal[k] - timeline.progress[k], -most, most)
    }
    if (controls.drag.x === null) {
      shared.yaw += controls.drag.velocity
      controls.drag.velocity *= 0.93
    }
    mist.chimneySmoke.age = timeline.progress.lit > 0.8 ? mist.chimneySmoke.age + dt : 0
    controls.easeView(dt)
    if (!resting) keepSmooth(gap)
    animation.apply(shared.elapsed)
  }
  function renderStill() {
    heaven.move(Infinity)
    Object.assign(timeline.progress, timeline.targets())
    labels.measured.at = -Infinity
    controls.easeView(10)
    mist.chimneySmoke.age = shared.state.lit ? 1 / SMOKE_RATE : 0
    animation.apply(0)
    draw()
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setPixelRatio(density())
    renderer.setSize(w, h, false)
    const outer = canvas.getBoundingClientRect()
    const inner = frame.getBoundingClientRect()
    if (!inner.width || !inner.height) return
    const height = Math.min(inner.height, inner.width * 0.8)
    const top = inner.top + (inner.height - height) / 2
    const middle = inner.left + inner.width / 2
    sun.skyEdges.left = (outer.left - middle) / (height / 2)
    sun.skyEdges.right = (outer.right - middle) / (height / 2)
    intro.morphUniforms.uSize.value = (height * renderer.getPixelRatio() * LOGO_SHARE / intro.LOGO_GRID) * 1.5
    Object.assign(controls.layout, { width: inner.width, height, left: outer.left - inner.left, top: outer.top - top, w, h })
    controls.aimCamera()
    if (options.reducedMotion) renderStill()
    else if (prepared) draw()
  }
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)
  resizeObserver.observe(frame)
  resize()

  let builtTimer: ReturnType<typeof setTimeout> | undefined
  let onScreen = false
  let running = false
  const calm = () => resting && shared.intro === 1 && !shared.state.fireworks && !household.active() && !drivewayGate.gateRiding() && !wicket.wicketMoving() && performance.now() > busyUntil
  const frozen = () => calm() && speed === 0
  function refresh() {
    if (running || !onScreen || shared.disposed) return
    heaven.move(Infinity)
    Object.assign(timeline.progress, timeline.targets())
    animation.apply(shared.elapsed)
    draw()
  }
  function enliven(seconds: number) {
    busyUntil = Math.max(busyUntil, performance.now() + seconds * 1000)
    if (!running) runLoop()
  }
  function rest(on: boolean) {
    if (on === resting || options.reducedMotion) return
    resting = on
    clearInterval(minute)
    busyUntil = 0
    if (!on) speed = 1
    if (on) {
      renderer.setPixelRatio(density("still"))
      minute = setInterval(refresh, 60_000)
      busyUntil = startedAt + SETTLE_SECONDS.fresh * 1000
    }
    runLoop()
  }
  function runLoop() {
    if (options.reducedMotion || !started) return
    last = performance.now()
    running = onScreen && !frozen()
    renderer.setAnimationLoop(running ? tick : null)
  }
  const visibility = new IntersectionObserver((entries) => {
    onScreen = !!entries.at(-1)?.isIntersecting
    runLoop()
  })
  visibility.observe(canvas)

  async function prepare() {
    if (options.reducedMotion) return
    animation.apply(0)
    if (shared.intro < 1) await intro.buildMorph().catch((e) => console.warn("Nie udało się przygotować animacji logo", e))
    if (shared.disposed) return
    await renderer.compileAsync(scene, camera)
    if (shared.disposed) return
    draw()
    if (intro.particles.points) intro.particles.points.visible = false
    prepared = true
    draw()
  }

  return {
    ready: prepare(),
    placeButtons: rooms.placeButtons,
    moveButton: rooms.moveButton,
    start(onBuilt) {
      started = true
      startedAt = performance.now()
      if (intro.particles.points) intro.particles.points.visible = true
      builtTimer = setTimeout(onBuilt, shared.intro === 1 ? 0 : INTRO_SECONDS * 1000)
      runLoop()
    },
    update(next) {
      const justPlugged = !CAR_MOVED && !next.past && !shared.state.past && !!next.carPlugged && !shared.state.carPlugged && timeline.progress.car > 0.98
      if (justPlugged && !options.reducedMotion && shared.intro === 1 && timeline.progress.lit > 0.99 && !shared.doing && household.anyoneHome()) chores.resident.wanted = "plug"
      const before = shared.state
      shared.state = next
      if (resting && lookKey(before) !== lookKey(next)) enliven(lookKey(before, true) === lookKey(next, true) ? SETTLE_SECONDS.change : SETTLE_SECONDS.gate)
      moon.drawMoon(next.moonPhase ?? 0.5)
      if (options.reducedMotion) renderStill()
    },
    busy: () => household.active(),
    zoomBy: (factor) => controls.zoomAt(factor),
    focus: controls.focus,
    camera: controls.placed,
    aim(camera) {
      controls.take(camera)
      if (options.reducedMotion) renderStill()
      else if (resting) enliven(SETTLE_SECONDS.change)
    },
    goHome() {
      if (controls.goHome() && resting) enliven(SETTLE_SECONDS.change)
    },
    swing: controls.swing,
    rest,
    play(chore) {
      if (options.reducedMotion) return
      shared.doing = null
      chores.resident.wanted = chore
      snowClearing.buryAgain(chore)
    },
    dispose() {
      shared.disposed = true
      clearTimeout(builtTimer)
      clearInterval(minute)
      renderer.setAnimationLoop(null)
      visibility.disconnect()
      resizeObserver.disconnect()
      controls.release()
      rooms.release()
      home.disposeMirrors()
      animation.disposeShadows()
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Line) o.geometry.dispose()
        const m = (o as THREE.Mesh).material
        for (const one of Array.isArray(m) ? m : m ? [m] : []) one.dispose()
      })
      stage.textures.forEach((t) => t.dispose())
      stage.environment.dispose()
      stage.glowTexture.dispose()
      voidBlur.dispose()
      renderer.dispose()
    },
  }
}
