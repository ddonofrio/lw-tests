import type { ArcadeSession } from './arcade-session.ts'
import { beginDrive, armRace } from './arcade-race.ts'
import { deleteStorySave, listStorySaves } from './story/save.ts'
import { openStory } from './story/director.ts'

const restoreFocus = new WeakMap<HTMLDialogElement, HTMLElement>()

export function showEscapeMenu(game: ArcadeSession) {
  const existing = game.root.querySelector<HTMLDialogElement>('.srb-escape-menu')
  if (existing?.open) return existing.close()
  const dialog = existing ?? makeDialog(game)
  if (!existing) game.root.append(dialog)
  restoreFocus.set(dialog, document.activeElement instanceof HTMLElement ? document.activeElement : game.canvas)
  if (!game.online) game.pause()
  else game.controls.clear()
  populate(dialog, game)
  dialog.showModal()
  dialog.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
}

function makeDialog(game: ArcadeSession) {
  const dialog = document.createElement('dialog')
  dialog.className = 'srb-escape-menu'
  dialog.setAttribute('aria-label', 'Pause menu')
  dialog.addEventListener('cancel', event => {
    event.preventDefault()
    dialog.close()
    game.canvas.focus({ preventScroll: true })
  })
  dialog.addEventListener('close', () => (restoreFocus.get(dialog) ?? game.canvas).focus({ preventScroll: true }))
  return dialog
}

function populate(dialog: HTMLDialogElement, game: ArcadeSession) {
  const storyActions =
    game.phase === 'driving' || game.phase === 'pullout' || game.phase === 'finish' || game.phase === 'home'
      ? ['Resume', 'Restart Activity', 'Load Game', 'New Game', 'Main Menu', 'Quit Game']
      : ['Resume', 'Load Game', 'New Game', 'Main Menu', 'Quit Game']
  const labels = game.story
    ? storyActions
    : game.online
      ? ['Resume', 'Vote to Restart', 'Leave Session', 'Quit Game']
      : ['Resume', 'Restart', 'Main Menu', 'Quit Game']
  dialog.replaceChildren(...labels.map(label => actionButton(label, () => choose(label, dialog, game))))
}

function actionButton(label: string, action: () => void) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  button.addEventListener('click', action)
  return button
}

function choose(label: string, dialog: HTMLDialogElement, game: ArcadeSession) {
  if (label === 'Resume') return dialog.close()
  if (label === 'Restart' || label === 'Restart Activity') restart(game, dialog)
  else if (label === 'Main Menu' || label === 'Leave Session') {
    dialog.close()
    game.returnToMenu()
  } else if (label === 'Quit Game') {
    dialog.close()
    window.close()
  } else if (label === 'Vote to Restart') {
    game.connection.command('voteRestart')
    dialog.close()
  } else if (label === 'Load Game') void loadGame(game, dialog)
  else if (label === 'New Game') void newGame(game, dialog)
}

function restart(game: ArcadeSession, dialog: HTMLDialogElement) {
  if (game.online) return dialog.close()
  const bay = game.garage.selected
  beginDrive(game, bay, !!game.plan.unlimited)
  if (game.story) armRace(game, true)
  dialog.close()
}

async function loadGame(game: ArcadeSession, dialog: HTMLDialogElement) {
  if (!game.player.profile) return
  try {
    const saves = await listStorySaves(game.player.profile)
    if (!saves.length) return showSaveMessage(game, dialog, 'No Story save is available on the game server.')
    chooseLoadedSave(game, dialog, saves)
  } catch {
    showSaveMessage(game, dialog, 'Story save could not be loaded. Check the game server.')
  }
}

async function newGame(game: ArcadeSession, dialog: HTMLDialogElement) {
  if (!game.player.profile) return
  try {
    const saves = await listStorySaves(game.player.profile)
    const occupied = new Set(saves.map(save => save.slot))
    const available = [1, 2, 3].find(slot => !occupied.has(slot))
    if (available) return startNewGame(game, dialog, available)
    chooseReplacementSlot(game, dialog, saves)
  } catch {
    showSaveMessage(game, dialog, 'Story progress could not be replaced. Check the game server.')
  }
}

function chooseLoadedSave(game: ArcadeSession, dialog: HTMLDialogElement, saves: Awaited<ReturnType<typeof listStorySaves>>) {
  dialog.replaceChildren(
    ...saves.map(save =>
      actionButton(`Load campaign ${save.slot} · ${save.state.resumeBeat}`, () => {
        closeStory(game, dialog)
        openStory(game, save)
      }),
    ),
  )
  dialog.append(actionButton('Back', () => populate(dialog, game)))
}

function chooseReplacementSlot(game: ArcadeSession, dialog: HTMLDialogElement, saves: Awaited<ReturnType<typeof listStorySaves>>) {
  dialog.replaceChildren(
    ...saves.map(save =>
      actionButton(`Replace campaign ${save.slot} · ${save.state.resumeBeat}`, () => {
        if (window.confirm(`Replace Story campaign ${save.slot}? Its progress will be deleted.`))
          void startNewGame(game, dialog, save.slot, true)
      }),
    ),
  )
  dialog.append(actionButton('Back', () => populate(dialog, game)))
}

async function startNewGame(game: ArcadeSession, dialog: HTMLDialogElement, slot: number, replace = false) {
  if (replace && game.player.profile && !(await deleteStorySave(game.player.profile, slot))) {
    return showSaveMessage(game, dialog, 'Story progress could not be replaced. Check the game server.')
  }
  closeStory(game, dialog)
  openStory(game, undefined, slot, true)
}

function closeStory(game: ArcadeSession, dialog: HTMLDialogElement) {
  dialog.close()
  game.story?.dispose()
  game.story = undefined
  game.phase = 'menu'
}

function showSaveMessage(game: ArcadeSession, dialog: HTMLDialogElement, text: string) {
  dialog.close()
  const message = document.createElement('p')
  message.setAttribute('role', 'alert')
  message.textContent = text
  game.root.append(message)
  setTimeout(() => message.remove(), 6000)
}
