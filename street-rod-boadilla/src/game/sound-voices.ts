import { type BangLevels, DrivingSoundSession } from './sound.ts'
import {
  engineParameters,
  automationParameters,
  gain,
  filter,
  bang,
  onStart,
  onUpdate,
  onBoom,
  onClang,
  onKnock,
  onThud,
  onGrate,
  onScreech,
  onRoll,
  onBrush,
  onTube,
  onIron,
  onGlass,
  onShatter,
  onWood,
  onKerb,
  onSteam,
  onScrape,
  onHold,
  onHorn,
  onFire,
  onWhistle,
  onBeep,
  onQuietRoad,
  onTally,
  onTick,
  onPop,
  onSlow,
  onFade,
  onSetVolume,
  onDispose,
} from './sound-events.ts'
import { startMotor, buildMixer, buildScrape, buildFlames, createNoise } from './sound-mixer.ts'
import { buildGlass, buildPole, buildBlast, explosionSources, buildSources, buildVoices } from './sound-sources.ts'

export class VoicesSession {
  ctx!: BaseAudioContext
  filters: BiquadFilterNode[] = []
  master!: DynamicsCompressorNode
  output!: GainNode
  veil!: BiquadFilterNode
  volume!: GainNode
  outputLevel = 1
  bed!: GainNode
  motor!: GainNode
  mechanical!: GainNode
  intake!: GainNode
  scrub!: GainNode
  squeal!: GainNode
  impact!: GainNode
  crack!: GainNode
  thump!: GainNode
  grind!: GainNode
  clang!: GainNode
  hot!: GainNode
  tick!: GainNode
  whistle!: GainNode
  knock!: GainNode
  thud!: GainNode
  grate!: GainNode
  screech!: GainNode
  cobbles!: GainNode
  crunch!: GainNode
  turf!: GainNode
  kerb!: GainNode
  leaves!: GainNode
  tube!: GainNode
  iron!: GainNode
  glass!: GainNode
  tinkle!: GainNode
  wood!: GainNode
  lasting!: { rasp: GainNode; howl: GainNode; rim: GainNode; jet: GainNode }
  drag!: GainNode
  fire!: GainNode
  beep!: GainNode
  exhaust!: BiquadFilterNode
  pulse!: OscillatorNode
  rumble!: OscillatorNode
  skip!: OscillatorNode
  missDepth!: GainNode
  hiss!: BiquadFilterNode
  lower!: BiquadFilterNode
  upper!: BiquadFilterNode
  spout!: BiquadFilterNode
  pipes!: number[]
  pipe!: OscillatorNode[]
  tones!: OscillatorNode[]
  horn!: GainNode
  reeds!: OscillatorNode[]
  subGain!: GainNode
  blast!: GainNode
  debris!: GainNode
  echo!: GainNode
  sub!: OscillatorNode
  roar!: BiquadFilterNode
  sources!: (OscillatorNode | AudioBufferSourceNode)[]
  pitches
  parameters
  ringing: Required<BangLevels> & { at: number }
  landings = 0
  last = 0
  boomed
  constructor(ctx: BaseAudioContext) {
    this.buildVoices(ctx)
    // What slow motion pulls down. The scream of the bodywork keeps its own wandering on top.
    this.pitches = [...this.sources, ...this.filters.filter(node => node !== this.veil)].map(({ detune }) => detune)
    this.parameters = this.automationParameters()
    this.ringing = { at: -1, crack: 0, thump: 0, decay: 0, hold: 0 }
    this.boomed = { at: -1, strength: 0 }
  }
  engineParameters = engineParameters.bind(this)

  automationParameters = automationParameters.bind(this)

  gain = gain.bind(this)

  filter = filter.bind(this)

  bang = bang.bind(this)

  onStart = onStart.bind(this)

  onUpdate = onUpdate.bind(this)

  onBoom = onBoom.bind(this)

  onClang = onClang.bind(this)

  onKnock = onKnock.bind(this)

  onThud = onThud.bind(this)

  onGrate = onGrate.bind(this)

  onScreech = onScreech.bind(this)

  onRoll = onRoll.bind(this)

  onBrush = onBrush.bind(this)

  onTube = onTube.bind(this)

  onIron = onIron.bind(this)

  onGlass = onGlass.bind(this)

  onShatter = onShatter.bind(this)

  onWood = onWood.bind(this)

  onKerb = onKerb.bind(this)

  onSteam = onSteam.bind(this)

  onScrape = onScrape.bind(this)

  onHold = onHold.bind(this)

  onHorn = onHorn.bind(this)

  onFire = onFire.bind(this)

  onWhistle = onWhistle.bind(this)

  onBeep = onBeep.bind(this)

  onQuietRoad = onQuietRoad.bind(this)

  onTally = onTally.bind(this)

  onTick = onTick.bind(this)

  onPop = onPop.bind(this)

  onSlow = onSlow.bind(this)

  onFade = onFade.bind(this)

  onSetVolume = onSetVolume.bind(this)

  onDispose = onDispose.bind(this)

  api() {
    const owner = this
    return {
      start: this.onStart,
      update: this.onUpdate,
      bang: owner.bang,
      boom: this.onBoom,
      clang: this.onClang,
      knock: this.onKnock,
      thud: this.onThud,
      grate: this.onGrate,
      screech: this.onScreech,
      roll: this.onRoll,
      brush: this.onBrush,
      tube: this.onTube,
      iron: this.onIron,
      glass: this.onGlass,
      shatter: this.onShatter,
      wood: this.onWood,
      kerb: this.onKerb,
      steam: this.onSteam,
      scrape: this.onScrape,
      hold: this.onHold,
      horn: this.onHorn,
      fire: this.onFire,
      whistle: this.onWhistle,
      beep: this.onBeep,
      quietRoad: this.onQuietRoad,
      tally: this.onTally,
      tick: this.onTick,
      pop: this.onPop,
      slow: this.onSlow,
      fade: this.onFade,
      setVolume: this.onSetVolume,
      dispose: this.onDispose,
    }
  }
  startMotor = startMotor.bind(this)

  buildMixer = buildMixer.bind(this)

  buildScrape = buildScrape.bind(this)

  buildFlames = buildFlames.bind(this)

  createNoise = createNoise.bind(this)

  buildGlass = buildGlass.bind(this)

  buildPole = buildPole.bind(this)

  buildBlast = buildBlast.bind(this)

  explosionSources = explosionSources.bind(this)

  buildSources = buildSources.bind(this)

  buildVoices = buildVoices.bind(this)
}

export function drivingSound(...args: ConstructorParameters<typeof DrivingSoundSession>) {
  return new DrivingSoundSession(...args).api()
}
