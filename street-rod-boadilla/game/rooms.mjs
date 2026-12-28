import { gameOrigin, validProfile } from './request.mjs'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { aiChannel } from './ai-channel.mjs'

const capacity = 6
const presenceMs = 15_000
const startDelayMs = 3_000
const resultsMs = 120_000
const restartVoteMs = 20_000
const bodyLimit = 16_384
const cars = new Set(['hatch', 'torino', 'mini'])
const outcomes = new Set(['finish', 'wreck', 'timeout', 'falseStart', 'engine'])
const lobbyActions = new Set(['car', 'ready', 'kick', 'start', 'addAI'])
const voteActions = new Set(['voteRestart', 'castRestartVote'])
const actions = new Set(['poll', 'create', 'join', 'leave', 'drive', 'finish', 'rtc', ...lobbyActions, ...voteActions])
const drivers = ['Vega', 'Luna', 'Cruz', 'Ríos', 'Sol'].map((nickname, i) => ({ nickname, car: 'mini', plate: 'AI-0' + (i + 1) }))
const poseLimits = { x: 20_000, z: 20_000, y: 3_000, heading: 1_000_000, vx: 200, vz: 200, speed: 200, steering: 1 }
const invalid = (status, error) => ({ status, body: { error } })

function validPose(pose) {
  return (
    typeof pose?.grace === 'boolean' &&
    pose.speed >= 0 &&
    Object.entries(poseLimits).every(([key, limit]) => Number.isFinite(pose[key]) && Math.abs(pose[key]) <= limit)
  )
}

export function roomService(...args) {
  return new RoomServiceSession(...args).api()
}

class RoomServiceSession {
  sessions = new Map()
  rooms = new Map()
  closed = false
  prepared = new Set()
  loading = new Set()
  constructor(
    catalogue = new URL('../public/tracks/index.json', import.meta.url),
    makeWorker = () => new Worker(new URL('./ai-worker.mjs', import.meta.url)),
  ) {
    this.makeWorker = makeWorker

    const { tracks } = JSON.parse(readFileSync(catalogue, 'utf8'))
    this.budgets = new Map(tracks.map(track => [track.id, track.race.seconds.reduce((total, seconds) => total + seconds, 0)]))

    this.cleanup = setInterval(() => this.sweep(Date.now()), presenceMs)
    this.cleanup.unref()
  }

  prepare = track => {
    if (this.prepared.has(track) || this.loading.has(track)) return
    if (!this.worker) {
      this.worker = this.makeWorker()
      this.worker.on('message', message => {
        if (message.type === 'ready') {
          this.loading.delete(message.track)
          this.prepared.add(message.track)
          for (const room of this.rooms.values())
            if (room.track === message.track) {
              for (const player of room.players) if (player.ai) player.ready = true
            }
          return
        }
        const room = this.rooms.get(message.id)
        if (!room || room.startAt === undefined || (message.restartVersion ?? 0) !== (room.restartVersion ?? 0)) return
        for (const update of message.players) {
          const bot = room.players.find(player => player.ai && player.id === update.id)
          if (!bot || bot.result) continue
          Object.assign(bot, update)
          const packet = JSON.stringify({ room: room.id, ...update })
          for (const player of room.players) player.link?.send(packet)
        }
        this.settle(room, Date.now())
      })
      this.worker.on('error', error => {
        console.error('Multiplayer AI unavailable', error)
        this.worker = undefined
        this.prepared.clear()
        this.loading.clear()
        for (const room of this.rooms.values()) {
          if (room.startAt === undefined) room.players = room.players.filter(player => !player.ai)
          else {
            for (const player of room.players) if (player.ai) player.result ??= { outcome: 'left', elapsed: 0 }
            this.settle(room, Date.now())
          }
        }
      })
    }
    this.loading.add(track)
    this.worker.postMessage({ type: 'prepare', track })
  }

  sendHuman = (room, player) => {
    if (room.aiRace)
      this.worker?.postMessage({
        type: 'human',
        id: room.id,
        driver: player.id,
        pose: player.result ? undefined : player.pose,
        poseAt: player.poseAt,
      })
  }

  closeRoom = room => {
    if (room.aiRace) this.worker?.postMessage({ type: 'stop', id: room.id })
    this.rooms.delete(room.id)
    for (const { session, link } of room.players) {
      link?.close()
      if (session) session.room = undefined
    }
  }

  settle = (room, now) => {
    if (room.players.every(player => player.result)) room.closeAt ??= now + resultsMs
  }

  leave = (session, now, sweeping = false) => {
    const room = session?.room
    if (!room) return
    const index = room.players.findIndex(player => player.session === session)
    room.players[index].link?.close()
    delete room.players[index].link
    session.room = undefined
    if (room.startAt === undefined) {
      room.players.splice(index, 1)
      const next = room.players.findIndex(player => player.session)
      if (next > 0) room.players.unshift(...room.players.splice(next, 1))
    } else {
      // Keep the starting order and results even after a driver disconnects.
      const player = room.players[index]
      delete player.session
      delete player.pose
      delete player.poseAt
      player.result ??= { outcome: 'left', elapsed: 0 }
      this.sendHuman(room, player)
      this.settle(room, now)
    }
    if (!sweeping) this.resolveVote(room, now)
    if (!room.players.some(player => player.session)) this.closeRoom(room)
  }

  sweep = now => {
    for (const [token, session] of this.sessions) {
      if (now - session.seenAt < presenceMs) continue
      this.leave(session, now, true)
      this.sessions.delete(token)
    }
    for (const room of this.rooms.values()) {
      if (room.closeAt !== undefined && now >= room.closeAt) this.closeRoom(room)
      this.resolveVote(room, now)
    }
  }

  arrive = (profile, now) => {
    const session = { id: randomUUID(), token: profile.id, seenAt: now }
    this.sessions.set(profile.id, session)
    return session
  }

  join = (room, session, { nickname, plate }) => {
    session.room = room
    room.players.push({ id: session.id, nickname, plate, ready: false, car: 'hatch', session })
  }

  snapshot = (session, now) => {
    const body = {
      now,
      self: session.id,
      rooms: [...this.rooms.values()]
        .filter(room => room.startAt === undefined)
        .map(room => ({
          id: room.id,
          host: room.players[0].nickname,
          track: room.track,
          count: room.players.length,
          full: room.players.length >= capacity ? true : undefined,
        })),
    }
    const room = session.room
    if (room)
      body.room = {
        id: room.id,
        host: room.players[0].id,
        track: room.track,
        startAt: room.startAt,
        restartVersion: room.restartVersion ?? 0,
        vote: this.publicVote(room),
        players: room.players.map(({ id, nickname, plate, ready, car, ai, pose, poseAt, result }) => ({
          id,
          nickname,
          plate,
          ready,
          car,
          ai,
          pose: ai && session.udp ? undefined : pose,
          poseAt,
          result,
        })),
      }
    if (session.notice) {
      const room = this.rooms.get(session.notice.id)
      if (room && room.startAt === undefined) body.notice = session.notice
      delete session.notice
    }
    if (session.kicked) {
      body.kicked = true
      delete session.kicked
    }
    return { status: 200, body }
  }

  exchange = ({ profile, action, value, pose, result, udp, restartVersion, proposal }, now) => {
    this.sweep(now)
    let session = this.sessions.get(profile.id)
    if (session) {
      session.seenAt = now
      session.udp = udp === true
    }
    const room = session?.room
    if (action === 'poll') return this.snapshot(session ?? this.arrive(profile, now), now)
    if (action === 'leave') {
      this.leave(session, now)
      return this.snapshot(session ?? this.arrive(profile, now), now)
    }
    if (action === 'create') {
      if (!this.budgets.has(value)) return invalid(400, 'Unknown track.')
      if (room) return invalid(409, 'Leave your room first.')
      session = this.joinSession(profile, value, now, session)
      return this.snapshot(session, now)
    }
    if (action === 'join') {
      if (typeof value !== 'string') return invalid(400, 'Choose a room.')
      const target = this.rooms.get(value)
      if (!target) return invalid(404, 'Room no longer exists.')
      if (target.startAt !== undefined) return invalid(409, 'This race has already started.')
      if (room === target) return this.snapshot(session, now)
      if (room) return invalid(409, 'Leave your room first.')
      if (target.banned.has(profile.id)) return invalid(403, 'You were removed from this room.')
      if (target.players.length >= capacity) return invalid(409, 'This room is full.')
      session ??= this.arrive(profile, now)
      this.join(target, session, profile)
      return this.snapshot(session, now)
    }
    if (!room) return invalid(409, 'Join a room first.')
    const player = room.players.find(player => player.session === session)
    if (action === 'rtc') return this.negotiate(session, room, player, value)
    if (restartVersion !== undefined && restartVersion !== (room.restartVersion ?? 0)) return this.snapshot(session, now)
    if (proposal !== undefined && room.vote?.startedAt !== proposal) return this.snapshot(session, now)
    if (voteActions.has(action)) return this.voteCommand(action, room, player, value, now) ?? this.snapshot(session, now)
    if (lobbyActions.has(action)) {
      if (room.startAt !== undefined) return invalid(409, 'This race has already started.')
    } else {
      if (room.startAt === undefined || now < room.startAt) return invalid(409, 'The race has not started.')
      if (player.result) return invalid(409, 'You have already finished this race.')
    }
    const request = { action, room, player, session, value, pose, result, udp, now, profile }
    const error = lobbyActions.has(action) ? this.lobbyCommand(request) : this.raceCommand(request)
    return error ?? this.snapshot(session, now)
  }
  negotiate(session, room, player, value) {
    if (
      typeof value !== 'string' ||
      !/^m=application .*UDP\/DTLS\/SCTP webrtc-datachannel\r?$/m.test(value) ||
      value.match(/^m=/gm)?.length !== 1
    )
      return invalid(400, 'Invalid data channel.')
    if (!room.players.some(p => p.ai) || player.connecting || player.link) return invalid(409, 'Channel unavailable.')
    player.connecting = true
    return aiChannel(value, link => {
      if (this.closed || session.room !== room) return false
      player.link = link
      return true
    })
      .then(
        answer => ({ status: 200, body: { answer } }),
        () => {
          delete player.link
          return invalid(503, 'Using room updates.')
        },
      )
      .finally(() => {
        delete player.connecting
      })
  }
  lobbyCommand({ action, room, player, session, value, now, profile }) {
    switch (action) {
      case 'addAI': {
        if (room.players[0] !== player) return invalid(403, 'Only the host can add AI.')
        if (room.players.length >= capacity) return invalid(409, 'This room is full.')
        const driver = drivers.find(slot => !room.players.some(p => p.ai && p.plate === slot.plate))
        this.prepare(room.track)
        room.players.push({ ...driver, id: randomUUID(), ai: true, ready: this.prepared.has(room.track) })
        break
      }
      case 'car':
        if (!cars.has(value)) return invalid(400, 'Unknown car.')
        if (player.car !== value) {
          player.car = value
          player.ready = false
        }
        break
      case 'ready':
        player.ready = !player.ready
        break
      case 'kick': {
        if (room.players[0] !== player) return invalid(403, 'Only the host can remove a player.')
        const target = room.players.find(other => other !== player && other.id === value)
        if (!target) return invalid(400, 'Choose another player in this room.')
        if (target.ai) {
          this.removePlayer(room, target)
          break
        }
        const removed = target.session
        room.banned.add(removed.token)
        this.leave(removed, now)
        removed.kicked = true
        break
      }
      case 'start':
        if (room.players[0] !== player) return invalid(403, 'Only the host can start the race.')
        if (room.players.length < 2 || room.players.some(player => !player.ready)) {
          return invalid(409, 'At least two players must be ready, and everyone in the room must be ready.')
        }
        room.startAt = now + startDelayMs
        if (room.players.some(p => p.ai)) {
          room.aiRace = true
          this.sendGridUpdate(room)
        }
        break
    }
  }
  raceCommand({ action, room, player, pose, result, udp, now }) {
    switch (action) {
      case 'drive': {
        if (!validPose(pose)) return invalid(400, 'Invalid car position.')
        const { x, z, y, heading, vx, vz, speed, steering, grace } = pose
        player.pose = { id: player.id, car: player.car, x, z, y, heading, vx, vz, speed, steering, grace }
        player.poseAt = now
        this.sendHuman(room, player)
        break
      }
      case 'finish': {
        const { outcome, elapsed } = result ?? {}
        if (!outcomes.has(outcome) || !Number.isFinite(elapsed) || elapsed < 0 || elapsed > this.budgets.get(room.track) + 1) {
          return invalid(400, 'Invalid race result.')
        }
        player.result = { outcome, elapsed }
        this.sendHuman(room, player)
        this.settle(room, now)
        break
      }
    }
  }

  voteCommand(action, room, player, value, now) {
    const electorate = room.players.filter(candidate => candidate.session)
    if (action === 'voteRestart') {
      if (room.startAt === undefined || now < room.startAt) return invalid(409, 'Start the race before proposing a restart.')
      if (room.vote?.status === 'open' && now < room.vote.expiresAt) return undefined
      room.vote = {
        proposer: player.id,
        startedAt: now,
        expiresAt: now + restartVoteMs,
        votes: new Map([[player.id, 'yes']]),
        status: 'open',
      }
    } else {
      if (value !== 'yes' && value !== 'no') return invalid(400, 'Cast yes or no.')
      if (room.vote?.status !== 'open' || now >= room.vote.expiresAt) return invalid(409, 'There is no open restart vote.')
      if (!electorate.some(candidate => candidate === player)) return invalid(403, 'Only connected drivers can vote.')
      if (!room.vote.votes.has(player.id)) room.vote.votes.set(player.id, value)
    }
    this.resolveVote(room, now)
  }

  resolveVote(room, now) {
    const vote = room.vote
    if (!vote || vote.status !== 'open') return
    const electorate = room.players.filter(player => player.session)
    const yes = electorate.filter(player => vote.votes.get(player.id) === 'yes').length
    const no = electorate.filter(player => vote.votes.get(player.id) === 'no').length
    const threshold = Math.floor(electorate.length / 2) + 1
    if (now >= vote.expiresAt) vote.status = 'expired'
    else if (yes >= threshold && electorate.length >= 2) {
      vote.status = 'approved'
      room.closeAt = undefined
      room.restartVersion = (room.restartVersion ?? 0) + 1
      room.startAt = now + startDelayMs
      for (const player of room.players) {
        delete player.pose
        delete player.poseAt
        if (player.session || player.ai) delete player.result
      }
      if (room.aiRace) {
        this.worker?.postMessage({ type: 'stop', id: room.id })
        this.sendGridUpdate(room)
      }
    } else if (electorate.length < 2 || no > electorate.length - threshold) vote.status = 'rejected'
  }

  publicVote(room) {
    const vote = room.vote
    if (!vote) return undefined
    return {
      proposer: room.players.find(player => player.id === vote.proposer)?.nickname ?? 'A driver',
      startedAt: vote.startedAt,
      expiresAt: vote.expiresAt,
      status: vote.status,
      eligible: room.players.filter(player => player.session).length,
      votes: room.players
        .filter(player => player.session && vote.votes.has(player.id))
        .map(player => ({ id: player.id, nickname: player.nickname, choice: vote.votes.get(player.id) })),
    }
  }

  onClose = () => {
    this.closed = true
    this.worker?.terminate()
    for (const room of this.rooms.values()) for (const player of room.players) player.link?.close()
    clearInterval(this.cleanup)
    this.sessions.clear()
    this.rooms.clear()
  }

  onHandle = async (req, res, next) => {
    if (req.url !== '/api/rooms') return next()
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json')
    function end({ status, body }) {
      res.statusCode = status
      res.end(JSON.stringify(body))
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      return end(invalid(405, 'Use POST for room requests.'))
    }
    if (!gameOrigin(req.headers)) return end(invalid(403, 'Send room requests from the game origin.'))
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
      return end(invalid(415, 'Use JSON for room requests.'))
    }
    let data
    try {
      const chunks = []
      let bytes = 0
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        bytes += chunk.length
        if (bytes > bodyLimit) return end(invalid(413, 'Room request is too large.'))
        chunks.push(chunk)
      }
      data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      return end(invalid(400, 'Invalid JSON.'))
    }
    if (this.closed) return end(invalid(503, 'Room service is closed.'))
    const { profile, action } = data ?? {}
    if (!validProfile(profile)) {
      return end(invalid(400, 'Invalid driver profile.'))
    }
    if (!actions.has(action)) return end(invalid(400, 'Unknown room action.'))
    end(await this.exchange(data, Date.now()))
  }

  api() {
    return { close: this.onClose, handle: this.onHandle }
  }

  sendGridUpdate(room) {
    this.worker.postMessage({
      type: 'start',
      id: room.id,
      restartVersion: room.restartVersion ?? 0,
      track: room.track,
      startAt: room.startAt,
      players: room.players.map(({ id, car, ai }) => ({ id, car, ai })),
    })
  }

  joinSession(profile, value, now, session) {
    session ??= this.arrive(profile, now)
    const created = { id: randomUUID(), track: value, players: [], banned: new Set() }
    this.rooms.set(created.id, created)
    this.join(created, session, profile)
    for (const other of this.sessions.values()) {
      if (other !== session) other.notice = { id: created.id, nickname: profile.nickname }
    }
    return session
  }

  removePlayer(room, target) {
    room.players.splice(room.players.indexOf(target), 1)
    if (!room.players.some(p => p.ai))
      for (const p of room.players) {
        p.link?.close()
        delete p.link
      }
  }
}
