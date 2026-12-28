import { inspectBody } from './condition.ts'
import type { ChapterState, lapRecord } from './chapter.ts'

export type Lap = ReturnType<typeof lapRecord>
export function daniPresent(state: ChapterState) {
  return state.funding !== 'loan' || state.answer === 'careful'
}

export function assess(state: ChapterState, lap: Lap) {
  const { damage, checkpoints } = lap
  const engine = damage > 0.5 ? 3 : damage > 0.2 ? 2 : damage > 0 ? 1 : 0
  const body = inspectBody(lap)
  const severity = Math.max(engine, body.level)
  const dani = daniPresent(state)
  const effective = dani && severity > 1 ? severity - 1 : severity
  const fast = checkpoints[0].lateBy === 0 && checkpoints[1].lateBy === 0
  const outcome = effective === 3 ? 'fatal' : fast ? 'loan' : 'retry'
  const punch = outcome === 'fatal' && !engine && !body.wreck
  return { engine, body, severity, dani, effective, fast, outcome, punch }
}
type Assessment = ReturnType<typeof assess>
type Speaker = 'Dani' | 'Rulo' | 'player'
type Action =
  | 'inspect'
  | 'defend'
  | 'listen'
  | 'relent'
  | 'bill'
  | 'warning'
  | 'offer'
  | 'reply'
  | 'handoff'
  | 'confront'
  | 'punch'
  | 'impact'
  | 'fall'
  | 'fade'
  | 'board'
export type Cue = { action: Action; duration: number; speaker?: Speaker; text?: string }
function line(action: Action, speaker: Speaker, text: string): Cue {
  return { action, speaker, text, duration: Math.max(1.7, 0.65 + text.length / 16) }
}

const damageLines = {
  roll: ['You rolled my car!', 'I know it went over.'],
  parts: ['There are pieces missing off my car!', 'I can see the missing parts.'],
  roof: ['What happened to my roof?', "I've seen the roof."],
  scratches: ["You've scraped it all over!", 'I see the scratches all round it.'],
  dent: ['Look at that dent! What did you hit?', 'Yeah, I can see the dent.'],
  wheels: ['Look at the wheels! How did you get back?', 'I saw how it pulled coming in.'],
  radiator: ['Is that steam coming out of my radiator?', 'I see the steam.'],
  glass: ['Look at the glass!', 'I saw the window.'],
  lights: ['What happened to my lights?', 'I saw the damage to the lights.'],
  loose: ["That panel's barely hanging on!", "I can see it's coming loose."],
  paint: ['Look at those scratches!', 'I see the scratches in the paint.'],
}

function inspection({ engine, body, dani, fast, severity, effective }: Assessment): Cue[] {
  if (!severity) return []
  const [complaint, defence] = damageLines[body.detail]
  const cues: Cue[] = []
  if (body.level) cues.push(line('inspect', 'Rulo', complaint))
  if (engine) cues.push(line('inspect', 'Rulo', engine === 1 ? 'Hear that ticking?' : "Damn it! That engine's knocking like crazy!"))
  if (!dani) return cues
  const observations = [body.level ? defence : '', engine ? (engine === 1 ? 'I hear the ticking.' : 'I hear the knock too.') : '']
    .filter(Boolean)
    .join(' ')
  cues.push(line('defend', 'Dani', 'Wait, Rulo. ' + observations))
  const plea = fast
    ? "You saw that time. Give my cousin a break.\nHe'll make it right."
    : 'He was slow, but he came back to face you.\nI vouch for my cousin.'
  cues.push(line('defend', 'Dani', plea), { action: 'listen', duration: 0.9 })
  const reply =
    effective === 2
      ? 'All right, Dani. Only because you asked.'
      : severity === 2
        ? "Fine, Dani. I'll let this one slide."
        : 'Okay, Dani. I can live with that.'
  cues.push(line('relent', 'Rulo', reply))
  return cues
}

function costs(result: Assessment, state: ChapterState): Cue[] {
  const { engine, body, effective } = result
  if (effective === 0) return []
  if (effective === 1) {
    const cues: Cue[] = []
    if (engine === 1) cues.push(line('relent', 'Rulo', 'Maybe it was due for a valve adjustment anyway.'))
    cues.push(line('warning', 'Rulo', 'Take better care of it next time.'))
    return cues
  }
  const bills: Cue[] = []
  if (body.level >= 2) {
    const repair = body.detail === 'paint' || body.detail === 'scratches' ? 'repaint' : 'body repairs'
    bills.push(line('bill', 'Rulo', state.repairs.body ? "You're still covering the bodywork." : "You're paying for the " + repair + '.'))
  }
  if (engine >= 2)
    bills.push(
      line(
        'bill',
        'Rulo',
        state.repairs.engine ? 'That engine bill is still yours.' : "I'm taking it to the shop. I'll send you the engine bill.",
      ),
    )
  return bills
}

function deal({ fast, effective }: Assessment): Cue[] {
  if (fast)
    return [
      line(
        'offer',
        'Rulo',
        effective
          ? "What a time, though! You've impressed me."
          : "You're a god on the road!\nWith hands like that you could make a fortune.",
      ),
      line('offer', 'Rulo', "How come you don't own a car?\nI'll lend you the money to buy one and start racing."),
      line('reply', 'player', 'That would be fantastic!'),
    ]
  if (effective === 2)
    return [
      line('warning', 'Rulo', "You're slow, and the damage is on you.\nMess it up any worse and I'll stick you."),
      line('offer', 'Rulo', 'Twenty more euros and you can go again.'),
    ]
  return [
    line('offer', 'Rulo', 'You drive like my grandma. Hope you enjoyed the lap.\nCome back for another anytime.'),
    line('reply', 'player', 'How about now?'),
    line('offer', 'Rulo', 'Another twenty euros.'),
  ]
}

function ending(result: Assessment, variant: number): Cue[] {
  const cues: Cue[] = []
  if (result.engine === 3) {
    cues.push(
      line('confront', 'Rulo', "Tell me you've got the money for a new engine!\nI can hear those pistons knocking from here!"),
      line('reply', 'player', 'No.'),
    )
  }
  if (result.punch) cues.push({ action: 'punch', duration: variant ? 1.1 : 0.85 })
  cues.push({ action: 'impact', duration: variant ? 1.25 : 0.9 }, { action: 'fall', duration: 3.3 })
  return cues
}

export function returnScene(state: ChapterState, variant: number) {
  const result = assess(state, state.lap!)
  const cues: Cue[] =
    result.outcome === 'fatal'
      ? ending(result, variant)
      : [...inspection(result), ...costs(result, state), ...deal(result), { action: 'handoff', duration: variant ? 3.5 : 2.9 }]
  if (result.outcome === 'retry') cues.push({ action: 'board', duration: 4.6 })
  else cues.push({ action: 'fade', duration: 1.35 })
  return { ...result, variant, cues }
}
