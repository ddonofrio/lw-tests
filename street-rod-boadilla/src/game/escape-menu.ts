import type { ArcadeSession } from './arcade-session.ts'
import { beginDrive, clearActivity } from './arcade-race.ts'
import { activateStorySave, listStorySaves, writeStorySave, type StorySave } from './story/save.ts'
import { newCampaign } from './story/chapter.ts'
import { openStory } from './story/director.ts'

function button(label: string, action: () => void) {
  const node = document.createElement('button')
  node.type = 'button'
  node.textContent = label
  node.onpointermove = () => node.focus({ preventScroll: true })
  node.onclick = action
  return node
}

export function showEscapeMenu(game: ArcadeSession, back?: () => void) {
  const current = game.root.querySelector<HTMLDialogElement>('.srb-escape-menu[open]')
  if (current) return current.requestClose()
  const dialog = document.createElement('dialog')
  dialog.className = 'srb-escape-menu'
  dialog.setAttribute('aria-label', 'Pause menu')
  game.root.append(dialog)
  if (!game.online && game.phase !== 'party') game.pause()
  else {
    game.shifter.clear()
    game.controls.clear()
  }
  const menu = new EscapeMenu(game, dialog, back)
  dialog.oncancel = event => {
    event.preventDefault()
    menu.back()
  }
  dialog.onclose = () => {
    const vote = dialog.querySelector('.srb-restart-vote')
    if (vote && game.online) game.root.append(vote)
    dialog.remove()
  }
  menu.main()
  dialog.showModal()
}

class EscapeMenu {
  game
  dialog
  previous
  constructor(game: ArcadeSession, dialog: HTMLDialogElement, previous?: () => void) {
    this.game = game
    this.dialog = dialog
    this.previous = previous
  }

  back = () => this.dialog.close()

  page(nodes: HTMLElement[], back = () => this.dialog.close(), focus = 0) {
    this.back = back
    this.dialog.replaceChildren(...nodes)
    if (this.dialog.open) nodes[focus]?.focus({ preventScroll: true })
  }

  main = (focus = 'Resume') => {
    const { game, dialog, previous } = this
    const actions = [button('Resume', () => dialog.close())]
    if (previous) {
      if (game.phase !== 'menu')
        actions.push(
          button(game.phase === 'party' && game.root.querySelector('[data-stage="party"]') ? 'Leave Session' : 'Back', () => {
            dialog.close()
            previous()
          }),
        )
    } else if (game.online) {
      const propose = button('Vote to Restart', () => {
        game.connection.command('voteRestart')
        dialog.close()
      })
      propose.dataset.propose = ''
      propose.hidden = game.online.room.vote?.status === 'open' || performance.now() < game.online.start
      actions.push(
        propose,
        button('Leave Session', () => this.exit(false)),
      )
    } else if (game.story) {
      if (['pullout', 'driving'].includes(game.phase) || (game.phase === 'finish' && game.race.result?.outcome !== 'finish'))
        actions.push(button('Restart', this.restart))
      actions.push(
        button('Load Game', () => void this.slots(false)),
        button('New Game', () => void this.slots(true)),
      )
    } else actions.push(button('Restart', this.restart))
    if (!game.online || previous) actions.push(button('Main Menu', () => this.exit(true)))
    actions.push(
      button('Quit Game', () => {
        this.exit(true)
        window.close()
      }),
    )
    this.page(
      actions,
      undefined,
      Math.max(
        0,
        actions.findIndex(node => node.textContent === focus),
      ),
    )
    const vote = game.root.querySelector('.srb-restart-vote')
    if (vote) dialog.append(vote)
  }

  exit(main: boolean) {
    const { game, dialog } = this
    dialog.close()
    if (this.previous) {
      if (game.phase === 'menu') return this.previous()
      if (game.phase === 'garage') game.picker.close()
      if (game.phase === 'party') {
        game.partyMenu.close()
        if (!game.online) game.connection.command('leave')
      }
      game.creating = false
      game.tracks.hidden = game.modes.hidden = true
    }
    game.returnToMenu(main)
  }

  restart = () => {
    const { game, dialog } = this
    if (game.online) return
    dialog.close()
    clearActivity(game)
    if (game.story) game.story.restart()
    else beginDrive(game, game.garage.selected, game.race.unlimited)
  }

  message(text: string, back: () => void) {
    const note = document.createElement('p')
    note.setAttribute('role', 'alert')
    note.textContent = text
    this.page([note, button('Back', back)], back, 1)
  }

  async slots(fresh: boolean) {
    const { game, dialog } = this
    const profile = game.player.profile
    if (!profile || !game.story) return
    const back = () => this.main(fresh ? 'New Game' : 'Load Game')
    const pending = button('Back', back)
    this.page([pending], back)
    try {
      const saves = await listStorySaves(profile)
      if (!dialog.open || !dialog.contains(pending) || game.active.aborted) return
      if (fresh) {
        const free = [1, 2, 3].find(slot => !saves.some(save => save.slot === slot))
        if (free) return this.switchCampaign(free, 0)
      } else if (!saves.length) return this.message('No Story save is available.', back)
      const list = (focus = 0) => {
        const slots = saves.map((save, i) => {
          const slot = button(`${fresh ? 'Replace' : 'Load'} campaign ${save.slot} · ${save.state.resumeBeat}`, () => {
            if (!fresh) return void this.switchCampaign(save.slot)
            const cancel = () => list(i)
            const warning = document.createElement('p')
            warning.textContent = `Replace campaign ${save.slot}? Its progress will be deleted.`
            this.page(
              [warning, button('Cancel', cancel), button('Replace', () => void this.switchCampaign(save.slot, save.revision))],
              cancel,
              1,
            )
          })
          slot.dataset.campaign = ''
          return slot
        })
        this.page([...slots, button('Back', back)], back, focus)
      }
      list()
    } catch {
      if (dialog.open && dialog.contains(pending)) this.message('Story saves could not be loaded.', back)
    }
  }

  async switchCampaign(slot: number, replaceRevision?: number) {
    const { game, dialog } = this
    const profile = game.player.profile
    if (!profile || !game.story) return
    let selected: StorySave
    const progress = document.createElement('p')
    progress.textContent = replaceRevision === undefined ? 'Loading…' : 'Saving…'
    this.page([progress], () => {})
    try {
      if (replaceRevision === undefined) selected = await activateStorySave(profile, slot)
      else {
        const state = newCampaign(profile.id)
        await writeStorySave(profile, state, slot, replaceRevision)
        selected = { state, slot, savedAt: Date.now() }
      }
    } catch {
      return this.message('Campaign unavailable. Check the list again.', () => this.main())
    }
    if (!dialog.open || game.active.aborted) return
    dialog.close()
    clearActivity(game)
    game.story.dispose()
    game.story = undefined
    game.phase = 'menu'
    await openStory(game, selected)
  }
}
