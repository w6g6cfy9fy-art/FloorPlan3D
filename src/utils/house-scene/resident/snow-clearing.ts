import * as THREE from "three"
import { GROUNDS } from "../building/plan"
import { DRIVE_START, DRIVEWAY, HOUSE_X, edgeZ } from "../constants"
import { box, mat, mesh, type Stage } from "../stage"
import type { Chore } from "../types"
import type { Plants } from "../world/plants"
import type { SeasonLook } from "../world/season"
import { shaftPoint, turnTo, type Outing, type Spot } from "./moves"
import type { Person } from "./person"
import type { YardMemory } from "./yard"

export const LANES = [HOUSE_X - 0.25, HOUSE_X + 0.25] as const
const PATH_FROM = 2.86
const PATH_TO = edgeZ(HOUSE_X)
const BLADE_REACH = 0.46
const PASS = 7
const TOSS_GAP = 0.6
interface SnowCover { chore: Chore; left: number[]; depth: number; lanes: { strip: Strip; outward: boolean }[]; from: number }
interface Strip { mesh: THREE.Mesh; lay: (near: (x: number) => number, far: (x: number) => number, depth: number) => void }
const SNOW_HEIGHT = 0.06
const SLOPE = 0.035

const WIDE = DRIVEWAY[1] - DRIVEWAY[0]
export const DRIVE_X = GROUNDS.own.drive ? [0.14, 0.378, 0.616, 0.854].map((share) => DRIVEWAY[0] + WIDE * share) : [-4.16, -3.46, -2.76, -2.06]
export const DRIVE_END = GROUNDS.own.drive ? DRIVE_X.map((x) => edgeZ(x) - 0.83) : [5.25, 5.6, 5.85, 6.05]
const DRIVE_FROM = DRIVE_START + 0.02
const DRIVE_FREE = DRIVE_START + 2.76
export const PLOWABLE = GROUNDS.own.drive && (WIDE > 2.7 && Math.min(...DRIVE_END) > DRIVE_FREE + 1.4)
export const SHOVELABLE = !GROUNDS.last && GROUNDS.exit === HOUSE_X

export const covered = ({ left, depth }: SnowCover) => depth > 0.95 && Math.max(...left) > 0.3

export const TOSS_SECONDS = 2.7

const BLOWER_REACH = 0.55
export const PARKED: Spot = GROUNDS.own.drive ? [DRIVEWAY[0] + 0.39, DRIVE_START - 1.09] : [-4.18, -0.35]

const BANK_X = DRIVEWAY[0] - 0.38

const SHOVEL_POSES = {
  carry: [0.56, 0.17, -0.95, 0.08, 0, 0, 0],
  push: [0.53, 0.16, -0.52, 0.42, 0, 0.35, 0],
  dig: [0.59, 0.27, -0.64, 0.6, 0, 1, 0],
  lift: [0.6, 0.2, -1.08, 0.14, 0.16, 0.5, 0],
  over: [0.61, 0.2, -1.2, 0.12, -0.68, 0.25, 0],
  dump: [0.64, 0.22, -1.22, 0.16, -0.74, 0.3, 1.9],
} as const
type ShovelPose = keyof typeof SHOVEL_POSES
const TOSS_KEYS: [number, ShovelPose][] = [[0, "push"], [0.4, "dig"], [0.95, "lift"], [1.35, "over"], [1.6, "dump"], [1.75, "dump"], [2.1, "over"], [TOSS_SECONDS, "push"]]
const RELEASE = 1.48

export type SnowClearing = ReturnType<typeof createSnowClearing>
export function createSnowClearing(stage: Stage, parts: { yard: YardMemory; season: SeasonLook; plants: Plants; person: Person }) {
  const { world, options } = stage
  const { doneAt } = parts.yard
  const { snowMaterial, snowy } = parts.season
  const { barkMaterial } = parts.plants
  const { person, torso, legs, arms, reachFor } = parts.person

  const plowing = { bankSize: snowy && doneAt.plow ? 1 : 0, blowing: 0 }
  const swing = new THREE.Group()
  person.add(swing)
  const shovel = new THREE.Group()
  shovel.visible = false
  swing.add(shovel)
  mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.63, 8), barkMaterial, shovel, 0, -0.215, 0)
  mesh(box(0.11, 0.022, 0.022), mat(0x20262e), shovel, 0, 0.1, 0)
  const blade = new THREE.Group()
  blade.position.set(0, -0.58, 0)
  blade.rotation.x = 0.5
  shovel.add(blade)
  {
    const profile = new THREE.CatmullRomCurve3(([[0.062, -0.075], [0.032, -0.035], [0.012, 0.015], [0.003, 0.08], [0.004, 0.18]] as const)
      .map(([y, z]) => new THREE.Vector3(0, y, z)))
    const sheet = new THREE.PlaneGeometry(1, 1, 12, 14)
    const at = sheet.getAttribute("position")
    for (let i = 0; i < at.count; i++) {
      const across = at.getX(i) * 2
      const point = profile.getPoint(at.getY(i) + 0.5)
      at.setXYZ(i, across * 0.19, point.y + 0.022 * across ** 4, point.z)
    }
    sheet.computeVertexNormals()
    mesh(sheet, mat(0xdc2626, { roughness: 0.4, side: THREE.DoubleSide }), blade)
  }
  const scoop = new THREE.Group()
  scoop.position.set(0, 0.015, 0.1)
  blade.add(scoop)
  for (const [x, y, z, size] of [[0, 0.02, 0, 0.1], [-0.1, 0.01, 0.02, 0.075], [0.1, 0.012, -0.01, 0.08], [0.05, 0.05, 0.03, 0.06], [-0.05, 0.045, -0.02, 0.065], [0.15, 0, 0.04, 0.045], [-0.15, 0, 0, 0.05]] as const) {
    mesh(new THREE.IcosahedronGeometry(size, 1), snowMaterial, scoop, x, y, z).rotation.set(x * 9, size * 30, z * 9)
  }

  const createStrip = (x0: number, x1: number, soft: { left: boolean; right: boolean }): Strip => {
    const geometry = new THREE.BoxGeometry(1, 1, 1, 8, 1, 1)
    const unit = Float32Array.from(geometry.getAttribute("position").array, (one) => one + 0.5)
    const at = geometry.getAttribute("position")
    const layer = mesh(geometry, snowMaterial, world)
    layer.visible = false
    let laid = ""
    return {
      mesh: layer,
      lay(near, far, depth) {
        layer.visible = snowy && depth > 0.02 && far(x0) - near(x0) > 0.02
        const key = [near(x0), far(x0), depth].map((one) => one.toFixed(3)).join()
        if (!layer.visible || key === laid) return
        laid = key
        for (let i = 0; i < at.count; i++) {
          const [u, top, v] = [unit[i * 3]!, unit[i * 3 + 1]!, unit[i * 3 + 2]!]
          const slope = top * SLOPE * depth
          const x = THREE.MathUtils.clamp(THREE.MathUtils.lerp(x0, x1, u), x0 + (soft.left ? slope : 0), x1 - (soft.right ? slope : 0))
          at.setXYZ(i, x, 0.05 + top * SNOW_HEIGHT * depth, THREE.MathUtils.lerp(near(x) + slope, far(x) - slope, v))
        }
        at.needsUpdate = true
        geometry.computeVertexNormals()
        geometry.computeBoundingSphere()
      },
    }
  }
  const snowCover = (chore: Chore, [left, right]: readonly [number, number], from: number, outward: boolean[]): SnowCover => {
    const width = (right - left) / outward.length
    return {
      chore, from, depth: snowy ? 1 : 0, left: outward.map(() => 1),
      lanes: outward.map((way, i) => ({
        strip: createStrip(left + width * i, left + width * (i + 1), { left: !i, right: i === outward.length - 1 }), outward: way,
      })),
    }
  }
  const pathSnow = snowCover("shovel", [HOUSE_X - 0.5, HOUSE_X + 0.5], PATH_FROM, [true, false])
  const driveSnow = snowCover("plow", DRIVEWAY, DRIVE_FREE, DRIVE_X.map((_, i) => i % 2 === 0))
  const carSnow = createStrip(...DRIVEWAY, { left: true, right: true })
  const covers = SHOVELABLE ? [pathSnow, driveSnow] : [driveSnow]
  for (const cover of covers) {
    const clearedAt = doneAt[cover.chore]
    if (!snowy || !clearedAt) continue
    cover.depth = THREE.MathUtils.clamp(((options.yard?.snowedAt ?? 0) - clearedAt) / 10_800_000, 0, 1)
    if (!cover.depth) cover.left.fill(0)
  }

  const TOSSES: Spot[] = [
    ...Array.from({ length: PASS }, (_, i): Spot => [LANES[0], 3.04 + i * TOSS_GAP]),
    ...Array.from({ length: PASS }, (_, i): Spot => [LANES[1], 3.28 + (PASS - 1 - i) * TOSS_GAP]),
  ]

  const heapGeometry = new THREE.SphereGeometry(1, 28, 18)
  {
    const at = heapGeometry.getAttribute("position")
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)]
      const bump = 1 + 0.13 * Math.sin(x * 5 + 1) * Math.cos(z * 4.3) + 0.08 * Math.sin(x * 7 + z * 9)
      at.setXYZ(i, x * bump, y * bump, z * bump)
    }
    heapGeometry.computeVertexNormals()
  }
  const pileSize = TOSSES.map((): number => (snowy && SHOVELABLE && doneAt.shovel ? 1 : 0))
  const piles = TOSSES.map(([x, z]) => {
    const left = x === LANES[0]
    const pile = mesh(heapGeometry, snowMaterial, world, HOUSE_X + (left ? -0.7 : 0.73), 0.02, left ? Math.min(z + 0.5, 6.55) : Math.max(z - 0.5, 3.1))
    pile.rotation.y = z > 3 ? 0 : Math.PI
    pile.visible = false
    return pile
  })
  const clods = Array.from({ length: 22 }, (_, i) => {
    const clod = mesh(new THREE.IcosahedronGeometry(i < 7 ? 0.05 : 0.02, 1), snowMaterial, world)
    clod.visible = false
    return clod
  })
  const thrownFrom = new THREE.Vector3()
  function laySnow() {
    for (const { lanes, left, depth, from } of covers) {
      lanes.forEach(({ strip, outward }, i) => {
        const share = left[i]!
        const cut = (x: number) => THREE.MathUtils.lerp(from, edgeZ(x), outward ? 1 - share : share)
        if (outward) strip.lay(cut, edgeZ, depth)
        else strip.lay(() => from, cut, depth)
      })
    }
    const driveLeft = driveSnow.left.reduce((sum, one) => sum + one, 0) / driveSnow.left.length
    carSnow.lay(() => DRIVE_FROM, () => DRIVE_FREE + 2 * SLOPE * driveSnow.depth, driveSnow.depth * driveLeft)
    driveBank.forEach((pile, i) => {
      const size = plowing.bankSize * (1 - (i % 2) * 0.2)
      pile.visible = size > 0.01
      if (pile.visible) pile.scale.set(0.24 * size, 0.2 * size, 0.42 * size)
    })
    piles.forEach((pile, i) => {
      const size = pileSize[i]!
      pile.visible = size > 0.01
      if (pile.visible) pile.scale.set(0.16 * size, 0.12 * size, 0.29 * size)
    })
  }

  const blower = new THREE.Group()
  blower.visible = false
  world.add(blower)
  const blowerRed = mat(0xdc2626, { roughness: 0.35, clearcoat: 0.6 })
  const blowerDark = mat(0x20262e, { roughness: 0.6 })
  mesh(box(0.58, 0.02, 0.2), blowerRed, blower, 0, 0.27, 0.47)
  mesh(box(0.58, 0.24, 0.02), blowerRed, blower, 0, 0.16, 0.38)
  for (const side of [-1, 1]) mesh(box(0.02, 0.24, 0.2), blowerRed, blower, side * 0.28, 0.16, 0.47)
  const auger = new THREE.Group()
  auger.position.set(0, 0.15, 0.48)
  blower.add(auger)
  mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 10), blowerDark, auger).rotation.z = Math.PI / 2
  for (let i = 0; i < 9; i++) {
    const fin = new THREE.Group()
    fin.position.x = -0.24 + i * 0.06
    fin.rotation.x = i * 0.9
    auger.add(fin)
    mesh(box(0.014, 0.17, 0.05), mat(0xf59e0b, { roughness: 0.5 }), fin).rotation.y = 0.5
  }
  mesh(box(0.26, 0.17, 0.22), blowerDark, blower, 0, 0.24, 0.26)
  mesh(box(0.2, 0.04, 0.16), blowerRed, blower, 0, 0.34, 0.26)
  for (const side of [-1, 1]) {
    mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 24), mat(0x15181c, { roughness: 0.9 }), blower, side * 0.17, 0.09, 0.24).rotation.z = Math.PI / 2
    const bar = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.36, 8), blowerDark, blower, side * 0.1, 0.42, 0.2)
    bar.rotation.x = -0.55
  }
  mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 8), blowerDark, blower, 0, 0.57, 0.11).rotation.z = Math.PI / 2
  const chute = new THREE.Group()
  chute.position.set(0, 0.27, 0.44)
  blower.add(chute)
  mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.2, 14), blowerRed, chute, 0, 0.1, 0)
  mesh(box(0.08, 0.03, 0.12), blowerRed, chute, 0, 0.21, 0.04).rotation.x = -0.4
  const plume = Array.from({ length: 26 }, () => {
    const flake = mesh(new THREE.SphereGeometry(0.035, 8, 6), snowMaterial, world)
    flake.visible = false
    return flake
  })

  const driveBank = [3.65, 4, 4.3, 4.6, 4.85, 5.15].map((far) => {
    const z = GROUNDS.own.drive ? Math.min(far + DRIVE_START - 0.74, edgeZ(BANK_X) - 0.4) : far
    const pile = mesh(heapGeometry, snowMaterial, world, BANK_X, 0.02, z)
    pile.rotation.y = (z * 10) % 2 < 1 ? 0 : Math.PI
    pile.visible = false
    return pile
  })

  function clearPath(route: Outing, distance: number, since: number | null, z: number, dt: number) {
    const { clamp, smoothstep, lerp } = THREE.MathUtils
    const tosses = route.pauses
    const lane = distance < tosses[PASS - 1]!.at + 0.01 ? 0 : 1
    const start = route.lengths[lane ? PASS + 3 : 1]!
    const end = tosses[lane ? 2 * PASS - 1 : PASS - 1]!.at
    const working = distance >= start && distance <= end + 0.01
    const down = smoothstep(distance, start - 0.25, start) * (1 - smoothstep(distance, end, end + 0.25))
    let pose = SHOVEL_POSES.carry.map((value, i) => lerp(value, SHOVEL_POSES.push[i]!, down))
    let load = 0
    if (lane && distance < start) {
      const turned = smoothstep(distance, start - 0.5, start)
      const ahead = (route.stops[PASS + 3]!.at[1] - BLADE_REACH - PATH_FROM) / (PATH_TO - PATH_FROM)
      pathSnow.left[1] = Math.min(pathSnow.left[1]!, lerp(1, ahead, turned))
    }
    if (working) {
      const cleared = lane ? z - BLADE_REACH - PATH_FROM : PATH_TO - z - BLADE_REACH
      pathSnow.left[lane] = Math.min(pathSnow.left[lane]!, clamp(cleared / (PATH_TO - PATH_FROM), 0, 1))
      const next = tosses.findIndex((one) => one.at >= distance - 0.01)
      const from = next % PASS ? tosses[next - 1]!.at : start
      load = 0.35 + 0.65 * clamp((distance - from) / (tosses[next]!.at - from), 0, 1)
      if (since !== null) {
        const k = clamp(TOSS_KEYS.findIndex(([at]) => at > since), 1, TOSS_KEYS.length - 1)
        const [[fromAt, before], [toAt, after]] = [TOSS_KEYS[k - 1]!, TOSS_KEYS[k]!]
        const t = clamp((since - fromAt) / (toAt - fromAt), 0, 1)
        const eased = t * t * (3 - 2 * t)
        pose = SHOVEL_POSES[before].map((value, i) => lerp(value, SHOVEL_POSES[after][i]!, eased))
        turnTo(person, lane ? Math.PI : 0, dt)
      }
    }
    const [height, out, angle, lean, twist, crouch, roll] = pose as [number, number, number, number, number, number, number]
    torso.rotation.set(lean, twist * 0.75, 0)
    swing.rotation.y = twist
    shovel.visible = person.visible
    shovel.position.set(0, height - 0.05 * crouch, out)
    shovel.rotation.set(angle, roll, 0)
    if (since !== null) {
      const planted = smoothstep(since, 0, 0.25) * (1 - smoothstep(since, TOSS_SECONDS - 0.3, TOSS_SECONDS))
      legs.forEach(({ hip, knee }, i) => {
        hip.rotation.x = planted * (i ? 0.22 - 0.35 * crouch : -0.3 - 0.35 * crouch)
        knee.rotation.x = planted * (0.12 + 0.75 * crouch)
      })
      person.position.y -= planted * (0.012 + 0.045 * crouch)
    }
    person.updateWorldMatrix(true, true)
    arms.forEach((arm, i) => {
      reachFor(arm, person.worldToLocal(shovel.localToWorld(shaftPoint.set(0, i ? 0.1 : -0.12, 0))))
    })

    if (since !== null && since < RELEASE) world.worldToLocal(scoop.getWorldPosition(thrownFrom))
    const flight = since === null ? 0 : (since - RELEASE) / 0.45
    if (since !== null && flight > 0) {
      load = 0.35 * smoothstep(since, TOSS_SECONDS - 0.2, TOSS_SECONDS)
      const next = tosses.findIndex((one) => one.at >= distance - 0.01)
      const pile = piles[next]!.position
      clods.forEach((clod, i) => {
        const t = clamp(flight * 1.15 - (i % 7) * 0.02 - (i < 7 ? 0 : 0.08), 0, 1)
        clod.visible = t > 0 && t < 1
        const spread = Math.sin(i * 2.4) * 0.1 * t
        clod.position.set(
          lerp(thrownFrom.x, pile.x, t) + Math.cos(i * 1.7) * 0.07,
          lerp(thrownFrom.y, 0.1, t * t) + Math.sin(t * Math.PI) * (i % 5) * 0.015,
          lerp(thrownFrom.z, pile.z, t) + Math.sin(i * 2.4) * 0.05 + spread,
        )
        clod.rotation.set(t * 5 + i, t * 3, 0)
      })
      pileSize[next] = Math.max(pileSize[next]!, smoothstep(flight, 0.5, 1.3))
    }
    scoop.visible = load > 0.05
    scoop.scale.set(0.6 + 0.4 * load, load, 0.5 + 0.5 * load)
  }

  function plowDrive(route: Outing, distance: number, z: number, dt: number) {
    const { clamp, lerp } = THREE.MathUtils
    const { lengths, pauses } = route
    if (distance < pauses[0]!.at || distance > pauses[1]!.at) return
    blower.position.set(person.position.x, 0.05, person.position.z)
    blower.rotation.y = person.rotation.y
    torso.rotation.x = 0.16
    person.updateWorldMatrix(true, true)
    arms.forEach((arm, i) => reachFor(arm, shaftPoint.set(i ? 0.1 : -0.1, 0.55, 0.11)))
    const FIRST = 4
    const { from, left } = driveSnow
    for (let i = 0; i < left.length; i++) {
      const [turn, start, end] = [lengths[FIRST + 2 * i - 1]!, lengths[FIRST + 2 * i]!, lengths[FIRST + 2 * i + 1]!]
      if (distance < turn) break
      const outward = i % 2 === 0
      const entry = route.stops[FIRST + 2 * i]!.at[1]
      const at = distance < start ? entry : distance < end ? z : route.stops[FIRST + 2 * i + 1]!.at[1]
      const to = outward ? DRIVE_END[i]! + BLOWER_REACH : edgeZ(DRIVE_X[i]!)
      const reached = outward ? at + BLOWER_REACH - from : to - at + BLOWER_REACH
      const share = distance < start ? (distance - turn) / (start - turn) : 1
      left[i] = Math.min(left[i]!, clamp(1 - Math.max(reached, 0) * share / (to - from), 0, 1))
    }
    const [begin, finish] = [lengths[FIRST]!, lengths[FIRST + 7]!]
    if (distance < begin || distance > finish) return
    plowing.bankSize = Math.max(plowing.bankSize, (distance - begin) / (finish - begin))
    plowing.blowing += dt
    auger.rotation.x = plowing.blowing * 14
    chute.rotation.y = -Math.PI / 2 - blower.rotation.y
    const facing = blower.rotation.y
    const [mouthX, mouthZ] = [blower.position.x + Math.sin(facing) * 0.44, blower.position.z + Math.cos(facing) * 0.44]
    plume.forEach((flake, i) => {
      const t = (plowing.blowing * 1.3 + i / plume.length) % 1
      const spread = Math.sin(i * 2.4) * t
      flake.visible = plowing.blowing > i / plume.length / 1.3
      flake.position.set(
        lerp(mouthX - 0.08, BANK_X + spread * 0.12, t),
        lerp(0.52, 0.1, t) + Math.sin(t * Math.PI) * (0.45 + Math.cos(i * 1.7) * 0.1),
        mouthZ + spread * 0.22,
      )
      flake.scale.setScalar(0.6 + t * 0.7)
    })
  }

  function buryAgain(chore: Chore) {
    if (chore === "shovel") pileSize.fill(0)
    if (chore === "plow") plowing.bankSize = plowing.blowing = 0
    const cover = covers.find((one) => one.chore === chore)
    if (!cover) return
    cover.depth = 1
    cover.left.fill(1)
  }

  return { swing, TOSSES, shovel, clods, covers, piles, driveBank, laySnow, blower, plume, plowDrive, clearPath, buryAgain }
}
