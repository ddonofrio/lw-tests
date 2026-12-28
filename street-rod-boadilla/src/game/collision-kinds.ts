import { carPhysics } from './car-physics.ts'

// Changing the generator, a threshold, a weight or the draw order changes what a recorded drive does and needs a new id.
export const generator = 'srb-crash-1'

export type CrashTier = 'tap' | 'scrape' | 'hit' | 'crash' | 'wreck'

export const tiers: readonly CrashTier[] = ['tap', 'scrape', 'hit', 'crash', 'wreck']

export type Side = 'front' | 'front-left' | 'front-right' | 'left' | 'right' | 'rear-left' | 'rear-right' | 'rear'

// From the air it can also come down on something, or scrape along it upside down.
export type Zone = Side | 'floor' | 'roof'

export const zones: readonly Side[] = ['front-left', 'front', 'front-right', 'left', 'right', 'rear-left', 'rear', 'rear-right']

export type HeightBand = 'under' | 'bumper' | 'body' | 'above'

// The outline of the hatch seen from above, and the heights between which it can touch something.
export const footprint = { length: 2.05, width: 0.91, bottom: 0.18, top: 1.5 }

// half length and half width
// The square of the radius of gyration about the vertical axis.
export const gyration = (footprint.length ** 2 + footprint.width ** 2) / 3

export const reach = Math.hypot(footprint.length, footprint.width)

// The gap that a contact leaves, so that the next tick does not start inside the obstacle.
export const slop = 0.002

export const friction = 0.18

// Beyond this angle the driving model would flip the direction of travel.
export const widestSlip = 1.4

// rad/s. A harder blow throws the car sideways, but it does not turn it into a top.
export const fastestTurn = 6

// The same obstacle within this time belongs to the same contact.
export const separate = 0.3

export const longestList = 200

export const cellSize = 4

export const cell = (value: number) => Math.floor(value / cellSize)

export const key = (col: number, row: number) => (col + 32768) * 65536 + row + 32768

// hold: stays put. lean: stays, but crooked. tear: comes out and tumbles away. launch: goes high and lands on the road ahead.
// overhead: goes over the roof and lands behind. nudge: something loose gets knocked along.
// Of a wall: scuff: paint on it. chip: the plaster comes off. crack: it cracks and sheds rubble. breach: a hole.
// cornice: a hole, and a piece of the roof edge comes down a moment later. embed: the car stays stuck in the hole.
// Of a low wall: chunk: a piece breaks off. vault: the car goes over it. Of a hedge: flatten: the car goes through and leaves a gap.
// Of a sign: fold: flat on the ground at its foot. shear: the plate comes off and flies on. hook: the pole hangs on to the car for a while.
// Of a lamp: drop: the pole stands, and the lantern comes down on the car.
export type OutcomeId =
  | 'drop'
  | 'strip'
  | 'break'
  | 'limb'
  | 'snap'
  | 'carry'
  | 'fold'
  | 'shear'
  | 'hook'
  | 'hold'
  | 'lean'
  | 'tear'
  | 'launch'
  | 'overhead'
  | 'nudge'
  | 'scuff'
  | 'chip'
  | 'crack'
  | 'breach'
  | 'cornice'
  | 'embed'
  | 'chunk'
  | 'vault'
  | 'flatten'

export type Outcome = {
  id: OutcomeId
  index: number
  bit: number // fixed for good
  from: number
  to: number // closing speeds in km/h
  weight: number
  rare: boolean
}

export type Kind = {
  mass: number // kg, once it moves
  torn?: number // kg that the car still has to push away once it has come out, instead of `mass`
  restitution: number // of the car against it while it holds
  solid?: boolean // it never moves, and the body crumples on it
  post?: boolean // it is thin and upright, so the car turns about it and does not lie flat against it
  glance?: number // radians by which a corner of the car folds back round it, if more than round a trunk
  friction?: number // along it, as a share of the push into it
  soft?: number // the share of its speed that the car loses to each piece as it goes through
  jolt?: number // how much of a blow rocks the car when it comes out, 1 if left out
  bends?: readonly [number, number] // degrees by which it leans after the mildest and the hardest blow that it stands
  yields?: number // m/s that a car may press on it, over time, before it folds
  falls?: { kind: string; foot: number; head: number; whirl?: number } // what it becomes on the ground, how thick its ends are there, and how briskly it turns over
  heft?: number // how much of a blow the bodywork feels, 1 if left out
  lift: number // how much of a blow throws the car up as it comes out of the ground, 1 for a bollard under the nose
  outcomes: readonly Outcome[]
}

// km/h. A touch that closes slower than this is a tap. It knocks and rocks, and it marks neither the car nor the obstacle.
export const tapSpeed = 6

// km/h along the bodywork. A faster brush scratches, however softly it presses.
export const tapSlide = 15

const outcome = (index: number, id: OutcomeId, from: number, to: number, weight = 1, rare = false): Outcome => ({
  id,
  index,
  bit: 1 << index,
  from,
  to,
  weight,
  rare,
})

// One row for each kind of thing. A new kind is a new row and its shows.
export const kinds = {
  bollard: {
    mass: 150,
    restitution: 0.2,
    heft: 0.8,
    lift: 1,
    outcomes: [
      outcome(0, 'hold', 0, 20),
      outcome(1, 'lean', 20, 40),
      outcome(2, 'tear', 40, Infinity, 8),
      outcome(3, 'launch', 120, Infinity, 1, true),
      outcome(4, 'overhead', 120, Infinity, 1, true),
    ],
  },
  // A bollard that has left the ground.
  looseBollard: { mass: 150, restitution: 0.35, heft: 0.55, lift: 0.5, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  // Houses and anything as high as the car.
  wall: {
    mass: Infinity,
    restitution: 0.1,
    solid: true,
    friction: 0.35,
    lift: 0,
    outcomes: [
      outcome(0, 'scuff', 0, 20),
      outcome(1, 'chip', 20, 60),
      outcome(2, 'crack', 60, 120),
      outcome(3, 'breach', 120, Infinity, 8),
      outcome(4, 'cornice', 120, Infinity, 1, true),
      outcome(5, 'embed', 120, Infinity, 1, true),
    ],
  },
  // A piece that came down from one.
  masonry: { mass: 90, restitution: 0.2, heft: 0.6, lift: 0.2, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  // Low walls. They reach the bumper and the wings, not the glass.
  parapet: {
    mass: Infinity,
    restitution: 0.1,
    solid: true,
    friction: 0.35,
    lift: 0,
    outcomes: [
      outcome(0, 'scuff', 0, 20),
      outcome(1, 'chip', 20, 60),
      outcome(2, 'chunk', 60, Infinity, 8),
      outcome(3, 'vault', 120, Infinity, 1, true),
    ],
  },
  // The timber of the footbridge.
  railing: { mass: Infinity, restitution: 0.1, solid: true, friction: 0.35, lift: 0, outcomes: [outcome(0, 'hold', 0, Infinity)] },
  // Steel tubes with a plate.
  sign: {
    mass: 40,
    restitution: 0.05,
    heft: 0.5,
    jolt: 0.3,
    lift: 0,
    bends: [9, 36],
    yields: 2,
    falls: { kind: 'fallenSign', foot: 0.035, head: 0.06 },
    outcomes: [
      outcome(0, 'hold', 0, tapSpeed),
      outcome(1, 'lean', tapSpeed, 20),
      outcome(2, 'tear', 20, Infinity, 5),
      outcome(3, 'fold', 20, Infinity, 4),
      outcome(4, 'shear', 60, Infinity, 1, true),
      outcome(5, 'hook', 40, Infinity, 1, true),
    ],
  },
  // On the ground, too low for the bumper, and the plate of one on its own.
  fallenSign: { mass: 14, restitution: 0.1, heft: 0.2, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  plate: { mass: 4, restitution: 0.1, heft: 0.2, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  // Cast iron, and the tall steel poles of the roads.
  lamppost: {
    mass: Infinity,
    torn: 320,
    restitution: 0.1,
    solid: true,
    post: true,
    glance: 1.32,
    friction: 0.2,
    jolt: 0.7,
    lift: 0,
    bends: [2.5, 9],
    falls: { kind: 'fallenPole', foot: 0.13, head: 0.19, whirl: 0.4 },
    outcomes: [
      outcome(0, 'hold', 0, 20),
      outcome(1, 'lean', 20, 80),
      outcome(2, 'tear', 80, Infinity, 9),
      outcome(3, 'drop', 80, Infinity, 1, true),
    ],
  },
  tallLamp: {
    mass: Infinity,
    torn: 260,
    restitution: 0.1,
    solid: true,
    post: true,
    glance: 1.32,
    friction: 0.2,
    jolt: 0.7,
    lift: 0,
    bends: [3, 11],
    falls: { kind: 'fallenPole', foot: 0.12, head: 0.14, whirl: 0.36 },
    outcomes: [
      outcome(0, 'hold', 0, 20),
      outcome(1, 'lean', 20, 80),
      outcome(2, 'tear', 80, Infinity, 9),
      outcome(3, 'drop', 80, Infinity, 1, true),
    ],
  },
  // One on the ground, and a lantern that came down on its own.
  fallenPole: { mass: 170, restitution: 0.2, heft: 0.5, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  lantern: { mass: 28, restitution: 0.2, heft: 0.6, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  // The pole of a flag, and the block that it stands on.
  mast: { mass: Infinity, restitution: 0.1, solid: true, post: true, friction: 0.25, lift: 0, outcomes: [outcome(0, 'hold', 0, Infinity)] },
  plinth: {
    mass: Infinity,
    restitution: 0.1,
    solid: true,
    post: true,
    friction: 0.35,
    lift: 0,
    outcomes: [outcome(0, 'hold', 0, Infinity)],
  },
  // Of a grown tree: strip: the bark comes off. break: a branch comes down beside the car as well. limb: a big one comes down on it.
  tree: {
    mass: Infinity,
    restitution: 0.08,
    solid: true,
    post: true,
    friction: 0.3,
    lift: 0,
    outcomes: [
      outcome(0, 'hold', 0, 20),
      outcome(1, 'strip', 20, 60),
      outcome(2, 'break', 60, Infinity, 7),
      outcome(3, 'limb', 120, Infinity, 1, true),
    ],
  },
  // snap: the trunk breaks and leaves a stump. carry: it stays on the bonnet for a while.
  youngTree: {
    mass: Infinity,
    torn: 190,
    restitution: 0.08,
    solid: true,
    post: true,
    glance: 1.2,
    friction: 0.3,
    jolt: 0.7,
    lift: 0,
    bends: [5, 17],
    falls: { kind: 'fallenTree', foot: 0.14, head: 0.3, whirl: 0.42 },
    outcomes: [
      outcome(0, 'hold', 0, tapSpeed),
      outcome(1, 'lean', tapSpeed, 50),
      outcome(2, 'tear', 50, Infinity, 5),
      outcome(3, 'snap', 50, Infinity, 4),
      outcome(4, 'carry', 100, Infinity, 1, true),
    ],
  },
  // One on the ground, and a branch.
  fallenTree: { mass: 110, restitution: 0.1, heft: 0.4, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  branch: { mass: 30, restitution: 0.1, heft: 0.4, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  hedge: { mass: Infinity, restitution: 0, soft: 0.05, lift: 0, outcomes: [outcome(0, 'flatten', 0, Infinity)] },
  // Multiplayer resolves the contact with the mass of each actual model.
  rival: { mass: carPhysics.hatch.collisionMass, restitution: 0.16, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
} as const satisfies Record<string, Kind>
