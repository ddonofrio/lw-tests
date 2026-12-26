import { gameOrigin, validProfile } from './request.mjs'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'

const capacity = 6
const presenceMs = 15_000
const startDelayMs = 3_000
const resultsMs = 120_000
const bodyLimit = 16_384
const cars = new Set(['hatch', 'torino', 'mini'])
const outcomes = new Set(['finish', 'wreck', 'timeout', 'falseStart', 'engine'])
const actions = new Set(['poll', 'create', 'join', 'car', 'ready', 'kick', 'start', 'leave', 'drive', 'finish'])
const lobbyActions = new Set(['car', 'ready', 'kick', 'start'])
const poseLimits = { x: 20_000, z: 20_000, y: 3_000, heading: 1_000_000, vx: 200, vz: 200, speed: 200, steering: 1 }
const invalid = (status, error) => ({ status, body: { error } })

function validPose(pose) {
  return typeof pose?.grace === 'boolean' && pose.speed >= 0 &&
    Object.entries(poseLimits).every(([key, limit]) => Number.isFinite(pose[key]) && Math.abs(pose[key]) <= limit)
}

export function roomService(catalogue = new URL('../public/tracks/index.json', import.meta.url)) {
  const { tracks } = JSON.parse(readFileSync(catalogue, 'utf8'))
  const budgets = new Map(tracks.map(track => [track.id, track.race.seconds.reduce((total, seconds) => total + seconds, 0)]))
  const sessions = new Map()
  const rooms = new Map()
  let closed = false

  function closeRoom(room) {
    rooms.delete(room.id)
    for (const { session } of room.players) {
      if (session) session.room = undefined
    }
  }

  function settle(room, now) {
    if (room.players.every(player => player.result)) room.closeAt ??= now + resultsMs
  }

  function leave(session, now) {
    const room = session?.room
    if (!room) return
    const index = room.players.findIndex(player => player.session === session)
    session.room = undefined
    if (room.startAt === undefined) {
      room.players.splice(index, 1)
    } else {
      // Keep the starting order and results even after a driver disconnects.
      const player = room.players[index]
      delete player.session
      delete player.pose
      delete player.poseAt
      player.result ??= { outcome: 'left', elapsed: 0 }
      settle(room, now)
    }
    if (!room.players.some(player => player.session)) closeRoom(room)
  }

  function sweep(now) {
    for (const [token, session] of sessions) {
      if (now - session.seenAt < presenceMs) continue
      leave(session, now)
      sessions.delete(token)
    }
    for (const room of rooms.values()) {
      if (room.closeAt !== undefined && now >= room.closeAt) closeRoom(room)
    }
  }

  const cleanup = setInterval(() => sweep(Date.now()), presenceMs)
  cleanup.unref()

  function arrive(profile, now) {
    const session = { id: randomUUID(), token: profile.id, seenAt: now }
    sessions.set(profile.id, session)
    return session
  }

  function join(room, session, { nickname, plate }) {
    session.room = room
    room.players.push({ id: session.id, nickname, plate, ready: false, car: 'hatch', session })
  }

  function snapshot(session, now) {
    const body = {
      now, self: session.id,
      rooms: [...rooms.values()].filter(room => room.startAt === undefined).map(room => ({
        id: room.id, host: room.players[0].nickname, track: room.track, count: room.players.length,
        full: room.players.length >= capacity ? true : undefined,
      })),
    }
    const room = session.room
    if (room) body.room = {
      id: room.id, host: room.players[0].id, track: room.track, startAt: room.startAt,
      players: room.players.map(({ id, nickname, plate, ready, car, pose, poseAt, result }) => ({
        id, nickname, plate, ready, car, pose, poseAt, result,
      })),
    }
    if (session.notice) {
      const room = rooms.get(session.notice.id)
      if (room && room.startAt === undefined) body.notice = session.notice
      delete session.notice
    }
    if (session.kicked) {
      body.kicked = true
      delete session.kicked
    }
    return { status: 200, body }
  }

  function exchange({ profile, action, value, pose, result }, now) {
    sweep(now)
    let session = sessions.get(profile.id)
    if (session) session.seenAt = now
    const room = session?.room
    if (action === 'poll') return snapshot(session ?? arrive(profile, now), now)
    if (action === 'leave') {
      leave(session, now)
      return snapshot(session ?? arrive(profile, now), now)
    }
    if (action === 'create') {
      if (!budgets.has(value)) return invalid(400, 'Unknown track.')
      if (room) return invalid(409, 'Leave your room first.')
      session ??= arrive(profile, now)
      const created = { id: randomUUID(), track: value, players: [], banned: new Set() }
      rooms.set(created.id, created)
      join(created, session, profile)
      for (const other of sessions.values()) {
        if (other !== session) other.notice = { id: created.id, nickname: profile.nickname }
      }
      return snapshot(session, now)
    }
    if (action === 'join') {
      if (typeof value !== 'string') return invalid(400, 'Choose a room.')
      const target = rooms.get(value)
      if (!target) return invalid(404, 'Room no longer exists.')
      if (target.startAt !== undefined) return invalid(409, 'This race has already started.')
      if (room === target) return snapshot(session, now)
      if (room) return invalid(409, 'Leave your room first.')
      if (target.banned.has(profile.id)) return invalid(403, 'You were removed from this room.')
      if (target.players.length >= capacity) return invalid(409, 'This room is full.')
      session ??= arrive(profile, now)
      join(target, session, profile)
      return snapshot(session, now)
    }
    if (!room) return invalid(409, 'Join a room first.')
    const player = room.players.find(player => player.session === session)
    if (lobbyActions.has(action)) {
      if (room.startAt !== undefined) return invalid(409, 'This race has already started.')
    } else {
      if (room.startAt === undefined || now < room.startAt) return invalid(409, 'The race has not started.')
      if (player.result) return invalid(409, 'You have already finished this race.')
    }
    switch (action) {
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
        const removed = target.session
        room.banned.add(removed.token)
        leave(removed, now)
        removed.kicked = true
        break
      }
      case 'start':
        if (room.players[0] !== player) return invalid(403, 'Only the host can start the race.')
        if (room.players.length < 2 || room.players.some(player => !player.ready)) {
          return invalid(409, 'At least two players must be ready, and everyone in the room must be ready.')
        }
        room.startAt = now + startDelayMs
        break
      case 'drive': {
        if (!validPose(pose)) return invalid(400, 'Invalid car position.')
        const { x, z, y, heading, vx, vz, speed, steering, grace } = pose
        player.pose = { id: player.id, car: player.car, x, z, y, heading, vx, vz, speed, steering, grace }
        player.poseAt = now
        break
      }
      case 'finish': {
        const { outcome, elapsed } = result ?? {}
        if (!outcomes.has(outcome) || !Number.isFinite(elapsed) || elapsed < 0 || elapsed > budgets.get(room.track) + 1) {
          return invalid(400, 'Invalid race result.')
        }
        player.result = { outcome, elapsed }
        settle(room, now)
        break
      }
    }
    return snapshot(session, now)
  }

  return {
    close() {
      closed = true
      clearInterval(cleanup)
      sessions.clear()
      rooms.clear()
    },
    async handle(req, res, next) {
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
      if (closed) return end(invalid(503, 'Room service is closed.'))
      const { profile, action } = data ?? {}
      if (!validProfile(profile)) {
        return end(invalid(400, 'Invalid driver profile.'))
      }
      if (!actions.has(action)) return end(invalid(400, 'Unknown room action.'))
      end(exchange(data, Date.now()))
    },
  }
}
