import type { CameraPosition } from './navigation.ts'
import type { LocationDetails } from './location.ts'
import './viewport.css'
import * as THREE from 'three'
import { createAddressSearch } from './address-search.ts'
import type { StreetDestination } from './address-search.ts'
import { loadMap } from './map.ts'
import { createEditorMenu } from './menu.ts'
import { Navigation } from './navigation.ts'
import { createStreetSelection } from './street-selection.ts'
import { mapBounds } from './terrain.ts'
import { createTrackSelector } from './track-view.ts'
export function mountEditor(...args: ConstructorParameters<typeof MountEditorSession>) {
  return new MountEditorSession(...args).api()
}
class MountEditorSession {
  host
  lifecycle
  signal
  canvas
  reticle
  renderer!: THREE.WebGLRenderer | undefined
  map!: Awaited<ReturnType<typeof loadMap>> | undefined
  editorMenu!: HTMLElement | undefined
  frame = 0
  constructor(host: HTMLElement) {
    this.host = host
    this.lifecycle = new AbortController()
    const { signal } = this.lifecycle
    this.signal = signal
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'editor-viewport'
    this.canvas.tabIndex = 0
    this.canvas.setAttribute('aria-label', 'Boadilla game creation viewport')
    this.reticle = document.createElement('span')
    this.reticle.className = 'editor-reticle'
    this.reticle.hidden = true
    this.reticle.setAttribute('aria-hidden', 'true')
    host.replaceChildren(this.canvas, this.reticle)
    this.start().catch(error => {
      this.report(error)
      this.dispose()
    })
  }
  report = (error: unknown) => {
    if (this.signal.aborted) return
    console.error(error)
    const message = document.createElement('p')
    message.className = 'editor-error'
    message.setAttribute('role', 'alert')
    message.textContent = 'The map could not be displayed. Reload the page to try again.'
    this.host.replaceChildren(message)
  }
  dispose = () => {
    if (this.signal.aborted) return
    this.lifecycle.abort()
    cancelAnimationFrame(this.frame)
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
    this.map?.dispose()
    this.renderer?.dispose()
    this.canvas.remove()
    this.reticle.remove()
    this.editorMenu?.remove()
  }
  start = async () => {
    const owner = this
    const view = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer = view
    view.shadowMap.enabled = true
    view.shadowMap.type = THREE.PCFShadowMap
    const camera = new THREE.PerspectiveCamera(60, 1, 0.2, 42000)
    const { world, navigation } = await this.bindViewport(owner, view, camera)
    const menuOpen = this.setupMenu(world, navigation, camera)
    this.renderScene(world, navigation, menuOpen, view, camera)
  }
  pointerCaptured = false
  setupMenu(world: Awaited<ReturnType<typeof loadMap>>, navigation: Navigation, camera: THREE.PerspectiveCamera) {
    const locked = () => document.pointerLockElement === this.canvas
    const clearInput = () => navigation.clear()
    const menu = createEditorMenu(level => navigation.setSpeedLevel(level), this.signal)
    const selection = createStreetSelection(world.roads, world.highlight, this.signal)
    const search = createAddressSearch(
      () => world.readJson<StreetDestination[]>('geo/streets.json'),
      ([, x, z, bearing]) => {
        navigation.goTo(x, z, bearing)
        refreshMenu()
        this.canvas.focus()
      },
      this.signal,
    )
    menu.element.append(createTrackSelector(world, this.signal), selection.element, search)
    const menuOpen = () => !menu.element.hidden
    this.editorMenu = menu.element
    this.host.append(menu.element)
    const raycaster = new THREE.Raycaster()
    const center = new THREE.Vector2()
    const { openMenu, closeMenu, refreshMenu, capturePointer } = this.menuActions(world, navigation, menu, locked, clearInput)
    this.bindPicking(world, selection, raycaster, center, locked, menuOpen, closeMenu, menu, camera, capturePointer)
    this.bindNavigation(navigation, locked, clearInput, menu, menuOpen, openMenu, closeMenu)
    return menuOpen
  }
  menuActions(
    world: Awaited<ReturnType<typeof loadMap>>,
    navigation: Navigation,
    menu: ReturnType<typeof createEditorMenu>,
    locked: () => boolean,
    clearInput: () => void,
  ) {
    const owner = this
    let locationRequest = 0
    const menuOpen = () => !menu.element.hidden
    function capturePointer() {
      if (!locked()) Promise.resolve(owner.canvas.requestPointerLock()).catch(() => owner.canvas.focus())
    }
    function openMenu() {
      clearInput()
      owner.pointerCaptured = false
      owner.reticle.hidden = true
      if (locked()) document.exitPointerLock()
      if (menuOpen()) return
      refreshMenu()
    }
    function refreshMenu() {
      menu.open(navigation.position)
      const { x, z } = navigation.position
      const request = ++locationRequest
      world
        .locate(x, z)
        .then(details => {
          if (!owner.signal.aborted && menuOpen() && request === locationRequest) menu.showLocation(details)
        })
        .catch(error => {
          if (!owner.signal.aborted) console.warn('Could not load location details', error)
        })
    }
    function closeMenu() {
      menu.element.hidden = true
      owner.canvas.focus()
    }
    return { openMenu, closeMenu, refreshMenu, capturePointer }
  }
  bindPicking(
    world: Awaited<ReturnType<typeof loadMap>>,
    selection: ReturnType<typeof createStreetSelection>,
    raycaster: THREE.Raycaster,
    center: THREE.Vector2,
    locked: () => boolean,
    menuOpen: () => boolean,
    closeMenu: () => void,
    menu: ReturnType<typeof createEditorMenu>,
    camera: THREE.PerspectiveCamera,
    capturePointer: () => void,
  ) {
    this.canvas.addEventListener(
      'click',
      event => {
        if (event.button !== 0) return
        if (!locked()) {
          if (menuOpen()) closeMenu()
          capturePointer()
          return
        }
        if (menuOpen() || !menu.selectionEnabled()) return
        raycaster.setFromCamera(center, camera)
        const point = world.terrainAt(raycaster)
        if (point) selection.select(point.x, point.z)
      },
      { signal: this.signal },
    )
  }
  renderScene(
    world: Awaited<ReturnType<typeof loadMap>>,
    navigation: Navigation,
    menuOpen: () => boolean,
    view: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
  ) {
    const owner = this
    let previous = performance.now()
    function render(now: number) {
      if (!menuOpen()) navigation.update(Math.max(0, Math.min(0.05, (now - previous) / 1000)))
      previous = now
      const { x, y, z, pitch, yaw } = navigation.position
      camera.position.set(x, y, z)
      camera.rotation.set(pitch, yaw, 0, 'YXZ')
      world.update(x, y, z)
      view.render(world.scene, camera)
      owner.frame = requestAnimationFrame(render)
    }
    this.frame = requestAnimationFrame(render)
  }
  api() {
    const owner = this
    return owner.dispose
  }
  async bindViewport(owner: this, view: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
    function resize() {
      const width = Math.max(1, owner.canvas.clientWidth)
      const height = Math.max(1, owner.canvas.clientHeight)
      view.setPixelRatio(Math.min(window.devicePixelRatio, 1.65, Math.sqrt(3200000 / (width * height))))
      view.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    resize()
    window.addEventListener('resize', resize, { signal: this.signal })
    this.canvas.addEventListener(
      'webglcontextlost',
      event => {
        event.preventDefault()
        this.report(new Error('WebGL context lost'))
        this.dispose()
      },
      { signal: this.signal },
    )
    const world = await loadMap(this.signal, view.capabilities.getMaxAnisotropy(), view.capabilities.maxTextureSize)
    this.map = world
    const x = 969
    const z = -240
    const navigation = new Navigation(
      {
        x,
        z,
        y: world.ground(x, z) + 57,
        yaw: THREE.MathUtils.degToRad(67),
        pitch: THREE.MathUtils.degToRad(-16),
      },
      true,
      world.ground,
      mapBounds,
    )
    return { world, navigation }
  }
  bindEditorEvents(navigation: Navigation, menuOpen: () => boolean) {
    this.canvas.addEventListener(
      'wheel',
      event => {
        if (menuOpen() || !event.deltaY) return
        event.preventDefault()
        const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.canvas.clientHeight : 1
        const delta = THREE.MathUtils.clamp(event.deltaY * units, -300, 300)
        navigation.dolly(-delta * 0.075)
      },
      { signal: this.signal, passive: false },
    )
  }
  bindDocument(navigation: Navigation, locked: () => boolean, menuOpen: () => boolean) {
    document.addEventListener(
      'mousemove',
      event => {
        if (locked() && !menuOpen()) navigation.look(event.movementX, event.movementY)
      },
      { signal: this.signal },
    )
  }
  bindNavigation(
    navigation: Navigation,
    locked: () => boolean,
    clearInput: () => void,
    menu: {
      element: HTMLElement
      open: (view: CameraPosition) => void
      showLocation: (details: LocationDetails) => void
      selectionEnabled: () => boolean
    },
    menuOpen: () => boolean,
    openMenu: () => void,
    closeMenu: () => void,
  ) {
    this.bindEditorEvents(navigation, menuOpen)
    document.addEventListener(
      'pointerlockchange',
      () => {
        if (locked()) {
          if (menuOpen()) document.exitPointerLock()
          else {
            this.pointerCaptured = true
            this.reticle.hidden = !menu.selectionEnabled()
          }
        } else if (this.pointerCaptured) {
          openMenu()
        }
      },
      { signal: this.signal },
    )
    window.addEventListener('blur', clearInput, { signal: this.signal })
    document.addEventListener('visibilitychange', clearInput, { signal: this.signal })
    this.bindDocument(navigation, locked, menuOpen)
    this.bindWindow(navigation, locked, menuOpen, openMenu, closeMenu)
    window.addEventListener('keyup', event => navigation.release(event.code), { signal: this.signal })
  }
  bindWindow(navigation: Navigation, locked: () => boolean, menuOpen: () => boolean, openMenu: () => void, closeMenu: () => void) {
    window.addEventListener(
      'keydown',
      event => {
        if (event.code === 'Escape') {
          event.preventDefault()
          if (event.repeat) return
          if (menuOpen()) closeMenu()
          else openMenu()
        } else if (!menuOpen() && locked() && navigation.press(event.code, event.timeStamp)) {
          event.preventDefault()
        }
      },
      { signal: this.signal },
    )
  }
}
