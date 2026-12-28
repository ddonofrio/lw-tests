import { openStory } from './story/director.ts'
import './story/dialogue.css'
import * as THREE from 'three'
import type { ArcadeSession } from './arcade-session.ts'
import { frameRate } from './frame-rate.ts'
import { pedalHints } from './pedal-hints.ts'
import { drivingSound } from './sound.ts'
import { raceMusic } from './race-music.ts'
import { raceMusicUrls } from './arcade-settings.ts'
import { createModeSelect } from './mode-select.ts'

const gameMarkup = `
    <canvas class="srb-game-canvas" tabindex="0" aria-label="Driving view"></canvas>
    <div class="srb-game-panel srb-game-modes" role="group" aria-label="Game mode" hidden>
      <button type="button" data-mode="warmup">WARM UP</button>
      <button type="button" data-mode="race">QUICK RACE</button>
    </div>
    <section class="srb-game-panel srb-game-options" aria-label="Options" hidden>
      <nav class="srb-game-option-tabs" aria-label="Option sections">
        <button type="button" data-section="sound" aria-pressed="true">Sound</button>
        <button type="button" data-section="gameplay" aria-pressed="false">Gameplay</button>
      </nav>
      <div class="srb-game-option-content" data-panel="sound">
        <h1>Sound</h1>
        <label class="srb-game-volume">General <input type="range" min="0" max="100" value="100" data-volume="master"><output>100%</output></label>
        <label class="srb-game-volume">Music <input type="range" min="0" max="100" value="100" data-volume="music"><output>100%</output></label>
        <label class="srb-game-volume">Sound effects <input type="range" min="0" max="100" value="100" data-volume="effects"><output>100%</output></label>
      </div>
      <div class="srb-game-option-content" data-panel="gameplay" hidden>
        <h1>Gameplay</h1>
        <label class="srb-game-sensitivity">Gearbox sensitivity
          <input type="range" min="50" max="200" step="5" value="100" data-sensitivity>
          <output>100%</output>
        </label>
      </div>
      <button type="button" class="srb-game-options-back">Back</button>
    </section>
    <div class="srb-game-panel srb-game-tracks" hidden>
      <h1>Select Track</h1>
      <button type="button" class="srb-game-track">
        <strong></strong>
      </button>
      <button type="button" class="srb-game-locked" aria-label="Locked track" disabled>
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path d="M14 21v-6a10 10 0 0 1 20 0v6" stroke="currentColor" stroke-width="4" fill="none"/>
          <path fill-rule="evenodd" d="M10 19h28q3 0 3 3v18q0 3-3 3H10q-3 0-3-3V22q0-3 3-3Zm14 7a3.5 3.5 0 0 0-2 6.4V36h4v-3.6a3.5 3.5 0 0 0-2-6.4Z"/>
        </svg>
      </button>
    </div>
    <div class="srb-game-hud" hidden>
      <div class="srb-game-dials"></div>
    </div>
    <div class="srb-game-fade" aria-hidden="true"></div>`

export function mountShell(game: ArcadeSession) {
  game.signal.throwIfAborted()
  const lifecycle = new AbortController()
  const root = document.createElement('section')
  root.className = 'srb-game'
  root.innerHTML = gameMarkup
  game.host.append(root)
  game.frame = 0
  game.disposed = false
  const abort = () => game.dispose(game.signal.reason)

  game.signal.addEventListener('abort', abort, { once: true })
  return { lifecycle, root, abort }
}

export function mountControls(game: ArcadeSession) {
  const canvas = game.root.querySelector('canvas')!
  const modes = game.root.querySelector<HTMLDivElement>('.srb-game-modes')!
  const compete = modes.querySelector<HTMLButtonElement>('[data-mode="race"]')!
  const warmUp = modes.querySelector<HTMLButtonElement>('[data-mode="warmup"]')!
  const options = game.root.querySelector<HTMLElement>('.srb-game-options')!
  const tracks = game.root.querySelector<HTMLDivElement>('.srb-game-tracks')!
  const template = tracks.querySelector('button')!
  const hud = game.root.querySelector<HTMLDivElement>('.srb-game-hud')!
  const countFrame = frameRate(game.root)
  const dials = hud.querySelector<HTMLElement>('.srb-game-dials')!
  const fade = game.root.querySelector<HTMLDivElement>('.srb-game-fade')!
  const { signal: active } = game.lifecycle
  const pedals = pedalHints(game.root, window, active)
  const sound = drivingSound(active)
  const music = raceMusic(raceMusicUrls, active)
  const volumes = { master: 1, music: 1, effects: 1 }
  const musicVolumeSlider = options.querySelector<HTMLInputElement>('[data-volume="music"]')!
  game.radioOpen = false
  game.shiftSensitivity = 1
  const modeSelect = createModeSelect(
    game.root,
    active,
    () => game.showModes(true),
    () => openStory(game),
  )
  return {
    canvas,
    modes,
    compete,
    warmUp,
    options,
    tracks,
    template,
    hud,
    countFrame,
    dials,
    fade,
    active,
    pedals,
    sound,
    music,
    volumes,
    musicVolumeSlider,
    modeSelect,
  }
}

export function bindOptions(game: ArcadeSession) {
  game.options.querySelector<HTMLButtonElement>('.srb-game-options-back')!.addEventListener(
    'click',
    () => {
      game.closeOptions()
    },
    { signal: game.active },
  )
  for (const tab of game.options.querySelectorAll<HTMLButtonElement>('[data-section]')) {
    tab.addEventListener('click', () => game.showOptions(tab.dataset.section), { signal: game.active })
  }
  for (const slider of game.options.querySelectorAll<HTMLInputElement>('[data-volume]')) {
    slider.addEventListener('input', () => game.updateVolume(slider), { signal: game.active })
  }
  const sensitivitySlider = game.options.querySelector<HTMLInputElement>('[data-sensitivity]')!
  const sensitivityOutput = sensitivitySlider.nextElementSibling!
  sensitivitySlider.addEventListener(
    'input',
    () => {
      game.shiftSensitivity = Number(sensitivitySlider.value) / 100
      sensitivityOutput.textContent = `${sensitivitySlider.value}%`
    },
    { signal: game.active },
  )
}

export function setupRenderer(game: ArcadeSession) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const view = new THREE.WebGLRenderer({ canvas: game.canvas, antialias: true, powerPreference: 'high-performance' })
  game.renderer = view
  view.shadowMap.enabled = true
  view.shadowMap.type = THREE.PCFShadowMap
  const camera = new THREE.PerspectiveCamera(60, 1, 0.2, 42000)
  game.resolution = 1
  game.samplingTime = 0
  game.frames = 0
  return { reducedMotion, view, camera }
}

export function observeCanvas(game: ArcadeSession) {
  game.resize()
  const size = new ResizeObserver(game.resize)
  size.observe(game.root)
  game.active.addEventListener('abort', () => size.disconnect(), { once: true })
  game.ready = false
  game.contextLost = false
  game.canvas.addEventListener(
    'webglcontextlost',
    event => {
      event.preventDefault()
      game.contextLost = true
      if (!game.ready) game.dispose(new Error('WebGL context lost while preparing the scene.'))
    },
    { signal: game.active },
  )
  game.canvas.addEventListener(
    'webglcontextrestored',
    () => {
      game.contextLost = false
    },
    { signal: game.active },
  )
}

export function resize(game: ArcadeSession) {
  const width = Math.max(1, game.canvas.clientWidth),
    height = Math.max(1, game.canvas.clientHeight)
  game.view.setPixelRatio(game.resolution * Math.min(window.devicePixelRatio, 1.65, Math.sqrt(3200000 / (width * height))))
  game.view.setSize(width, height, false)
  game.camera.aspect = width / height
  game.camera.updateProjectionMatrix()
}

export function trackCadence(game: ArcadeSession, seconds: number) {
  game.samplingTime += seconds
  game.frames++
  if (game.samplingTime < 1.5) return
  const fps = game.frames / game.samplingTime
  game.samplingTime = game.frames = 0
  const next = THREE.MathUtils.clamp(game.resolution + (fps < 24 ? -0.1 : fps > 50 ? 0.05 : 0), 0.55, 1)
  if (game.resolution === next) return
  game.resolution = next
  game.resize()
}
