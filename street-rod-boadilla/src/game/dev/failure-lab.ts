import {
  type LabHost,
  buttonsForOutcomes,
  buttonsForCombos,
  buttonsForExtras,
  buttonsForGearmistakes,
  buttonsForBoom,
  obstacleButtons,
  surfaceButtons,
  impactButtons,
  wallButtons,
  wreckButtons,
  driverButtons,
  describe,
  ailments,
} from './failure-buttons.ts'
import { failureTier, outcomesIn } from '../failure.ts'
import { combosIn } from '../combos.ts'
import { extrasIn } from '../extras.ts'
import { act, driverAction, crashAction, roadAction, engineAction, open, backToGame } from './failure-actions.ts'
import { type DriverEventId, driverEvents, driverBit, driverEventsIn } from '../driver-events.ts'
import { type Rest, endingBit, endingsIn } from '../endings.ts'
import { stageSpeeds } from './crash-stage.ts'
import { kinds } from '../collision.ts'
import type { Drive } from '../course.ts'
import { surfaces } from '../surfaces.ts'
import { crashCombos } from '../crash-combos.ts'
import { crashTouches } from '../crash-touches.ts'

// Development only. The client loads it behind import.meta.env.DEV.
export function mountFailureLab(...args: ConstructorParameters<typeof MountFailureLabSession>) {
  new MountFailureLabSession(...args)
}

export class MountFailureLabSession {
  root!: HTMLElement
  host!: LabHost
  lab!: HTMLElement
  toggle!: HTMLButtonElement
  panel!: HTMLDivElement
  slider!: HTMLInputElement
  output!: Element
  readout!: Element
  target!: HTMLSelectElement
  place!: HTMLSelectElement
  lying!: HTMLSelectElement
  aiFinish!: HTMLOutputElement
  notice = ''
  constructor(root: HTMLElement, signal: AbortSignal, host: LabHost) {
    const section = this.prepareLab(root, host)
    this.lab.innerHTML = `
    <button type="button" class="srb-failure-lab-toggle" aria-expanded="false" title="F2">Lab</button>
    <div class="srb-failure-lab-panel" hidden>${section('Outcomes', buttonsForOutcomes, ' <span></span>')}${section(
      'Combos',
      buttonsForCombos,
    )}${section('Extras', buttonsForExtras)}${section('Gear mistakes', buttonsForGearmistakes)}${section('Boom', buttonsForBoom)}${section(
      'Crashes',
      obstacleButtons + surfaceButtons + impactButtons + wallButtons + wreckButtons + driverButtons,
    )}${section(
      'AI driver',
      `
        <label><input type="checkbox" data-ai> Let the AI drive</label>
        <label><input type="checkbox" data-ghost> Ghost car</label>
        <span>Sector best</span>
        <span>Last finish: <output data-ai-finish>none yet</output></span>`,
    )}${section(
      'Car',
      `
        <button type="button" data-lab="place">Place at 220 in 5th</button>
        <button type="button" data-lab="repair">Repair engine</button>
        <button type="button" data-lab="options">Options</button>
        <button type="button" data-lab="forget-user">Forget this user</button>`,
    )}
      <p class="srb-failure-lab-readout"></p>
    </div>`
    root.append(this.lab)
    this.findControls(signal, host)
  }

  // The combos and extras use the selection and the severity too, so the summary shows both.
  summarise = () => {
    const value = Number(this.slider.value),
      count = this.lab.querySelectorAll('.srb-failure-lab-outcomes input:checked').length
    this.output.textContent = `${count ? `${count} selected · ` : ''}${value.toFixed(2)} ${failureTier(value)}`
  }

  setSeverity = (value: number) => {
    this.slider.value = String(value)
    this.summarise()
  }

  selected = () => {
    let mask = 0
    for (const box of this.lab.querySelectorAll<HTMLInputElement>('.srb-failure-lab-outcomes input'))
      if (box.checked) mask |= Number(box.value)
    return mask
  }

  refresh = () => {
    const drive = this.host.drive()
    this.aiFinish.textContent = this.host.aiFinish() ?? 'none yet'
    const names = outcomesIn(drive.failures)
      .map(({ id }) => id)
      .join(', ')
    const together = combosIn(drive.combos)
      .map(({ id }) => id)
      .join(', ')
    const touches = extrasIn(drive.extras)
      .map(({ id }) => id)
      .join(', ')
    const event =
      names &&
      `\n${drive.failureSeverity.toFixed(2)} · ${failureTier(drive.failureSeverity)} · ${names}${together && `\nCombo: ${together}`}${touches && `\nExtra: ${touches}`}`
    const armed =
      drive.failurePlan &&
      `\nArmed: ${outcomesIn(drive.failurePlan)
        .map(({ id }) => id)
        .join(', ')}`
    const contact = drive.contacts.at(-1)
    const crash = contact && `\nContact ${contact.serial}: ${describe(contact)}`
    const { flying, asleep, altitude, launches } = drive.flight,
      degrees = (angle: number) => ((angle * 180) / Math.PI).toFixed(0)
    const pose = `\n${asleep ? 'Lying still' : flying ? 'Off its wheels' : 'On its wheels'} · ${altitude.toFixed(2)} m up · roll ${degrees(drive.roll)}°, pitch ${degrees(drive.pitch)}° · ${launches} launches`
    const { dentCount, noseCrush, tailCrush, roofLeft, roofRight } = drive.harm,
      cm = (metres: number) => (metres * 100).toFixed(0)
    const body = `\n${dentCount} dents · nose ${cm(noseCrush)} cm shorter, tail ${cm(tailCrush)} · roof ${cm(roofLeft)} | ${cm(roofRight)} cm lower${ailments(drive)}`
    this.showSurfaces(drive, event, armed, crash, pose, body)
  }
  act = act.bind(this)

  driverAction = driverAction.bind(this)

  crashAction = crashAction.bind(this)

  roadAction = roadAction.bind(this)

  engineAction = engineAction.bind(this)

  open = open.bind(this)

  backToGame = backToGame.bind(this)

  requestDriverEvent(button: HTMLButtonElement) {
    const id = button.dataset.event as DriverEventId,
      { pilot } = this.host.drive()
    // What comes after a throw needs one.
    const { group, rests: ways } = driverEvents.find(one => one.id === id)!,
      burns = group === 'escape' || group === 'blast',
      leaves = burns || group === 'exit' || group === 'reaction'
    pilot.plan = driverBit[id] | (id === 'throwSide' || leaves ? 0 : driverBit.throwAhead)
    if (leaves) {
      // He reacts to a wreck that lies as the selection says.
      const chosen: Rest = this.lying.value === 'next' ? 'wheels' : (this.lying.value as Rest)
      this.host.wreckHere(ways && !ways.includes(chosen) ? ways[0] : chosen, burns ? endingBit.fuelFire : endingBit.ticking)
    } else if (id === 'throwSide') this.host.stunt('roof')
    else {
      // No tree may come down on him.
      this.host.drive().wreck.plan = endingBit.ticking
      this.host.impact('front', stageSpeeds.wreck, 0, 'tree')
    }
  }

  stageEnding(plan: number) {
    if (plan & endingBit.wrapAround) this.host.impact('front', 150, 0, 'tree')
    else
      this.host.hitWall(
        'wall',
        90,
        160,
        plan & endingBit.buried
          ? kinds.wall.outcomes.find(({ id }) => id === 'embed')!.bit
          : kinds.wall.outcomes.find(({ id }) => id === 'crack')!.bit,
      )
  }

  showSurfaces(drive: Drive, event: string, armed: string | 0, crash: string | undefined, pose: string, body: string) {
    const [fl, fr, rl, rr] = drive.wheels.map(({ surface }) => surfaces[surface].id)
    const { cause, crashes, rest, live, endings: begun, coming } = drive.wreck
    const wreck =
      crashes && cause
        ? `\nCrash ${crashes}: ${cause}${rest ? ` · rests on ${rest}` : live ? ' · goes on' : ' · drives on'}${this.host.angle() ? ` · camera ${this.host.angle()}` : ''}`
        : ''
    const finale =
      begun | coming
        ? `\nEnding: ${endingsIn(begun)
            .map(({ id }) => id)
            .join(', ')}${
            coming
              ? ` · to come: ${endingsIn(coming)
                  .map(({ id }) => id)
                  .join(', ')}`
              : ''
          }`
        : ''
    const { begun: tied } = drive.crashCombos,
      { begun: small } = drive.crashTouches
    const moment =
      (tied
        ? `\nCrash combo: ${crashCombos
            .filter(({ bit }) => bit & tied)
            .map(({ id }) => id)
            .join(', ')}`
        : '') +
      (small
        ? `\nTouch: ${crashTouches
            .filter(({ bit }) => bit & small)
            .map(({ id }) => id)
            .join(', ')}`
        : '')
    const { aboard, begun: done, event: doing } = drive.pilot,
      man = aboard
        ? ''
        : `\nDriver: ${driverEvents[doing].id} · so far ${driverEventsIn(done)
            .map(({ id }) => id)
            .join(', ')}`
    const { particles, debris, calls } = this.host.stats()
    this.readout.textContent = `Seed ${drive.seed}${event || '\nNo failure yet'}${armed || ''}${crash || ''}${pose}${wreck}${finale}${moment}${man}${body}\nFront ${fl} | ${fr} · rear ${rl} | ${rr}\n${particles} / 2048 particles · ${debris} / 96 parts · ${calls} draw calls${this.notice && `\n${this.notice}`}`
  }

  bindPanel(signal: AbortSignal, host: LabHost) {
    // What needs the pointer or the focus for itself.
    const untouched = (element: EventTarget | null) =>
      element === this.slider || element === this.target || element === slow || element === this.lying

    this.setSeverity(Number(this.slider.value))
    this.lab.addEventListener('input', this.summarise, { signal })
    const colliders = this.lab.querySelector<HTMLInputElement>('input[data-colliders]')!
    colliders.addEventListener('change', () => host.showColliders(colliders.checked), { signal })
    const unseen = this.lab.querySelector<HTMLInputElement>('input[data-hide-driver]')!
    unseen.addEventListener('change', () => host.hideDriver(unseen.checked), { signal })
    const ai = this.lab.querySelector<HTMLInputElement>('input[data-ai]')!
    ai.addEventListener('change', () => host.aiDrive(ai.checked), { signal })
    const ghost = this.lab.querySelector<HTMLInputElement>('input[data-ghost]')!
    ghost.addEventListener('change', () => host.ghost(ghost.checked), { signal })
    const directed = this.lab.querySelector<HTMLInputElement>('input[data-director]')!
    const slow = this.lab.querySelector<HTMLInputElement>('input[data-slow]')!
    directed.addEventListener('change', () => host.direct(directed.checked), { signal })
    slow.addEventListener('input', () => host.slowTo(Number(slow.value)), { signal })
    for (const control of [this.slider, slow]) control.addEventListener('change', this.backToGame, { signal })
    this.lab.addEventListener(
      'click',
      event => {
        const button = (event.target as Element).closest('button')
        if (button?.dataset.lab === 'forget-user') return host.forgetUser()
        if (button === this.toggle) this.open()
        else if (button?.dataset.lab === 'options') host.openOptions()
        else if (button) this.act(button)
        if (!untouched(event.target) && button?.dataset.lab !== 'options') this.backToGame()
      },
      { signal },
    )
    // Keep the game from reading the panel as driving input. Key releases still
    // pass, so a pedal held while clicking here cannot stick.
    for (const type of ['pointerdown', 'keydown']) this.lab.addEventListener(type, event => event.stopPropagation(), { signal })
    this.lab.addEventListener(
      'mousedown',
      event => {
        if (!untouched(event.target)) event.preventDefault()
      },
      { signal },
    )
  }

  findControls(signal: AbortSignal, host: LabHost) {
    this.toggle = this.lab.querySelector<HTMLButtonElement>('.srb-failure-lab-toggle')!
    this.panel = this.lab.querySelector<HTMLDivElement>('.srb-failure-lab-panel')!
    this.slider = this.lab.querySelector<HTMLInputElement>('input[type=range]')!
    this.output = this.lab.querySelector('summary span')!
    this.readout = this.lab.querySelector('.srb-failure-lab-readout')!
    this.target = this.lab.querySelector<HTMLSelectElement>('select[data-post]')!
    this.place = this.lab.querySelector<HTMLSelectElement>('select[data-place]')!
    this.lying = this.lab.querySelector<HTMLSelectElement>('select[data-rest]')!
    this.aiFinish = this.lab.querySelector<HTMLOutputElement>('output[data-ai-finish]')!
    this.bindPanel(signal, host)
    window.addEventListener(
      'keydown',
      event => {
        if (event.code !== 'F2' || event.repeat) return
        event.preventDefault()
        this.open()
      },
      { signal, capture: true },
    )
    const timer = setInterval(() => {
      if (!this.panel.hidden) this.refresh()
    }, 250)
    signal.addEventListener(
      'abort',
      () => {
        clearInterval(timer)
        this.lab.remove()
      },
      { once: true },
    )
  }

  prepareLab(root: HTMLElement, host: LabHost) {
    this.root = root
    this.host = host

    this.lab = document.createElement('aside')
    this.lab.className = 'srb-failure-lab'
    const section = (name: string, content: string, note = '') => `
      <details><summary>${name}${note}</summary><div class="srb-failure-lab-section">${content}
      </div></details>`
    return section
  }

  stageWreck(plan: number) {
    const wanted = this.lying.value as Rest,
      able = endingsIn(plan)[0]?.rests
    // Some endings need the car to lie another way.
    const rest = !able || able.includes(wanted) ? wanted : able[0]
    this.host.wreckHere(rest, plan)
    if (rest !== wanted) this.notice = `This ending needs the car on: ${able!.join(', ')}.`
  }
}

export { type WallKind, type LabHost } from './failure-buttons.ts'
