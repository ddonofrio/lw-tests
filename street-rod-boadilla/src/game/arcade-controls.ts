import * as THREE from 'three'
import type { ArcadeSession } from './arcade-session.ts'
import { createMultiplayerMenu } from './multiplayer-menu.ts'
import { raceConnection, drivingPose, type RoomState, pulloutSeconds } from './multiplayer.ts'
import { drivingControls } from './controls.ts'
import { radioTitles } from './arcade-settings.ts'
import { escapeMenu } from './arcade-menu.ts'
import { shiftIndicator } from './shift-indicator.ts'
import { canShift, requestShift, lockedRpm } from './course.ts'
import { carPhysics } from './car-physics.ts'
import type { Aloft } from './chase.ts'

export function connectParty(game: ArcadeSession) {
  const partyMenu = createMultiplayerMenu(game.root, game.modes, game.active, game.partyAction)
  const connection = raceConnection(game.active, {
    identity: () => game.player.profile,
    inMenu: () => partyMenu.visible,
    pose: () => (game.online && game.driving() ? drivingPose(game.online.self, game.drive) : undefined),
    receive: game.receiveRoom,
    correction: (packet, age) => game.rivals?.correct(packet, age),
    error: message => partyMenu.error(message),
  })
  game.active.addEventListener('abort', () => game.rivals?.dispose(), { once: true })
  return { partyMenu, connection }
}

export function bindControls(game: ArcadeSession) {
  const controls = drivingControls(game.canvas, game.active, {
    acceptsKeys: game.acceptsKeys,
    inputChanged: game.queueInput,
    radio: {
      available: () =>
        !game.paused &&
        !document.hidden &&
        game.options.hidden &&
        !game.stagedScene &&
        ((!game.story && game.phase === 'pullout') || game.driving()) &&
        game.music.station !== undefined,
      isOpen: () => game.radioOpen,
      command(command) {
        if (command === 'toggle') {
          if (game.radioOpen) return game.closeRadio()
          game.radioOpen = true
        } else if (command === 'volumeUp' || command === 'volumeDown') {
          const percent = game.musicVolumeSlider.valueAsNumber + (command === 'volumeUp' ? 10 : -10)
          game.musicVolumeSlider.valueAsNumber = Math.max(0, Math.min(100, percent))
          game.updateVolume(game.musicVolumeSlider)
        } else {
          game.music.cycle(command === 'previous' ? -1 : 1)
        }
        const station = game.music.station
        if (station !== undefined) game.raceHud.showRadio(radioTitles[station], game.volumes.music, command)
      },
    },
    escape: () => escapeMenu(game),
  })
  return { controls }
}

export function bindShifter(game: ArcadeSession) {
  const shifter = shiftIndicator(game.root, game.active, {
    canvas: game.canvas,
    acceptsShift: () => game.driving() || game.drivingReport(),
    canEngage: gear => canShift(game.drive, gear),
    sensitivity: () => game.shiftSensitivity,
    mechanicalRpm: () => carPhysics[game.drive.model].mechanicalRpm,
    gear: () => game.selectedGear,
    clutch: held => {
      game.clutchHeld = held
      if (held) game.raceHud.clearShift()
      game.queueInput(game.controls.read())
    },
    shift: next => {
      if (game.drivingReport()) {
        requestShift(game.drive, next)
        game.selectedGear = game.drive.gear
        return
      }
      // The selector can reopen before the previous release reaches its physics tick.
      game.selectedGear = next
      game.simulation.queue(performance.now(), next)
    },
    forecastRpm: gear => (game.drivingReport() ? 0 : lockedRpm(game.drive.forwardSpeed, gear, game.drive.model)),
  })
  return { shifter }
}

export function bindTracks(game: ArcadeSession) {
  game.compete.addEventListener('click', game.chooseSolo, { signal: game.active })
  game.warmUp.addEventListener('click', game.chooseSolo, { signal: game.active })
  for (const circuit of game.circuits)
    circuit.trackButton.addEventListener(
      'click',
      () => {
        if (game.phase !== 'track') return
        game.tracks.hidden = true
        if (game.creating) {
          game.creating = false
          game.phase = 'party'
          game.partyMenu.open()
          game.connection.command('create', circuit.entry.id)
          void game.player.sync(circuit.entry.id)
          return
        }
        game.selectCircuit(circuit)
        game.phase = 'garage'
        if (!game.warmup) void game.player.sync(game.entry.id)
        game.picker.open(game.parked.position)
      },
      { signal: game.active },
    )
}

export function bindAudio(game: ArcadeSession) {
  window.addEventListener(
    'keydown',
    event => {
      if (event.code !== 'KeyQ') game.retryAudio(event)
    },
    { signal: game.active },
  )
  game.root.addEventListener('pointerdown', game.retryAudio, { signal: game.active })
}

export function bindVisibility(game: ArcadeSession) {
  document.addEventListener('visibilitychange', game.pause, { signal: game.active })
  window.addEventListener(
    'blur',
    () => {
      game.blurred = true
      game.pause()
    },
    { signal: game.active },
  )
  window.addEventListener(
    'focus',
    () => {
      game.blurred = false
    },
    { signal: game.active },
  )
  game.canvas.addEventListener('webglcontextlost', game.pause, { signal: game.active })
  game.active.addEventListener('abort', () => clearTimeout(game.timer), { once: true })
}

export function cameraTargets() {
  // From the road under the tyres to the centre of the car, less its height when it stands.
  const middle = new THREE.Vector3(),
    aloft: Aloft = { flying: false, x: 0, y: 0, z: 0, altitude: 0 }
  const star = { centre: new THREE.Vector3(), nose: new THREE.Vector3() }
  return { middle, aloft, star }
}

export function setPace(game: ArcadeSession, rate: number) {
  game.simulation.setRate(performance.now(), rate)
  game.sound.slow(rate)
}

export function partyAction(game: ArcadeSession, name: string, value?: string) {
  if (name === 'open' && game.phase === 'menu') {
    game.modes.hidden = true
    game.phase = 'party'
    game.partyMenu.open()
    game.connection.command('poll')
  } else if (name === 'close') {
    game.partyMenu.close()
    game.showModes(true)
  } else if (name === 'create') {
    game.creating = true
    game.partyMenu.close()
    game.phase = 'track'
    game.tracks.hidden = false
    game.trackButton.focus({ preventScroll: true })
  } else if (game.phase === 'party') {
    if (name === 'ready') {
      // Unlock sound on a user gesture, before the host starts a remote race.
      game.sound.play(game.drive, true)
      game.sound.pause()
    }
    if (name === 'leave') game.online = undefined
    game.connection.command(name, value)
  }
}

export function receiveRoom(game: ArcadeSession, state: RoomState, start?: number) {
  if (state.notice) game.partyMenu.notice(state.notice.nickname)
  if (state.kicked) game.partyMenu.error('Removed from race')
  const { room, self } = state
  if (game.online && game.phase !== 'party') {
    if (room && room.id === game.online.room.id) {
      game.online.room = room
      game.rivals?.receive(room, state.now)
    } else if (game.phase === 'driving' || game.phase === 'pullout') {
      game.partyMenu.error('Race disconnected')
      game.returnToMenu()
    }
    return
  }
  const label = (id: string) => game.races.find(row => row.entry.id === id)?.entry.name ?? id
  const next = {
    self,
    rooms: state.rooms.map(row => ({ ...row, track: label(row.track) })),
    room: room && { ...room, track: label(room.track) },
  }
  const serialized = JSON.stringify(next)
  if (serialized !== game.menuState) {
    game.partyMenu.update(next)
    game.menuState = serialized
  }
  if (game.phase !== 'party') return
  if (!room || start === undefined) {
    game.online = undefined
    return
  }
  if (game.online) {
    game.online.room = room
    return
  }
  const index = room.players.findIndex(row => row.id === self)
  const circuit = game.circuits.find(row => row.entry.id === room.track)
  if (!circuit || index < 0 || performance.now() > start + pulloutSeconds * 1000) {
    game.connection.command('leave')
    return
  }
  game.selectCircuit(circuit)
  void game.player.sync(room.track)
  game.online = { room, self, start, index, onGrid: true }
}
