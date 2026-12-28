import type { GameSession } from './client-session.ts'
import { sharedPlayer } from './player.ts'
import { scoreMenu } from './score-menu.ts'
import type { Catalogue } from './client.ts'
import { setCarRegistration } from '../car-registration.ts'

export function mountStandings(game: GameSession) {
  const player = sharedPlayer()
  const showStandings = scoreMenu(game.modes, game.active)
  const boardSwitcher = document.createElement('nav')
  boardSwitcher.className = 'srb-score-tracks'
  boardSwitcher.setAttribute('aria-label', 'Standings by track')
  const boardButtons = game.races.map(row => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = row.entry.name
    button.addEventListener('click', () => game.showTrackScores(row.entry), { signal: game.active })
    boardSwitcher.append(button)
    return button
  })
  game.modes.querySelector('.srb-score-menu')!.prepend(boardSwitcher)
  game.browsing = game.entry
  return { player, showStandings, boardButtons }
}

export function refreshScores(game: GameSession) {
  const refresh = window.setInterval(() => {
    if (!game.modes.hidden && !document.hidden && game.player.profile) void game.refreshStandings(game.browsing)
  }, 10000)
  game.active.addEventListener('abort', () => clearInterval(refresh), { once: true })
}

export function applyProfile(game: GameSession) {
  if (game.player.profile) game.personalizeCar(game.player.profile.plate)
}

export async function refreshStandings(game: GameSession, chosen: Catalogue['tracks'][number]) {
  if ((await game.player.sync(chosen.id)) && !game.active.aborted && !game.modes.hidden && game.browsing === chosen) {
    game.showStandings(game.player.menu(chosen.id, chosen.race.seconds))
  }
}

export function showTrackScores(game: GameSession, chosen: Catalogue['tracks'][number]) {
  game.browsing = chosen
  game.boardButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(game.races[i].entry === chosen)))
  game.showStandings(game.player.menu(chosen.id, chosen.race.seconds))
  void game.refreshStandings(chosen)
}

export function personalizeCar(game: GameSession, plate: string) {
  for (const bay of game.garage.bays) setCarRegistration(bay.vehicle.group, plate)
}
