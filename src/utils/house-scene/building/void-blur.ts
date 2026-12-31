import * as THREE from "three"
import { LITE } from "../lite"
import type { Stage } from "../stage"
import { CM, H, VOIDS, wx, wy, wz } from "./plan"

/**
 * Rozmycie parteru widzianego z antresoli. Po zwykłym renderze kopiujemy obraz i rysujemy go rozmytego
 * tylko na płaszczyznach pustek. Test głębi zostawia ostre wszystko, co stoi wyżej niż strop parteru.
 */
export function createVoidBlur({ renderer, camera, world }: Stage) {
  const size = new THREE.Vector2()
  const uniforms = { uImage: { value: null as THREE.FramebufferTexture | null }, uSize: { value: size }, uRadius: { value: 5 } }
  const soft = new THREE.ShaderMaterial({
    uniforms,
    depthWrite: false,
    blending: THREE.NoBlending,
    side: THREE.DoubleSide,
    vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform sampler2D uImage;
      uniform vec2 uSize;
      uniform float uRadius;
      void main() {
        vec4 sum = vec4(0.0);
        for (int i = 0; i < 32; i++) {
          float r = sqrt((float(i) + 0.5) / 32.0) * uRadius;
          float a = float(i) * 2.39996;
          sum += texture2D(uImage, (gl_FragCoord.xy + r * vec2(cos(a), sin(a))) / uSize);
        }
        gl_FragColor = sum / 32.0;
      }`,
  })
  // W trybie lekkim parter jest tylko przyciemniony, bez kopiowania obrazu.
  const material = LITE ? new THREE.MeshBasicMaterial({ color: 0x0b1020, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }) : soft
  const scene = new THREE.Scene()
  const island = new THREE.Group()
  island.matrixAutoUpdate = false
  scene.add(island)
  for (const [x0, x1, z0, z1] of VOIDS) {
    const flat = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0) * CM, (z1 - z0) * CM).rotateX(-Math.PI / 2), material)
    flat.position.set((wx(x0) + wx(x1)) / 2, wy(H.upper - 2), (wz(z0) + wz(z1)) / 2)
    island.add(flat)
  }

  function blur() {
    if (!VOIDS.length) return
    if (!LITE) {
      renderer.getDrawingBufferSize(size)
      let image = uniforms.uImage.value
      if (!image || image.image.width !== size.x || image.image.height !== size.y) {
        image?.dispose()
        image = uniforms.uImage.value = new THREE.FramebufferTexture(size.x, size.y)
      }
      uniforms.uRadius.value = 5 * renderer.getPixelRatio()
      renderer.copyFramebufferToTexture(image)
    }
    island.matrix.copy(world.matrixWorld)
    const clear = renderer.autoClear
    renderer.autoClear = false
    renderer.render(scene, camera)
    renderer.autoClear = clear
  }

  return { blur, dispose: () => { uniforms.uImage.value?.dispose(); material.dispose() } }
}
