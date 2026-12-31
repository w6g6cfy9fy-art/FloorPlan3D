<script setup lang="ts">
import { LITE } from "~/utils/house-scene/lite"
import type { Chore, Covered, HouseScene, SceneCamera, SceneLabel, SceneState, Yard } from "~/utils/house-scene"
import { seasonOf, type Season } from "~/utils/year-season"

const props = withDefaults(defineProps<{
  state: SceneState | null
  season?: Season
  tall?: boolean
  zoomable?: boolean
  pickable?: boolean
  yard?: Yard
  still?: boolean
  snow?: boolean
  quick?: boolean
  camera?: SceneCamera
}>(), { snow: true, season: undefined, tall: false, zoomable: false, pickable: false, yard: undefined, still: false, quick: false, camera: undefined })
const emit = defineEmits<{ built: []; failed: []; chore: [chore: Chore]; pick: [device: SceneLabel]; room: [id: string]; leave: []; turn: [by: 1 | -1]; device: [id: string] }>()

const frame = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const labelBox = ref<HTMLElement | null>(null)
const wheelPad = ref<HTMLElement | null>(null)
const loader = ref<{ finish: (onSettle: () => void) => Promise<void> } | null>(null)
const phase = ref<"loading" | "scene" | "failed">("loading")
const skyVisible = ref(false)
const built = ref(false)
let scene: HouseScene | null = null
let unmounted = false
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

onMounted(async () => {
  const known = new Promise<void>((resolve) => {
    watch(() => props.state, (state) => { if (state) resolve() }, { immediate: true })
  })
  try {
    const [{ createHouseScene }] = await Promise.all([import("~/utils/house-scene"), known])
    await pause(60)
    if (unmounted || !canvas.value || !frame.value || !props.state) return
    const reducedMotion = LITE || matchMedia("(prefers-reduced-motion: reduce)").matches
    scene = createHouseScene(canvas.value, frame.value, props.state, {
      reducedMotion,
      still: props.still,
      quick: props.quick,
      season: props.season ?? seasonOf(new Date()),
      snow: props.snow,
      labelBox: labelBox.value,
      wheelPad: wheelPad.value,
      zoomable: props.zoomable,
      yard: props.yard,
      onPick: props.pickable ? (device) => emit("pick", device) : undefined,
      onRoom: props.pickable ? (id) => emit("room", id) : undefined,
      onLeave: () => emit("leave"),
      onTurn: (by) => emit("turn", by),
      onDevice: props.pickable ? (id) => emit("device", id) : undefined,
      onChore: (chore) => emit("chore", chore),
    })
    if (props.camera) scene.aim(props.camera)
    await scene.ready
    if (!unmounted && !reducedMotion && !props.quick) await loader.value?.finish(() => { skyVisible.value = true })
    if (unmounted) return
    skyVisible.value = true
    if (props.state) scene.update(props.state)
    scene.start(() => {
      if (unmounted) return
      built.value = true
      emit("built")
    })
    await pause(50)
    if (!unmounted) phase.value = "scene"
  } catch (e) {
    if (unmounted) return
    console.warn("Scena 3D niedostępna", e)
    phase.value = "failed"
    emit("failed")
  }
})
watch(() => props.state, (state) => { if (state) scene?.update(state) }, { flush: "post" })
watch(() => props.still, (still) => scene?.swing(!still))
defineExpose({
  play: (chore: Chore) => scene?.play(chore),
  focus: (device: SceneLabel | null, covered?: Covered) => scene?.focus(device, covered),
  placeButtons: () => scene?.placeButtons(),
  moveButton: (id: string, x: number, y: number, lift: boolean) => scene?.moveButton(id, x, y, lift) ?? null,
  busy: () => scene?.busy() ?? false,
  goHome: () => scene?.goHome(),
  camera: () => scene?.camera(),
  aim: (camera: SceneCamera) => scene?.aim(camera),
  rest: (on: boolean) => scene?.rest(on),
  frame,
})
onBeforeUnmount(() => {
  unmounted = true
  scene?.dispose()
})
</script>

<template>
  <div ref="frame" class="w-full aspect-[5/4] touch-pan-y cursor-grab active:cursor-grabbing" :class="tall && 'max-lg:aspect-[4/5] lg:aspect-auto lg:h-[calc(100dvh-17rem)] lg:min-h-[32rem]'">
    <div
      class="absolute -inset-x-6 sm:-inset-x-10 -inset-y-10 pointer-events-none transition-opacity duration-500"
      :class="skyVisible && phase !== 'failed' ? 'opacity-100' : 'opacity-0'"
    >
      <canvas ref="canvas" aria-hidden="true" class="block w-full h-full" />
      <div v-if="zoomable" ref="wheelPad" aria-hidden="true" class="absolute inset-0 hidden pointer-fine:block overflow-y-scroll pointer-events-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div class="h-[20000px]" />
      </div>
      <div ref="labelBox" class="absolute inset-0 transition-opacity duration-700" :class="built ? 'opacity-100' : 'opacity-0'">
        <slot />
      </div>
    </div>
    <div class="relative w-full h-full pointer-events-none">
      <Transition leave-active-class="transition-opacity duration-300" leave-to-class="opacity-0">
        <HouseLogoLoader v-if="phase === 'loading'" ref="loader" />
      </Transition>
      <slot v-if="phase === 'failed'" name="fallback" />
      <div v-if="zoomable && built" class="absolute right-0 top-1/2 -translate-y-1/2 glass flex flex-col gap-1 rounded-2xl p-1 pointer-events-auto" @pointerdown.stop>
        <UButton icon="i-lucide-plus" color="neutral" variant="ghost" class="rounded-xl" aria-label="Przybliż" @click="scene?.zoomBy(1.5)" />
        <UButton icon="i-lucide-minus" color="neutral" variant="ghost" class="rounded-xl" aria-label="Oddal" @click="scene?.zoomBy(1 / 1.5)" />
        <slot name="tools" />
      </div>
    </div>
  </div>
</template>
