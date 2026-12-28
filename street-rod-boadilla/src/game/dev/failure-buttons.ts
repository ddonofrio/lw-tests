import type { Drive, Gear } from '../course.ts'
import { type Side, kinds, type Outcome, type Contact, type Kind, tiers, zones } from '../collision.ts'
import { type SurfaceId, surfaces } from '../surfaces.ts'
import { type PostKind, postKinds, stageSpeeds, wallSpeeds, wallAngles } from './crash-stage.ts'
import { type CrashComboId, crashCombos } from '../crash-combos.ts'
import { type CrashTouchId, crashTouches } from '../crash-touches.ts'
import { type Stunt, stunts } from '../chassis.ts'
import { type Rest, endings } from '../endings.ts'
import { type AngleId, angleIds } from '../crash-shots.ts'
import { type DriverEventId, driverEvents } from '../driver-events.ts'
import { lamps, panes, parts } from '../damage.ts'
import { harmOutcomes } from '../damage-outcomes.ts'
import { slowest } from '../crash-director.ts'
import { catalogue } from '../failure.ts'
import { combos } from '../combos.ts'
import { extras } from '../extras.ts'

import './failure-lab.css'

export type WallKind = 'wall' | 'parapet' | 'hedge'

export type LabHost = {
  drive(): Drive
  driving(): boolean
  blow(mask: number, severity: number, combos?: number, extras?: number): void
  arm(mask: number): void
  place(kmh: number, gear: Gear): void
  repair(): void
  repairBody(): void
  harm(mask: number, zone: Side): void // do an outcome of the damage catalogue to the car, without a crash
  boom(strength: number): void
  visitBollards(): void
  visitSurface(id: SurfaceId): void
  visitKerb(angle: number): void // degrees between the car and the kerb
  visitPost(kind: PostKind): void
  impact(zone: Side, kmh: number, plan?: number, kind?: PostKind): void // plant something and drive into it. `plan` forces its outcome
  vault(kmh: number): void // plant six bollards in a row and drive through them
  crashCombo(id: CrashComboId): void // stage everything that it needs, and force it
  crashTouch(id: CrashTouchId): void
  stunt(id: Stunt): void // hit a bollard and do this in the air
  tripKerb(kmh: number): void
  visitWall(kind: WallKind): void
  hitWall(kind: WallKind, angle: number, kmh: number, plan?: number): void // drive into the nearest one at an angle. `plan` forces its outcome
  rightCar(): void
  freeCar(): void
  showColliders(on: boolean): void
  direct(on: boolean): void // whether a destructive crash gets its slow motion
  wreckHere(rest: Rest, plan: number): void // lay the car down as a wreck. `plan` forces its endings, 0 draws them
  replay(angle: AngleId): boolean // play the last crash again and open with this angle. False when there was none
  angle(): string | undefined // on the screen now
  slowTo(share: number): void // of the normal speed, at the impact
  hideDriver(on: boolean): void
  seatDriver(): void // put him back at the wheel
  openOptions(): void
  forgetUser(): void
  aiDrive(on: boolean): void // the trained driver takes the wheel, or gives it back
  ghost(on: boolean): void // a second car with the trained driver, from the next start on
  aiFinish(): string | undefined // the time of its last finish
  stats(): { particles: number; debris: number; calls: number }
}

const presets = [
  ['Limiter abuse', 0.1],
  ['140 into 2nd', 0.45],
  ['130 into 1st', 0.77],
  ['180 into 1st', 0.92],
  ['220 into 1st', 1],
] as const

const stuntNames: Record<Stunt, string> = {
  barrel: 'Barrel roll',
  flip: 'End over end',
  corkscrew: 'Corkscrew',
  side: 'Rest on its side',
  roof: 'Rest on its roof',
  hero: 'Hero landing',
  teeter: 'Balance on its side',
}

const rares = (kinds.bollard.outcomes as readonly Outcome[]).filter(({ rare }) => rare),
  wallRares = (kinds.wall.outcomes as readonly Outcome[]).filter(({ rare }) => rare)

const postNames: Record<PostKind, string> = {
  bollard: 'bollard',
  sign: 'sign',
  lamppost: 'lamppost',
  tallLamp: 'roundabout light',
  tree: 'big tree',
  youngTree: 'young tree',
}

const postRares = postKinds
  .slice(1)
  .flatMap(kind => (kinds[kind].outcomes as readonly Outcome[]).filter(({ rare }) => rare).map(({ id, bit }) => ({ kind, id, bit })))

const driverNames: Record<DriverEventId, string> = {
  throwAhead: 'driver thrown ahead',
  throwSide: 'driver thrown sideways',
  daze: 'driver dazed',
  staySitting: 'driver stays sitting',
  getUp: 'driver gets up',
  stepOut: 'driver steps out',
  climbOut: 'driver climbs out of the window',
  crawlOut: 'driver crawls out',
  tailgateOut: 'driver leaves by the tailgate',
  handsOnHelmet: 'hands on his helmet',
  kick: 'kicks the car',
  sitOnKerb: 'shrugs and sits on the kerb',
  throwHelmet: 'throws his helmet',
  wave: 'waves that all is well',
  runClear: 'driver runs from the fire',
  walkAway: 'driver walks away',
  backForHelmet: 'driver goes back for his helmet',
  caughtByBlast: 'driver caught by the blast',
}

const comboNames: Record<CrashComboId, string> = {
  bowling: 'bowling',
  dominoes: 'dominoes',
  pinball: 'pinball',
  runaway: 'runaway wheel',
  encore: 'encore',
  boomerang: 'boomerang',
  christmasTree: 'christmas tree',
  convertible: 'convertible',
  chainReaction: 'chain reaction',
  lastStraw: 'last straw',
  softLanding: 'soft landing',
  buriedTwice: 'buried twice',
}

const touchNames: Record<CrashTouchId, string> = {
  plate: 'fluttering plate',
  wiper: 'wiper',
  birds: 'birds',
  alarm: 'alarm',
  nut: 'wheel nut',
  trickle: 'trickling wall',
}

const rests: readonly Rest[] = ['roof', 'side', 'wheels', 'embedded']

const vault = kinds.parapet.outcomes.find(({ id }) => id === 'vault')!.bit

export function describe({ kind, zone, band, tier, closing, incidence, outcome }: Contact) {
  const { id } = (kinds[kind] as Kind).outcomes.find(({ bit }) => bit === outcome)!
  return `${kind} · ${zone}, ${band} · ${(closing * 3.6).toFixed(0)} km/h ${tier} · incidence ${incidence.toFixed(2)} · ${id}`
}

// Everything that is broken, in a line or two.
export function ailments({ harm }: Drive) {
  const list = [
    ...lamps.flatMap((name, i) => (harm.lamps[i] === 'whole' ? [] : `${name} ${harm.lamps[i]}`)),
    ...panes.flatMap((name, i) => (harm.panes[i].burst ? `${name} burst` : harm.panes[i].crack ? `${name} cracked` : [])),
    ...parts.flatMap(id => (harm.parts[id].state === 'fixed' ? [] : `${id} ${harm.parts[id].state}`)),
    ...harm.limbs.flatMap(({ jam, flat, rim, bent, lost }, i) => {
      const states = lost
        ? ['lost']
        : [jam && `jammed ${jam.toFixed(0)} s`, rim ? 'on its rim' : flat && 'flat', bent && 'bent'].filter(Boolean)
      return states.length ? `${['front left', 'front right', 'rear left', 'rear right'][i]} wheel ${states.join(', ')}` : []
    }),
    ...(harm.bias ? [`steering off ${(harm.bias * 100).toFixed(0)}%`] : []),
    ...(harm.steaming ? [harm.dead ? 'engine dead' : `engine stops in ${(harm.life - harm.steaming).toFixed(0)} s`] : []),
  ]
  return list.length ? `\n${list.join(' · ')}` : ''
}

export const obstacleButtons = `
        <button type="button" data-lab="bollards">Go to the bollards</button>
        <div class="srb-failure-lab-buttons">${surfaces
          .slice(1)
          .map(
            ({ id }) => `
          <button type="button" data-lab="surface" data-surface="${id}">Go to ${id}</button>`,
          )
          .join('')}
          <button type="button" data-lab="kerb" data-angle="70">Face a kerb</button>
          <button type="button" data-lab="kerb" data-angle="15">Kerb at 15°</button>
        </div>
        <div class="srb-failure-lab-buttons">${postKinds
          .slice(1)
          .map(
            kind => `
          <button type="button" data-lab="post" data-kind="${kind}">Go to a ${postNames[kind]}</button>`,
          )
          .join('')}
        </div>
        <label>Hit a <select data-post>${postKinds.map(kind => `<option value="${kind}">${postNames[kind]}</option>`).join('')}</select></label>
        <div class="srb-failure-lab-crashes"><span></span>${tiers.map(tier => `<span>${tier}</span>`).join('')}${zones
          .map(
            zone => `
          <span>${zone}</span>${tiers
            .map(
              tier => `<button type="button" data-lab="impact" data-zone="${zone}" data-kmh="${stageSpeeds[tier]}"
            title="${zone}, ${tier}">${stageSpeeds[tier]}</button>`,
            )
            .join('')}`,
          )
          .join('')}
        </div>
`

export const surfaceButtons = `        <div class="srb-failure-lab-buttons">${rares
  .map(
    ({ id, bit }) => `
          <button type="button" data-lab="impact" data-zone="front" data-kmh="${stageSpeeds.wreck}" data-plan="${bit}" data-kind="bollard">Rare: ${id}</button>`,
  )
  .join('')}${postRares
  .map(
    ({ kind, id, bit }) => `
          <button type="button" data-lab="impact" data-zone="front" data-kmh="${stageSpeeds.wreck}" data-plan="${bit}" data-kind="${kind}">${postNames[kind]}: ${id}</button>`,
  )
  .join('')}
        </div>
        <div class="srb-failure-lab-buttons">${[90, 150, 220]
          .map(
            kmh => `
          <button type="button" data-lab="vault" data-kmh="${kmh}">Six bollards at ${kmh}</button>`,
          )
          .join('')}
${[70, 100]
  .map(
    kmh => `
          <button type="button" data-lab="trip" data-kmh="${kmh}">Side trip on a kerb at ${kmh}</button>`,
  )
  .join('')}${stunts
  .map(
    id => `
          <button type="button" data-lab="stunt" data-stunt="${id}">${stuntNames[id]}</button>`,
  )
  .join('')}
          <button type="button" data-lab="right">Put the car back on its wheels</button>
`

export const impactButtons = `          <button type="button" data-lab="free">Free the car</button>
        </div>
        <button type="button" data-lab="walls" data-kind="wall">Go to a wall</button>
        <button type="button" data-lab="walls" data-kind="parapet">Go to the bridge parapet</button>
        <button type="button" data-lab="walls" data-kind="hedge">Go to a hedge</button>
        <div class="srb-failure-lab-crashes" title="Angle to the wall, and km/h"><span></span>${wallSpeeds.map(kmh => `<span>${kmh}</span>`).join('')}<span></span>${wallAngles
          .map(
            angle => `
          <span>${angle}°</span>${wallSpeeds
            .map(
              kmh => `<button type="button" data-lab="wall" data-kind="wall" data-angle="${angle}" data-kmh="${kmh}"
            title="${angle}° at ${kmh}">${kmh}</button>`,
            )
            .join('')}<span></span>`,
          )
          .join('')}
        </div>
        <div class="srb-failure-lab-buttons">${wallRares
          .map(
            ({ id, bit }) => `
          <button type="button" data-lab="wall" data-kind="wall" data-angle="90" data-kmh="${stageSpeeds.wreck}" data-plan="${bit}">Wall: ${id}</button>`,
          )
          .join('')}
          <button type="button" data-lab="wall" data-kind="parapet" data-angle="30" data-kmh="60">Parapet at 30°</button>
`

export const wallButtons = `          <button type="button" data-lab="wall" data-kind="parapet" data-angle="90" data-kmh="${stageSpeeds.crash}">Parapet: chunk</button>
          <button type="button" data-lab="wall" data-kind="parapet" data-angle="90" data-kmh="${stageSpeeds.wreck}" data-plan="${vault}">Parapet: vault</button>
          <button type="button" data-lab="wall" data-kind="hedge" data-angle="90" data-kmh="60">Through a hedge</button>
          <button type="button" data-lab="wall" data-kind="hedge" data-angle="5" data-kmh="60">Along a hedge</button>
        </div>
        <label>Damage at the <select data-place>${zones.map(zone => `<option value="${zone}"${zone === 'rear-right' ? ' selected' : ''}>${zone}</option>`).join('')}</select></label>
        <div class="srb-failure-lab-buttons">${harmOutcomes
          .map(
            ({ id, bit, rare }) => `
          <button type="button" data-lab="harm" data-mask="${bit}">${rare ? 'Rare: ' : ''}${id}</button>`,
          )
          .join('')}
        </div>
        <label>Wreck the car here <select data-rest>${rests.map(rest => `<option value="${rest}">${rest}</option>`).join('')}<option value="next">at the next crash</option></select></label>
        <button type="button" data-lab="wreck" data-plan="0">Draw an ending</button>
        <div class="srb-failure-lab-buttons">${endings
          .map(
            ({ id, bit, rare }) => `
          <button type="button" data-lab="wreck" data-plan="${bit}">${rare ? 'Rare: ' : ''}${id}</button>`,
          )
          .join('')}
        </div>
        <div class="srb-failure-lab-buttons">${crashCombos
          .map(
            ({ id }) => `
          <button type="button" data-lab="crash-combo" data-combo="${id}">Combo: ${comboNames[id]}</button>`,
          )
          .join('')}
        </div>
`

export const wreckButtons = `        <div class="srb-failure-lab-buttons">${crashTouches
  .map(
    ({ id }) => `
          <button type="button" data-lab="crash-touch" data-touch="${id}">Touch: ${touchNames[id]}</button>`,
  )
  .join('')}
        </div>
        <button type="button" data-lab="body">Repair body</button>
        <label><input type="checkbox" data-director checked> Crash director</label>
        <label>Slow motion <input type="range" min="0.05" max="1" step="0.05" value="${slowest}" data-slow></label>
        <div class="srb-failure-lab-buttons">${angleIds
          .map(
            id => `
          <button type="button" data-lab="angle" data-angle="${id}">Last crash: ${id}</button>`,
          )
          .join('')}
        </div>
        <div class="srb-failure-lab-buttons">${driverEvents
          .map(
            ({ id, rare }) => `
          <button type="button" data-lab="driver" data-event="${id}">${rare ? 'Rare: ' : ''}${driverNames[id]}</button>`,
          )
          .join('')}
          <button type="button" data-lab="seat">Put the driver back</button>
`

export const driverButtons = `        </div>
        <label><input type="checkbox" data-hide-driver> Hide the driver</label>
        <label><input type="checkbox" data-colliders> Show colliders and the last contact</label>`

export const buttonsForOutcomes = `
        <div class="srb-failure-lab-outcomes">${catalogue
          .map(
            ({ id, bit, rare }) => `
          <label><input type="checkbox" value="${bit}"> ${id}${rare ? ' <em>rare</em>' : ''}</label>`,
          )
          .join('')}
        </div>
        <label class="srb-failure-lab-severity">Severity
          <input type="range" min="0" max="1" step="0.01" value="0.45"></label>
        <button type="button" data-lab="blow">Blow selected</button>
        <button type="button" data-lab="random">Blow random at severity</button>
        <button type="button" data-lab="works">The works</button>
        <button type="button" data-lab="arm">Arm selected for next failure</button>`

export const buttonsForCombos = `
        <div class="srb-failure-lab-buttons">${combos
          .map(
            ({ id, index }) => `
          <button type="button" data-lab="combo" data-combo="${index}">${id}</button>`,
          )
          .join('')}
        </div>`

export const buttonsForExtras = `
        <div class="srb-failure-lab-buttons">${extras
          .map(
            ({ id, index }) => `
          <button type="button" data-lab="extra" data-extra="${index}">${id}</button>`,
          )
          .join('')}
        </div>`

export const buttonsForGearmistakes = `
        <div class="srb-failure-lab-buttons">${presets
          .map(
            ([name, severity]) => `
          <button type="button" data-lab="preset" data-severity="${severity}">${name}</button>`,
          )
          .join('')}
        </div>`

export const buttonsForBoom = `
        <div class="srb-failure-lab-buttons">${[0.5, 1, 1.5, 2]
          .map(
            strength => `
          <button type="button" data-lab="boom" data-strength="${strength}">${strength}</button>`,
          )
          .join('')}
        </div>`
