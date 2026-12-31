import * as THREE from "three"
import { mat, mesh } from "../stage"
import { CM, H, HAS_UPPER, HOUSE, WALLS_BOX, under, wx, wy, wz } from "./plan"
import { worldUV } from "./solids"

type Look = { material: THREE.Material; tile?: number }
const BOARD = 16
const GAP = 1

/** Elewacja ścian parteru: warstwa styropianu, która tworzy wnękę (z deskami) albo ramę wokół całej ściany. */
export function buildFacade(parent: THREE.Object3D, plaster: Look) {
  const ground = HOUSE.levels.find(({ id }) => id === "ground")
  for (const wall of ground?.walls ?? []) {
    const { niche, frame } = wall
    if (!niche && !frame) continue
    const alongX = wall.from[1] === wall.to[1]
    const i = alongX ? 0 : 1
    const line = wall.from[alongX ? 1 : 0]
    const [lo, hi] = alongX ? [WALLS_BOX[2], WALLS_BOX[3]] : [WALLS_BOX[0], WALLS_BOX[1]]
    const side = line > (lo + hi) / 2 ? 1 : -1
    const face = line + side * wall.thick / 2
    const a = Math.min(wall.from[i], wall.to[i]) - wall.thick / 2
    const b = Math.max(wall.from[i], wall.to[i]) + wall.thick / 2

    const top = (u: number) => {
      const at = Math.min(b - wall.thick / 2, Math.max(a + wall.thick / 2, u))
      const roof = alongX ? under(at, line) : under(line, at)
      return Number.isFinite(roof) ? roof : HAS_UPPER ? H.upperCeiling : H.ceiling
    }
    /** Pas od u0 do u1, od `bottom` do spodu dachu, wysunięty przed lico o `from`..`to` cm. */
    const band = (u0: number, u1: number, bottom: (u: number) => number, from: number, to: number, { material, tile = 100 }: Look) => {
      if (u1 - u0 < 1) return
      const count = Math.max(1, Math.ceil((u1 - u0) / 10))
      const us = Array.from({ length: count + 1 }, (_, n) => u0 + (u1 - u0) * n / count)
      const at = alongX ? wx : wz
      const points = [
        ...us.map((u) => new THREE.Vector2(at(u), wy(Math.max(0, Math.min(bottom(u), top(u)))))),
        ...[...us].reverse().map((u) => new THREE.Vector2(at(u), wy(top(u)))),
      ]
      const [w0, w1] = [face + side * from, face + side * to].sort((x, y) => x - y)
      const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(points), { depth: (w1! - w0!) * CM, bevelEnabled: false })
      if (alongX) geometry.translate(0, 0, wz(w0!))
      else geometry.rotateY(-Math.PI / 2).translate(wx(w1!), 0, 0)
      mesh(worldUV(geometry, tile), material, parent)
    }
    const board = (u0: number, u1: number, low: number, high: number, from: number, to: number, material: THREE.Material) => {
      const [w0, w1] = [face + side * from, face + side * to].sort((x, y) => x - y)
      const [x0, x1, z0, z1] = alongX ? [u0, u1, w0!, w1!] : [w0!, w1!, u0, u1]
      mesh(new THREE.BoxGeometry((x1 - x0) * CM, (high - low) * CM, (z1 - z0) * CM), material, parent, (wx(x0) + wx(x1)) / 2, (wy(low) + wy(high)) / 2, (wz(z0) + wz(z1)) / 2)
    }

    if (frame) {
      const { width, depth } = frame
      band(a - depth, a + width, () => 0, 0, depth, plaster)
      band(b - width, b + depth, () => 0, 0, depth, plaster)
      band(a + width, b - width, (u) => top(u) - width, 0, depth, plaster)
    }

    const dir = Math.sign(wall.to[i] - wall.from[i])
    const holes = HOUSE.levels.flatMap((level) => (level.id === "ground" ? level.openings : [])).filter((one) => one.wall === wall.id).map((one) => {
      const [u0, u1] = [wall.from[i] + dir * one.at, wall.from[i] + dir * (one.at + one.width)].sort((x, y) => x - y)
      return { u0: u0!, u1: u1!, low: one.low ?? 0, high: one.high ?? 230 }
    }).sort((x, y) => x.u0 - y.u0)
    if (!niche || !holes.length) continue

    const start = holes[0]!.u0
    const end = Math.max(...holes.map((one) => one.u1))
    const high = Math.max(...holes.map((one) => one.high))
    band(a, start, () => 0, 0, niche.depth, plaster)
    band(end, b, () => 0, 0, niche.depth, plaster)
    band(start, end, () => high, 0, niche.depth, plaster)

    const color = new THREE.Color(niche.color ?? "#35363a").getHex()
    const planks = mat(color, { roughness: 0.6 })
    const groove = mat(0x141517, { roughness: 0.9 })
    for (let low = 0; low < high; low += BOARD) {
      const upto = Math.min(high, low + BOARD)
      let u = start
      const cuts = holes.filter((one) => one.low < upto && one.high > low)
      for (const cut of [...cuts, { u0: end, u1: end }]) {
        if (cut.u0 - u > 1) {
          board(u, cut.u0, low, upto, 0, 1, groove)
          board(u, cut.u0, low, upto - GAP, 1, Math.min(4, niche.depth), planks)
        }
        u = Math.max(u, cut.u1)
      }
    }
  }
}
