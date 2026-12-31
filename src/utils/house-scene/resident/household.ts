import * as THREE from "three"
import { GROUNDS, HOUSE, placed } from "../building/plan"
import { CAR_X, CAR_Z, HOUSE_X, SEDAN_X, SEDAN_Z } from "../constants"
import { DRIVE_OUT, type Car, type CarKey } from "../devices/car"
import type { DrivewayGate } from "../building/driveway-gate"
import type { Wicket } from "../building/wicket"
import type { Stage } from "../stage"
import type { Household } from "../types"
import { along, planOuting, there, turnTo, type Outing, type Spot } from "./moves"
import { LITE } from "../lite"
import { DEFAULT_PEOPLE, peopleOf, rolesOf } from "../house/people"
import { createPerson } from "./person"

const PEOPLE = peopleOf(HOUSE)
const { adults, kids } = rolesOf(PEOPLE)
export const WORKERS = adults.length ? adults : DEFAULT_PEOPLE.slice(0, 1)
const ADULTS = adults.map(({ id }) => id)
const CARS: Record<string, CarKey> = { adult_1: "sedan", adult_2: "suv" }
const OWN: Record<string, CarKey> = Object.fromEntries(ADULTS.filter((id) => CARS[id]).map((id) => [id, CARS[id]!]))
for (const key of ["sedan", "suv"] as const) {
  const driver = ADULTS.find((id) => !OWN[id])
  if (driver && !Object.values(OWN).includes(key)) OWN[driver] = key
}
const EVERYONE: Household = { people: {}, sedan: true, suv: true }

const SETTLE_SECONDS = 1.5
const WALK_SPEED = 0.85
const ORDER = [...adults.slice(1), ...kids, ...adults.slice(0, 1)]
const APART_SECONDS = 0.9

const MOVED = GROUNDS.own.drive || !!HOUSE.outside.places?.suv || !!HOUSE.outside.places?.sedan
function toCar([x, z]: Spot, [otherX, otherZ]: Spot): Spot[] {
  const side = Math.sign(HOUSE_X - x) || 1
  const beside = x + side * 0.635
  const between = Math.abs(otherZ - z) < 2 && (otherX - x) * side > 0 && (HOUSE_X - otherX) * side > 0
  return between ? [[otherX + side * 0.7, 2.6], [otherX + side * 0.55, otherZ + 1.5], [beside, otherZ + 1.5], [beside, z + 0.14]] : [[x + side * 0.85, Math.min(z + 0.3, 2.6)], [beside, z - 0.06]]
}
const ROUTES: Record<CarKey | "foot", Outing> = {
  suv: planOuting(MOVED ? there([HOUSE_X, 0.2], [HOUSE_X, 2.45], ...toCar([CAR_X, CAR_Z], [SEDAN_X, SEDAN_Z])) : there([HOUSE_X, 0.2], [HOUSE_X, 2.45], [-1.4, 2.45], [-1.62, 2.1]), null),
  sedan: planOuting(MOVED ? there([HOUSE_X, 0.2], [HOUSE_X, 2.45], ...toCar([SEDAN_X, SEDAN_Z], [CAR_X, CAR_Z])) : there([HOUSE_X, 0.2], [HOUSE_X, 2.5], [-1.45, 2.95], [-1.75, 3.62], [-2.7, 3.7], [-2.85, 3.3], [-2.85, 2.3]), null),
  foot: planOuting(there(...GROUNDS.route), null),
}

export type HouseholdMoves = ReturnType<typeof createHousehold>
export function createHousehold(stage: Stage, { car, drivewayGate, wicket }: { car: Car; drivewayGate: DrivewayGate; wicket: Wicket }) {
  const { shared, options } = stage
  const { gone } = car

  const members = ORDER.map((spec, i) => {
    const who = spec.id
    const rig = createPerson(stage, [spec])
    rig.person.visible = false
    return {
      who, rig, kid: kids.includes(spec), order: i, home: true,
      at: 0, away: false, ride: "foot" as CarKey | "foot", wait: 0,
    }
  })
  type Member = (typeof members)[number]
  const of = (who: string) => members.find((one) => one.who === who)!
  const kid = members.find((one) => one.who === [...kids].sort((a, b) => b.age - a.age).find(({ age }) => age < 14)?.id)

  function wanted(): Household {
    const now = shared.state.household ?? EVERYONE
    return { people: Object.fromEntries(PEOPLE.flatMap(({ id }) => (id in now.people ? [[id, now.people[id]!]] : ADULTS.includes(id) ? [[id, true]] : []))), sedan: placed("sedan") && now.sedan, suv: placed("suv") && (now.suv || !!shared.state.carPlugged) }
  }
  let goal = wanted()
  let news = ""
  let settle = 0
  let fresh = true
  const anyoneHome = () => ADULTS.some((id) => goal.people[id])
  const follows = (who: string) => !(who in goal.people)
  const homeOf = (who: string) => goal.people[who] ?? anyoneHome()

  function rideOf({ who, home }: Member, moving: (key: CarKey) => boolean): CarKey | "foot" {
    const drivers = follows(who) ? ADULTS.filter((one) => goal.people[one] === home && !(home ? !of(one).away : of(one).away)) : [who]
    return [...drivers.flatMap((one) => OWN[one] ?? []), "suv" as const, "sedan" as const].find(moving) ?? "foot"
  }
  function adopt() {
    goal = wanted()
    for (const one of members) one.home = homeOf(one.who)
    for (const one of members) {
      if (one.home && one.away) {
        const coming = (key: CarKey) => goal[key] && gone[key] > 0
        if (one.ride !== "foot" && goal[one.ride] && one.wait > 0) continue
        one.ride = rideOf(one, coming)
        one.wait = 0.4 + one.order * APART_SECONDS
      } else if (!one.home && !one.away && !one.at) {
        one.ride = rideOf(one, (key) => !goal[key] && gone[key] === 0)
        one.wait = one.order * APART_SECONDS
      }
    }
  }
  function place() {
    goal = wanted()
    for (const key of ["sedan", "suv"] as const) gone[key] = goal[key] ? 0 : DRIVE_OUT
    for (const one of members) {
      one.home = homeOf(one.who)
      one.away = !one.home
      one.at = one.wait = 0
      one.rig.person.visible = false
    }
    settle = 0
    news = JSON.stringify(goal)
  }

  function drive(key: CarKey, dt: number, blocked: boolean) {
    const target = goal[key] ? 0 : DRIVE_OUT
    if (gone[key] === target) return
    if (target && members.some((one) => !one.home && !one.away && one.ride === key)) return
    if (blocked) gone[key] = target
    else if (drivewayGate.gateAt() < 0.98) return
    const step = dt * Math.min(1.7, 0.18 + 1.15 * Math.sqrt(gone[key]))
    gone[key] += THREE.MathUtils.clamp(target - gone[key], -step, step)
  }
  function walk(one: Member, dt: number) {
    const { person, walkPose } = one.rig
    const route = ROUTES[one.ride]
    if (one.home === !one.away && !one.at) {
      person.visible = false
      return
    }
    if (one.home && one.away) {
      if (one.ride !== "foot" && gone[one.ride] > 0) return
      one.wait -= dt
      if (one.wait > 0) return
      if (one.ride === "foot" && wicket.wicketAt() < 0.95) return
      one.away = false
      one.at = route.length
      person.rotation.y = one.ride === "foot" ? Math.PI : Math.PI / 2
    } else if (!one.home && !one.away) {
      if (!one.at) one.wait -= dt
      if (one.wait > 0) return
    } else if (one.away) return
    one.at = THREE.MathUtils.clamp(one.at + (one.home ? -1 : 1) * dt * WALK_SPEED, 0, route.length)
    if (!one.home && one.at === route.length) {
      one.away = true
      one.at = one.wait = 0
      person.visible = false
      return
    }
    const [x, z] = along(route, one.at)
    const [aheadX, aheadZ] = along(route, one.at + (one.home ? -0.05 : 0.05))
    person.visible = !LITE && one.at > 0.05
    person.position.set(x, 0, z)
    if (Math.hypot(aheadX - x, aheadZ - z) > 0.01) turnTo(person, Math.atan2(aheadX - x, aheadZ - z), dt)
    person.scale.setScalar(THREE.MathUtils.clamp((route.length - one.at) / 0.22, 0.01, 1))
    walkPose(one.at * (one.kid ? 17 : 8.5), 1)
  }

  function moveHousehold(dt: number, leap = false) {
    const now = JSON.stringify(wanted())
    if (leap || fresh || shared.intro < 1 || options.reducedMotion) {
      fresh = false
      place()
      return 0
    }
    if (now !== news) {
      news = now
      settle = SETTLE_SECONDS
    } else if (settle > 0) {
      settle -= dt
      if (settle <= 0) adopt()
    }
    const blocked = shared.doing === "plow" || shared.doing === "mow"
    for (const one of members) walk(one, dt)
    for (const key of ["sedan", "suv"] as const) drive(key, dt, blocked)
    return Math.max(0, ...members.map((one) => (one.rig.person.visible || (!one.home && !one.away && one.wait < 0.6) ? 1 - THREE.MathUtils.smoothstep(one.at, 1, 1.6) : 0)))
  }

  function hidden() {
    const rig = createPerson(stage, DEFAULT_PEOPLE.slice(-1))
    rig.person.visible = false
    return rig
  }
  const arrivingOnFoot = () => members.some((one) => one.home && one.away && one.ride === "foot")
  const driving = () => (["sedan", "suv"] as const).some((key) => gone[key] !== (goal[key] ? 0 : DRIVE_OUT))
  const inside = (who: string) => {
    const { home, away, at } = of(who)
    return home && !away && !at
  }
  return {
    arrivingOnFoot,
    driving,
    moveHousehold, members,
    kid: kid?.rig ?? hidden(),
    kidInside: () => !!kid && inside(kid.who),
    driverOf: (key: CarKey) => ADULTS.find((id) => OWN[id] === key),
    adultsInside: () => ADULTS.filter(inside),
    anyoneHome,
    active: () => settle > 0 || driving() || members.some((one) => one.home === one.away || one.at > 0),
    parked: (key: CarKey) => gone[key] === 0,
  }
}
