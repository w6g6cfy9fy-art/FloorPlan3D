import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { WORLD_SCALE } from "../constants"
import type { Stage } from "../stage"
import type { HouseView } from "../types"
import type { Home } from "./home"
import { CM, H, HIGHEST, LEVELS, wx, wy, wz } from "./plan"
import { CUT } from "./solids"

const OPEN = HIGHEST + 60
const WHOLE = { outside: OPEN, ground: H.ceiling - 1, upper: H.upperCeiling + 15 } as const
const SECONDS = 1.1

export type Cut = ReturnType<typeof createCut>
export function createCut(stage: Stage, parts: { home: Home }) {
  const { world, shared, options } = stage
  const { sections } = parts.home

  const heightOf = (view: HouseView = "outside") => (view === "outside" ? OPEN : CUT[view])
  const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 100)
  const wholePlane = plane.clone()
  const now = { height: heightOf(shared.state.view), whole: WHOLE[shared.state.view ?? "outside"] as number }

  const caps = LEVELS.filter((level) => sections[level].length).map((level) => {
    const tone = new THREE.Color()
    const geometry = mergeGeometries(sections[level].map(({ rect: [x0, x1, z0, z1], color }) => {
      const flat = new THREE.PlaneGeometry((x1 - x0) * CM, (z1 - z0) * CM).rotateX(-Math.PI / 2).translate((wx(x0) + wx(x1)) / 2, 0, (wz(z0) + wz(z1)) / 2)
      tone.setHex(color)
      return flat.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: 4 }, () => tone.toArray()).flat(), 3))
    }))!
    const cap = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }))
    cap.receiveShadow = true
    cap.visible = false
    world.add(cap)
    return { level, cap }
  })

  function moveCut(dt: number) {
    const { view = "outside", room } = shared.state
    const goal = room && shared.indoors > 0.97 && !shared.hopping ? OPEN : heightOf(view)
    const quick = room || shared.indoors ? 2.5 : 1
    const step = options.reducedMotion ? Infinity : dt * quick * (OPEN - CUT.ground) / SECONDS
    const before = now.height
    now.height += THREE.MathUtils.clamp(goal - now.height, -step, step)
    now.whole += THREE.MathUtils.clamp((goal === OPEN ? OPEN : WHOLE[view]) - now.whole, -step, step)
    const settled = view === "outside" ? 0 : 1 - Math.min(Math.abs(CUT[view] - now.height) / 60, 1)
    shared.cutSettled = settled > 0.99
    for (const [one, height] of [[plane, now.height], [wholePlane, now.whole]] as const) one.constant = height >= OPEN ? 100 : wy(height) * WORLD_SCALE + world.position.y
    for (const { level, cap } of caps) {
      cap.visible = view === level && settled > 0
      cap.position.y = wy(now.height + 0.3)
    }
    return now.height !== before
  }

  return { plane, wholePlane, moveCut }
}
