import type { DriveInput } from './course.ts'
import type { RaceResult } from './race-hud.ts'

export type RadioCommand = 'toggle' | 'volumeUp' | 'volumeDown' | 'previous' | 'next'
const radioKeys = new Map<string, RadioCommand>([
  ['KeyQ', 'toggle'],
  ['Digit1', 'volumeUp'],
  ['Digit2', 'volumeDown'],
  ['Digit3', 'previous'],
  ['Digit4', 'next'],
])

export function canDriveReport(outcome: RaceResult['outcome'] | undefined, shown: boolean) {
  return outcome === 'engine' && shown
}

export function drivingControls(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  options: {
    acceptsKeys: () => boolean
    inputChanged?: (input: DriveInput) => void
    radio?: {
      available: () => boolean
      isOpen: () => boolean
      command: (command: RadioCommand) => void
    }
    escape: () => void
  },
) {
  const keys = new Set<string>()
  const drivingKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space'])

  function read(): DriveInput {
    const left = keys.has('KeyA') || keys.has('ArrowLeft')
    const right = keys.has('KeyD') || keys.has('ArrowRight')
    return {
      throttle: keys.has('KeyW') || keys.has('ArrowUp'),
      brake: keys.has('KeyS') || keys.has('ArrowDown'),
      handbrake: keys.has('Space'),
      steer: left === right ? 0 : left ? -1 : 1,
    }
  }

  return bindControls(canvas, signal, options, keys, drivingKeys, read)
}

function bindControls(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  options: {
    acceptsKeys: () => boolean
    inputChanged?: (input: DriveInput) => void
    radio?: { available: () => boolean; isOpen: () => boolean; command: (command: RadioCommand) => void }
    escape: () => void
  },
  keys: Set<string>,
  drivingKeys: Set<string>,
  read: () => DriveInput,
) {
  function clear() {
    keys.clear()
    options.inputChanged?.(read())
  }

  bindKeys(signal, options, keys, drivingKeys, read)
  window.addEventListener(
    'keyup',
    event => {
      if (keys.delete(event.code)) options.inputChanged?.(read())
    },
    { signal },
  )
  window.addEventListener('blur', clear, { signal })
  document.addEventListener('visibilitychange', clear, { signal })
  signal.addEventListener('abort', clear, { once: true })
  canvas.addEventListener('contextmenu', event => event.preventDefault(), { signal })

  return { clear, read }
}

function bindKeys(
  signal: AbortSignal,
  options: {
    acceptsKeys: () => boolean
    inputChanged?: (input: DriveInput) => void
    radio?: { available: () => boolean; isOpen: () => boolean; command: (command: RadioCommand) => void }
    escape: () => void
  },
  keys: Set<string>,
  drivingKeys: Set<string>,
  read: () => DriveInput,
) {
  window.addEventListener(
    'keydown',
    event => {
      const command = radioKeys.get(event.code)
      const radio = options.radio
      if (command && radio?.available() && (command === 'toggle' || radio.isOpen())) {
        if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
        const target = event.composedPath()[0]
        if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]')))
          return
        event.preventDefault()
        if (!event.repeat || command === 'volumeUp' || command === 'volumeDown') radio.command(command)
        return
      }
      if (event.code === 'Escape') {
        if (event.defaultPrevented || event.isComposing) return
        event.preventDefault()
        if (!event.repeat) options.escape()
        return
      }
      if (!drivingKeys.has(event.code) || !options.acceptsKeys()) return
      event.preventDefault()
      if (keys.has(event.code)) return
      keys.add(event.code)
      options.inputChanged?.(read())
    },
    { signal },
  )
}
