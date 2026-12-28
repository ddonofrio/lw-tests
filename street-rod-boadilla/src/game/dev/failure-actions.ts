import type { MountFailureLabSession } from './failure-lab.ts'
import { endingBit } from '../endings.ts'
import type { AngleId } from '../crash-shots.ts'
import type { WallKind } from './failure-buttons.ts'
import type { CrashTouchId } from '../crash-touches.ts'
import type { CrashComboId } from '../crash-combos.ts'
import type { Stunt } from '../chassis.ts'
import type { Side } from '../collision.ts'
import type { SurfaceId } from '../surfaces.ts'
import type { PostKind } from './crash-stage.ts'
import { outcomesIn, catalogue, drawFailure } from '../failure.ts'
import { combos } from '../combos.ts'
import { extras } from '../extras.ts'

export function act(this: MountFailureLabSession, button: HTMLButtonElement) {
  if (!this.host.driving()) return
  const severity = Number(this.slider.value),
    mask = this.selected()
  this.notice = ''
  // An ending that was asked for by its button is not for the next crash.
  if (this.lying.value !== 'next' && button.dataset.lab !== 'angle') this.host.drive().wreck.plan = 0
  if (button.dataset.lab !== 'angle')
    this.host.drive().pilot.plan = this.host.drive().crashCombos.plan = this.host.drive().crashTouches.plan = 0
  if (!this.engineAction(button, severity, mask) && !this.roadAction(button) && !this.crashAction(button)) this.driverAction(button)
  this.refresh()
}

export function driverAction(this: MountFailureLabSession, button: HTMLButtonElement) {
  switch (button.dataset.lab) {
    case 'wreck': {
      const plan = Number(button.dataset.plan)
      if (this.lying.value === 'next') {
        this.host.drive().wreck.plan = plan
        this.notice = plan
          ? 'Every crash that ends the race has this ending, until you draw one again.'
          : 'The next crash draws its ending.'
        break
      }
      // These need something to run into.
      if (plan & (endingBit.wrapAround | endingBit.teeterOver | endingBit.buried)) {
        this.host.drive().wreck.plan = plan
        this.stageEnding(plan)
        break
      }
      this.stageWreck(plan)
      break
    }
    case 'driver': {
      this.requestDriverEvent(button)
      break
    }
    case 'seat':
      this.host.seatDriver()
      break
    case 'angle':
      if (!this.host.replay(button.dataset.angle as AngleId)) this.notice = 'Set up a crash first.'
      break
    case 'free':
      this.host.freeCar()
      break
    case 'right':
      this.host.rightCar()
      break
    case 'boom':
      this.host.boom(Number(button.dataset.strength))
  }
  return true
}

export function crashAction(this: MountFailureLabSession, button: HTMLButtonElement) {
  switch (button.dataset.lab) {
    case 'vault':
      this.host.vault(Number(button.dataset.kmh))
      break
    case 'trip':
      this.host.tripKerb(Number(button.dataset.kmh))
      break
    case 'walls':
      this.host.visitWall(button.dataset.kind as WallKind)
      break
    case 'wall':
      this.host.hitWall(
        button.dataset.kind as WallKind,
        Number(button.dataset.angle),
        Number(button.dataset.kmh),
        Number(button.dataset.plan ?? 0),
      )
      break
    case 'crash-touch':
      this.host.crashTouch(button.dataset.touch as CrashTouchId)
      break
    case 'crash-combo':
      this.host.crashCombo(button.dataset.combo as CrashComboId)
      break
    case 'stunt':
      this.host.stunt(button.dataset.stunt as Stunt)
      break
    default:
      return false
  }
  return true
}

export function roadAction(this: MountFailureLabSession, button: HTMLButtonElement) {
  switch (button.dataset.lab) {
    case 'place':
      this.host.place(220, 5)
      break
    case 'repair':
      this.host.repair()
      break
    case 'harm':
      this.host.harm(Number(button.dataset.mask), this.place.value as Side)
      break
    case 'body':
      this.host.repairBody()
      break
    case 'bollards':
      this.host.visitBollards()
      break
    case 'surface':
      this.host.visitSurface(button.dataset.surface as SurfaceId)
      break
    case 'kerb':
      this.host.visitKerb(Number(button.dataset.angle))
      break
    case 'impact':
      this.host.impact(
        button.dataset.zone as Side,
        Number(button.dataset.kmh),
        Number(button.dataset.plan ?? 0),
        (button.dataset.kind ?? this.target.value) as PostKind,
      )
      break
    case 'post':
      this.host.visitPost(button.dataset.kind as PostKind)
      break
    default:
      return false
  }
  return true
}

export function engineAction(this: MountFailureLabSession, button: HTMLButtonElement, severity: number, mask: number) {
  switch (button.dataset.lab) {
    case 'blow':
    case 'arm':
      if (!mask) this.notice = 'Select an outcome first.'
      else {
        if (outcomesIn(mask).some(({ excludes }) => excludes & mask)) this.notice = 'This selection breaks an exclusion.'
        if (button.dataset.lab === 'blow') this.host.blow(mask, severity)
        else this.host.arm(mask)
      }
      break
    case 'works':
      this.setSeverity(1)
      this.host.blow(
        catalogue.reduce((mask, { rare, bit }) => (rare ? mask | bit : mask), 0),
        1,
      )
      break
    case 'combo': {
      const { bit, needs, spark } = combos[Number(button.dataset.combo)]
      // The lowest bit of the spark is the mildest outcome that completes it. Selected ones join in.
      const extra = mask & spark ? 0 : spark & -spark
      // A combo without outcomes of its own goes with the selected ones, or with a draw.
      this.host.blow(mask | needs | extra || drawFailure(this.host.drive(), severity), severity, bit)
      break
    }
    case 'extra':
      this.host.blow(mask || catalogue[0].bit, severity, 0, extras[Number(button.dataset.extra)].bit)
      break
    case 'random':
      this.host.blow(drawFailure(this.host.drive(), severity), severity)
      break
    case 'preset': {
      const preset = Number(button.dataset.severity)
      this.setSeverity(preset)
      this.host.blow(drawFailure(this.host.drive(), preset), preset)
      break
    }
    default:
      return false
  }
  return true
}

export function open(this: MountFailureLabSession, shown = this.panel.hidden) {
  this.panel.hidden = !shown
  this.toggle.setAttribute('aria-expanded', String(shown))
  if (shown) this.refresh()
}

export function backToGame(this: MountFailureLabSession) {
  this.root.querySelector('canvas')?.focus({ preventScroll: true })
}
