import * as THREE from "three"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { WORLD_SCALE } from "./constants"
import { LITE } from "./lite"
import type { Chore, SceneOptions, SceneState } from "./types"

const GHOST_OPACITY = 0.16

type MatOptions = THREE.MeshPhysicalMaterialParameters

export const mat = (color: number, extra: MatOptions = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.75, ...extra })

export function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material)
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}

export const box = (w: number, h: number, d: number) =>
  new RoundedBoxGeometry(w, h, d, 3, Math.min(0.045, Math.min(w, h, d) * 0.3))

const speckle = (g: CanvasRenderingContext2D, s: number, count: number, from: number, to: number) => {
  for (let i = 0; i < count; i++) {
    const v = Math.round(from + Math.random() * (to - from))
    g.fillStyle = `rgba(${v},${v},${v},0.35)`
    g.fillRect(Math.random() * s, Math.random() * s, 2, 2)
  }
}

export function ghostable(group: THREE.Object3D) {
  const materials: THREE.MeshPhysicalMaterial[] = []
  const meshes: THREE.Mesh[] = []
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    meshes.push(o)
    materials.push(o.material as THREE.MeshPhysicalMaterial)
  })
  return (p: number) => {
    const solid = p > 0.98
    for (const m of materials) {
      if (m.transparent === solid) {
        m.transparent = !solid
        m.needsUpdate = true
      }
      m.opacity = solid ? 1 : THREE.MathUtils.lerp(GHOST_OPACITY, 1, p)
      m.depthWrite = p > 0.5
    }
    for (const m of meshes) m.castShadow = p > 0.5
  }
}

export function fadeOut(gradient: CanvasGradient, rgb: string, strength: number, power: number) {
  for (let i = 0; i <= 12; i++) gradient.addColorStop(i / 12, `rgba(${rgb},${(strength * (1 - i / 12) ** power).toFixed(4)})`)
}
const GRAIN = "gl_FragColor.a = max(gl_FragColor.a + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0 * step(0.0005, gl_FragColor.a), 0.0);"
const grainy = (shader: { fragmentShader: string }) => {
  shader.fragmentShader = shader.fragmentShader.replace("#include <fog_fragment>", `#include <fog_fragment>\n${GRAIN}`)
}

export const NIGHT = { fill: new THREE.Color(0x8fb0ff), sky: new THREE.Color(0x9db8ff) }
export const DAY = { fill: new THREE.Color(0xffe2ad), sky: new THREE.Color(0xdcecff) }

export type Stage = ReturnType<typeof createStage>
export function createStage(canvas: HTMLCanvasElement, frame: HTMLElement, initial: SceneState, options: SceneOptions) {
  const shared = {
    state: initial,
    doing: null as Chore | null,
    intro: options.reducedMotion || options.quick ? 1 : 0,
    yaw: 0,
    sway: 0,
    swing: options.still ? 0 : 1,
    elapsed: 0,
    indoors: 0,
    cutSettled: false,
    hopping: false,
    disposed: false,
  }
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !LITE })
  renderer.shadowMap.enabled = !LITE
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = environment.texture
  pmrem.dispose()

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100)
  camera.position.set(7, 6.2, 14.6)
  camera.lookAt(0, 0.6, 0)

  camera.updateMatrixWorld()
  const skyCamera = camera.clone()

  const world = new THREE.Group()
  world.scale.setScalar(WORLD_SCALE)
  scene.add(world)

  const textures: THREE.Texture[] = []
  function texture(size: number, repeat: [number, number], draw: (g: CanvasRenderingContext2D, s: number) => void, color = true) {
    const c = document.createElement("canvas")
    c.width = c.height = size
    draw(c.getContext("2d")!, size)
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(...repeat)
    t.anisotropy = 8
    if (color) t.colorSpace = THREE.SRGBColorSpace
    textures.push(t)
    return t
  }

  const plasterBump = texture(256, [3, 3], (g, s) => {
    g.fillStyle = "#808080"
    g.fillRect(0, 0, s, s)
    speckle(g, s, 9000, 60, 200)
  }, false)
  const seamBump = texture(256, [11, 1], (g, s) => {
    g.fillStyle = "#555"
    g.fillRect(0, 0, s, s)
    g.fillStyle = "#fff"
    g.fillRect(0, 0, s * 0.1, s)
  }, false)
  const woodMap = texture(512, [1, 1], (g, s) => {
    const boards = 8
    for (let i = 0; i < boards; i++) {
      g.fillStyle = `hsl(${26 + Math.random() * 5} 45% ${40 + Math.random() * 10}%)`
      g.fillRect((i * s) / boards, 0, s / boards, s)
      g.strokeStyle = "rgba(60,30,10,0.18)"
      for (let l = 0; l < 14; l++) {
        const x = ((i + Math.random()) * s) / boards
        g.beginPath()
        g.moveTo(x, 0)
        g.bezierCurveTo(x + 5, s * 0.3, x - 5, s * 0.6, x + 2, s)
        g.stroke()
      }
      g.fillStyle = "rgba(20,10,0,0.75)"
      g.fillRect((i * s) / boards, 0, 3, s)
    }
  })
  const cellMap = texture(256, [1, 1], (g, s) => {
    g.fillStyle = "#0b1b3f"
    g.fillRect(0, 0, s, s)
    g.strokeStyle = "#7f93b8"
    g.lineWidth = 2
    for (let i = 0; i <= 6; i++) {
      const v = (i * s) / 6
      g.strokeRect(v, 0, 0, s)
      g.strokeRect(0, v, s, 0)
    }
    g.lineWidth = 0.6
    for (let i = 0; i < 24; i++) g.strokeRect((i * s) / 24, 0, 0, s)
  })

  function glowSprite(color: number, size: number, parent: THREE.Object3D, x: number, y: number, z: number) {
    const material = new THREE.SpriteMaterial({
      map: glowTexture, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    })
    if (size >= 0.7 && size < 5) material.onBeforeCompile = grainy
    const sprite = new THREE.Sprite(material)
    sprite.scale.setScalar(size)
    sprite.position.set(x, y, z)
    parent.add(sprite)
    return sprite
  }
  const glowTexture = (() => {
    const c = document.createElement("canvas")
    c.width = c.height = 256
    const g = c.getContext("2d")!
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    fadeOut(grad, "255,255,255", 1, 2.4)
    g.fillStyle = grad
    g.fillRect(0, 0, 256, 256)
    return new THREE.CanvasTexture(c)
  })()

  const ambient = new THREE.HemisphereLight(0x9db8ff, 0x1a2a1a, 0.9)
  scene.add(ambient)
  const fill = new THREE.DirectionalLight(0x8fb0ff, 0.2)
  fill.position.set(6, 9, 7)
  scene.add(fill)
  const skyLight = (color: number) => {
    const light = new THREE.DirectionalLight(color, 0)
    light.castShadow = true
    light.shadow.mapSize.setScalar(matchMedia("(pointer: coarse)").matches ? 1024 : 2048)
    light.shadow.autoUpdate = false
    light.shadow.radius = 4
    light.shadow.bias = -0.0005
    light.shadow.normalBias = 0.03
    Object.assign(light.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 })
    light.shadow.needsUpdate = true
    scene.add(light)
    return light
  }
  const sunLight = skyLight(0xffe2ad)
  const moonLight = skyLight(0x8fb0ff)

  return {
    options, texture, world, plasterBump, woodMap, textures, seamBump, cellMap, glowTexture, glowSprite, shared, initial, scene,
    camera, skyCamera, sunLight, moonLight, fill, ambient, frame, renderer, canvas, environment,
  }
}
