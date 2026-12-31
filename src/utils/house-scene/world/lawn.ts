import * as THREE from "three"
import { LIBRARY } from "../building/items"
import { CM, ENTRY_STEP, FOOTPRINT, GROUNDS, H, ITEMS, PATIO, PATIO_TOP, PLAIN_PATIO, placed, TERRACES, wx, wy, wz } from "../building/plan"
import { LITE } from "../lite"
import { BUSHES, CAR_SIZE, CAR_X, CAR_Z, DRIVE_START, DRIVEWAY, edgeZ, GATE_POSTS, gateZ, HOUSE_X, ISLAND_RADIUS, ISLAND_Z, SEDAN_X, SEDAN_Z, STATION, TREES, WICKET, WIDER } from "../constants"
import { SEPTIC } from "../devices/septic"
import type { YardMemory } from "../resident/yard"
import { worldUV } from "../building/solids"
import { fuse } from "../fuse"
import { box, mat, mesh, type Stage } from "../stage"
import { mowingMap, mowingRoute, type Obstacle } from "./lawn-mowing"
import type { SeasonLook } from "./season"

const PAVED = [
  ...[...FOOTPRINT, ...PATIO, ...(ENTRY_STEP ? [ENTRY_STEP] : [])].map(([x0, x1, z0, z1]) => [wx(x0!), wx(x1!), wz(z0!), wz(z1!)] as const),
  ...(GROUNDS.last ? [...GROUNDS.path, [GROUNDS.last[0], GROUNDS.last[1], GROUNDS.last[2], 8] as const] : []),
  ...(GROUNDS.own.drive ? [[DRIVEWAY[0] - 0.02, DRIVEWAY[1] + 0.02, DRIVE_START, 8] as const] : []),
]
const LAWN_OBSTACLES: readonly Obstacle[] = [
  ...TREES.map(([x, z]): Obstacle => [x, z, 0.22]), ...BUSHES,
  ...ITEMS.filter(({ room }) => !room).map(({ item, at: [x, z] }): Obstacle => [wx(x), wz(z), (Math.max(...(LIBRARY[item]?.size.slice(0, 2) ?? [60])) / 2) * CM]),
  [5.25 + WIDER, -0.05, 0.75], ...GROUNDS.lamps.filter(([x]) => GROUNDS.last || x > HOUSE_X).map(([x, z]): Obstacle => [x, z, 0.1]),
  ...(GROUNDS.own.drive ? [...(placed("suv") ? [[CAR_X, CAR_Z]] : []), ...(placed("sedan") ? [[SEDAN_X, SEDAN_Z]] : [])].flatMap(([x, z]) => [-1, 0, 1].map((k): Obstacle => [x!, z! + (k * CAR_SIZE[1]) / 3, 0.55])) : []),
  ...(placed("station") ? [[...STATION, 0.38] as const] : []), ...(placed("septic") ? [[SEPTIC.x, SEPTIC.z, SEPTIC.radius + 0.05] as const] : []), ...[...GATE_POSTS, ...WICKET].map((x): Obstacle => [x, gateZ(x), 0.08]),
]

const inSeptic = (x: number, z: number) => placed("septic") && Math.hypot(x - SEPTIC.x, z - SEPTIC.z) < SEPTIC.radius

const DRY = 0xb8bcc2

export const evenSides = (shader: { fragmentShader: string }) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <normal_fragment_begin>",
    "#include <normal_fragment_begin>\nnormal = normalize(vNormal);",
  )
}

function paving(left: number, right: number, from: number, thick: number) {
  const shape = new THREE.Shape().moveTo(left, -from).lineTo(right, -from)
  for (let i = 0; i <= 12; i++) {
    const x = THREE.MathUtils.lerp(right, left, i / 12)
    shape.lineTo(x, -edgeZ(x))
  }
  return new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).rotateX(-Math.PI / 2)
}

const FIELDS = 6

export type Lawn = ReturnType<typeof createLawn>
export function createLawn(stage: Stage, parts: { yard: YardMemory; season: SeasonLook }) {
  const { texture, world, plasterBump, woodMap } = stage
  const { lasts, ageOf } = parts.yard
  const { look, snowy, season } = parts.season

  const lawnMap = texture(512, [1, 1], (g, s) => {
    g.fillStyle = look.lawn[0]
    g.fillRect(0, 0, s, s)
    for (let i = 0; i < 500; i++) {
      const x = Math.random() * s
      const y = Math.random() * s
      const radius = 10 + Math.random() * 30
      const spot = g.createRadialGradient(x, y, 0, x, y, radius)
      spot.addColorStop(0, look.lawn[Math.random() > 0.5 ? 1 : 2]!)
      spot.addColorStop(1, snowy ? "rgba(223,232,241,0)" : "rgba(0,0,0,0)")
      g.fillStyle = spot
      g.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    }
  })
  const lawn = mesh(new THREE.CylinderGeometry(ISLAND_RADIUS, ISLAND_RADIUS - 0.05, 0.28, 96), new THREE.MeshLambertMaterial({ map: lawnMap }), world, 0, -0.14, ISLAND_Z)
  lawn.castShadow = false
  mesh(new THREE.CylinderGeometry(ISLAND_RADIUS - 0.05, ISLAND_RADIUS - 0.25, 0.5, 96), mat(0x4a3527, { roughness: 1, bumpMap: plasterBump, bumpScale: 4 }), world, 0, -0.52, ISLAND_Z)
  mesh(new THREE.CylinderGeometry(ISLAND_RADIUS - 0.25, ISLAND_RADIUS - 0.4, 0.1, 96), mat(0x1f2937, { metalness: 0.8, roughness: 0.3 }), world, 0, -0.82, ISLAND_Z)

  const slabs = texture(512, [1, 1], (g, s) => {
    g.fillStyle = "#b4b5b5"
    g.fillRect(0, 0, s, s)
    for (let i = 0; i < 500; i++) {
      g.fillStyle = `rgba(${i % 2 ? "255,255,255" : "70,74,80"},0.05)`
      g.fillRect(Math.random() * s, Math.random() * s, 40 + Math.random() * 160, 1 + Math.random() * 3)
    }
    g.fillStyle = "rgba(50,54,60,0.7)"
    g.fillRect(0, 0, s, 4)
    g.fillRect(0, 0, 4, s)
  })
  const stone = mat(0xffffff, { map: slabs, roughness: 0.9, bumpMap: plasterBump, bumpScale: 1 })
  const terrace = new THREE.Group()
  world.add(terrace)
  const boards = mat(0x8a7a68, { map: woodMap, roughness: 0.8 })
  for (const [rect, top, floor] of [...PLAIN_PATIO.map((one) => [one, PATIO_TOP, "paving"] as const), ...TERRACES.map(({ over, floor }) => [over, PATIO_TOP, floor] as const), ...(ENTRY_STEP ? [[ENTRY_STEP, -17, "paving"] as const] : [])]) {
    const [x0, x1, z0, z1] = rect
    const slab = new THREE.BoxGeometry(wx(x1) - wx(x0), wy(top) - wy(H.terrain), wz(z1) - wz(z0))
      .translate((wx(x0) + wx(x1)) / 2, wy(top) / 2, (wz(z0) + wz(z1)) / 2)
    mesh(worldUV(slab, floor === "deck" ? 120 : 56), floor === "deck" ? boards : stone, terrace)
  }
  fuse(terrace)
  const slabStone = mat(0xc3c7cc, { bumpMap: plasterBump, bumpScale: 1.5 })
  for (const one of GROUNDS.path) {
    if (one === GROUNDS.last) mesh(paving(one[0], one[1], one[2], 0.07), slabStone, world, 0, -0.005, 0)
    else mesh(box(one[1] - one[0], 0.07, one[3] - one[2]), slabStone, world, (one[0] + one[1]) / 2, 0.03 - 0.002 * GROUNDS.path.indexOf(one), (one[2] + one[3]) / 2)
  }

  if (GROUNDS.own.drive) mesh(paving(...DRIVEWAY, DRIVE_START, 0.06), mat(snowy ? DRY : look.paving, { bumpMap: plasterBump, bumpScale: 1.5 }), world, 0, -0.01, 0)

  const coarse = matchMedia("(pointer: coarse)").matches
  const wind = { value: 0 }
  const fields: { grass: THREE.InstancedMesh; all: number }[] = []
  const mowRoute = season === "summer" ? mowingRoute(LAWN_OBSTACLES) : []
  const mowMap = mowRoute.length ? mowingMap(mowRoute) : null
  const mown = { value: mowMap && lasts("mow") ? mowMap.length + 1 : 0 }
  const regrown = { value: Math.min(ageOf("mow"), 1) }

  {
    const LEVELS = 4
    const positions: number[] = []
    const colors: number[] = []
    const normals: number[] = []
    const indices: number[] = []
    for (let l = 0; l <= LEVELS; l++) {
      const h = l / LEVELS
      const half = 0.013 * (1 - h ** 1.6)
      const light = 0.35 + h * 0.65
      for (const side of [-1, 1]) {
        positions.push(side * half, h, h * h * 0.4)
        colors.push(light * (0.9 + h * 0.15), light, light * 0.75)
        normals.push(side * 0.25, 1, 0.15)
      }
      if (l < LEVELS) {
        const i = l * 2
        indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
      }
    }
    const blade = new THREE.BufferGeometry()
    blade.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
    blade.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3))
    blade.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3))
    blade.setIndex(indices)

    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
    material.onBeforeCompile = (shader) => {
      evenSides(shader)
      shader.uniforms.uWind = wind
      shader.vertexShader = `uniform float uWind;\n${shader.vertexShader}`.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float gust = sin(uWind * 1.6 + instanceMatrix[3].x * 1.3 + instanceMatrix[3].z * 0.9)
          + 0.4 * sin(uWind * 3.7 + instanceMatrix[3].x * 4.0);
        transformed.z += gust * 0.16 * position.y * position.y;`,
      )
      if (!mowMap) return
      shader.uniforms.uMown = mown
      shader.uniforms.uRegrown = regrown
      shader.vertexShader = `uniform float uMown;\nuniform float uRegrown;\nattribute vec2 mowAt;\n${shader.vertexShader}`.replace(
        "transformed.z += gust",
        `if (mowAt.x < uMown) {
          transformed.yz *= mix(0.45, 1.0, uRegrown);
          vColor.rgb *= mix(mowAt.y > 0.0 ? 1.35 : 1.08, 1.0, uRegrown);
        }
        transformed.z += gust`,
      )
    }

    const count = LITE ? 0 : Math.round((coarse ? 30000 : 75000) * look.grassShare)
    const blades: { matrix: THREE.Matrix4; color: THREE.Color; mow: [number, number] }[][] = Array.from({ length: FIELDS ** 2 }, () => [])
    const fieldOf = (at: number) => THREE.MathUtils.clamp(Math.floor((at / ISLAND_RADIUS + 1) / 2 * FIELDS), 0, FIELDS - 1)
    const dummy = new THREE.Object3D()
    const tone = new THREE.Color()
    for (let i = 0; i < count;) {
      const angle = Math.random() * Math.PI * 2
      const radius = Math.sqrt(Math.random()) * (ISLAND_RADIUS - 0.04)
      const x = Math.cos(angle) * radius
      const z = ISLAND_Z + Math.sin(angle) * radius
      if (PAVED.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1) || inSeptic(x, z)) continue
      const patch = Math.sin(x * 1.7 + 1) * Math.cos(z * 1.4) + 0.5 * Math.sin(x * 4.1 + z * 3.3)
      dummy.position.set(x, -0.01, z)
      dummy.rotation.set((Math.random() - 0.5) * 0.5, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.5)
      const height = (0.15 + Math.random() * 0.1 + patch * 0.025) * look.grassHeight
      dummy.scale.set(0.8 + Math.random() * 0.5, height, height)
      dummy.updateMatrix()
      blades[fieldOf(x) + FIELDS * fieldOf(z - ISLAND_Z)]!.push({
        matrix: dummy.matrix.clone(),
        color: new THREE.Color().setHSL(look.grass[0] + patch * 0.012 + Math.random() * 0.035, look.grass[1] + Math.random() * 0.1, look.grass[2] + patch * 0.018 + Math.random() * 0.06),
        mow: mowMap ? [Math.min(mowMap.whenAt(x, z), 1e6), mowMap.wayAt(x, z)] : [0, 0],
      })
      i++
    }
    for (const field of blades) {
      if (LITE || !field.length) continue
      const shape = new THREE.BufferGeometry().setIndex(blade.index)
      for (const [name, attribute] of Object.entries(blade.attributes)) shape.setAttribute(name, attribute)
      if (mowMap) shape.setAttribute("mowAt", new THREE.InstancedBufferAttribute(Float32Array.from(field.flatMap(({ mow }) => mow)), 2))
      const grass = new THREE.InstancedMesh(shape, material, field.length)
      field.forEach(({ matrix, color }, i) => {
        grass.setMatrixAt(i, matrix)
        grass.setColorAt(i, color)
      })
      grass.receiveShadow = true
      world.add(grass)
      fields.push({ grass, all: field.length })
    }

    if (look.flowers && !LITE) {
      const petal = new THREE.SphereGeometry(0.026, 8, 6)
      const petalMaterial = mat(0xffffff, { roughness: 0.6 })
      const flowers = new THREE.InstancedMesh(petal, petalMaterial, look.flowers)
      const cutAt = mowMap && new Float32Array(look.flowers)
      if (cutAt) {
        petalMaterial.onBeforeCompile = (shader) => {
          shader.uniforms.uMown = mown
          shader.uniforms.uRegrown = regrown
          shader.vertexShader = `uniform float uMown;\nuniform float uRegrown;\nattribute float cutAt;\n${shader.vertexShader}`.replace(
            "#include <begin_vertex>", "#include <begin_vertex>\nif (cutAt < uMown) transformed *= smoothstep(0.4, 1.0, uRegrown);",
          )
        }
      }
      for (let i = 0; i < look.flowers;) {
        const angle = Math.random() * Math.PI * 2
        const radius = Math.sqrt(Math.random()) * (ISLAND_RADIUS - 0.3)
        const x = Math.cos(angle) * radius
        const z = ISLAND_Z + Math.sin(angle) * radius
        if (PAVED.some(([x0, x1, z0, z1]) => x > x0 - 0.05 && x < x1 + 0.05 && z > z0 - 0.05 && z < z1 + 0.05) || inSeptic(x, z)) continue
        dummy.position.set(x, 0.17 + Math.random() * 0.06, z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(1, 0.6, 1)
        dummy.updateMatrix()
        flowers.setMatrixAt(i, dummy.matrix)
        if (cutAt) cutAt[i] = Math.min(mowMap!.whenAt(x, z), 1e6)
        flowers.setColorAt(i, tone.set(look.petals[i % look.petals.length]!))
        i++
      }
      if (cutAt) petal.setAttribute("cutAt", new THREE.InstancedBufferAttribute(cutAt, 1))
      world.add(flowers)
    }
  }

  const thinGrass = (indoors: number) => {
    for (const { grass, all } of fields) grass.count = Math.ceil(all * (indoors > 0.97 ? 0.5 : 1))
  }
  return { thinGrass, wind, coarse, mowMap, mown, mowRoute, regrown }
}
