import { greeting, offers, responses, type Chapter } from './chapter.ts'

type Line = [until: number, speaker: string, text: string]
const dani = 'Dani',
  rulo = 'Rulo'
function meetingLine(chapter: Chapter, name: string): Line | undefined {
  const cue = chapter.cue
  if (cue?.speaker && cue.text) return [cue.duration, cue.speaker === 'player' ? name : cue.speaker, cue.text]
}

function opening(name: string) {
  const walk: Line[] = [
    [3, dani, `Hey, ${name}! Guess what, cuz?`],
    [6.8, dani, "My buddy Rulo brought his car.\nHe's waiting outside to give you a shot!"],
    [10.8, dani, "But you've got to make it back without a scratch.\nPlease, cuz. I'm begging you."],
    [12.9, dani, "If you damage it, he'll make you pay for it."],
    [13.5, '', ''],
    [15, dani, 'Got the money for gas?'],
  ]
  const lot: Line[] = [
    [greeting, '', ''],
    [12, rulo, 'Hey, loser! So this is the hotshot…\nYou got my money?'],
    [15, dani, 'Yeah. Here you go. Twenty euros.'],
    [19.9, rulo, "Listen, hotshot. That's my car.\nBring it back just like this. Not a scratch."],
    [23.8, rulo, 'One lap of the Palace route.\nAs fast as you can.'],
    [26.9, rulo, "That's Pamela.\nShe'll give you the start."],
    [31.3, rulo, "And that's Claudia.\nShe'll be waiting at the finish to clock you."],
    [34.6, rulo, "Go on, put it in first.\nLet's see what you've got."],
  ]
  const window: Line[] = [
    [4.5, '', ''],
    [8.3, dani, 'Listen, cuz. The most important thing\nis to bring the car back in one piece.'],
    [11.4, dani, 'Try to finish the lap,\nbut go easy on the gas.'],
    [14.9, dani, 'Scratch it or blow the engine\nand Rulo over there will stick a knife in you.'],
    [15.6, '', ''],
    [18, dani, 'This is your last chance.\nAre you sure you want to risk it?'],
  ]
  return { walk, lot, window }
}
export function script(name: string) {
  const { walk, lot, window } = opening(name)
  return (chapter: Chapter): Line | undefined => {
    switch (chapter.beat) {
      case 'meeting':
        return meetingLine(chapter, name)
      case 'walk':
        return walk.find(([end]) => chapter.time < end)
      case 'offer':
      case 'again':
        return walk.at(-1)
      case 'appeal':
        return [5, dani, "Come on, cuz! I thought you loved racing!\nPlease tell me you've got the money!"]
      case 'loan':
        return [4, dani, "Okay, I'll lend it to you.\nJust remember, you owe me twenty euros."]
      case 'lot':
        return lot.find(([end]) => chapter.time < end)
      case 'window':
        return window.find(([end]) => chapter.time < end)
      case 'answer':
        return window.at(-1)
      case 'reaction':
        if (chapter.time < 2.1) return [2.1, name, responses.find(row => row.tone === chapter.state.answer)!.line]
    }
  }
}

export function dialogue(root: HTMLElement, name: string, chapter: Chapter) {
  const line = script(name)
  const panel = document.createElement('section'),
    speaker = document.createElement('strong'),
    text = document.createElement('span'),
    choices = document.createElement('div')
  panel.className = 'srb-dialogue'
  panel.setAttribute('aria-live', 'polite')
  panel.append(speaker, text, choices)
  root.append(panel)
  let previous = ''
  function update() {
    const cue = line(chapter)
    const { beat } = chapter
    const key = beat + cue?.[2]
    if (key === previous) return
    previous = key
    speaker.textContent = cue?.[1] ?? ''
    text.textContent = cue?.[2] ?? ''
    panel.hidden = !text.textContent
    const options = beat === 'offer' || beat === 'again' ? offers : beat === 'answer' ? responses.map(row => row.line) : []
    choices.replaceChildren(
      ...options.map((option, i) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = option
        button.onclick = () => {
          if (chapter.beat !== beat) return
          chapter.choose(i)
          update()
        }
        return button
      }),
    )
    choices.querySelector('button')?.focus({ preventScroll: true })
  }
  const advance = bindDialogueAdvance(root, panel, chapter, update)
  return {
    update,
    get visible() {
      return !panel.hidden
    },
    dispose() {
      advance()
      panel.remove()
    },
  }
}

function bindDialogueAdvance(root: HTMLElement, panel: HTMLElement, chapter: Chapter, update: () => void) {
  const advance = (event: PointerEvent) => {
    if (event.button !== 0 || panel.hidden) return
    const target = event.target
    if (target instanceof Element && target.closest('button, input, select, textarea, [role="textbox"]')) return
    if (chapter.advanceDialogue()) update()
  }
  root.addEventListener('pointerdown', advance)
  return () => root.removeEventListener('pointerdown', advance)
}
