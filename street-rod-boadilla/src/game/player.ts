import { paceForTrack, raceStandings, type raceScore, type Records } from './score.ts'
import { mainPage } from './score-show.ts'
import { extraPages, readHistory, updateHistory, type MenuPage, type TrackHistory } from './track-records.ts'

function localDay() {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-')
}

const profileKey = 'street-rod-boadilla:driver:v1'
const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
export type Profile = { id: string; nickname: string; plate: string }
type Pace = Records & { history: TrackHistory }
type Saved = Pace & { rivals: Pace }
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
const recordsKey = (id: string, track: string) => `${profileKey}:${id}:${track}`

export function clipText(value: string, limit: number) {
  for (const { index } of characters.segment(value)) {
    if (limit-- === 0) return value.slice(0, index)
  }
  return value
}

function validField(value: unknown, limit: number) {
  return typeof value === 'string' && !!value.trim() && clipText(value, limit) === value
}

function isProfile(value: unknown): value is Profile {
  return !!value && typeof value === 'object' && 'id' in value && typeof value.id === 'string' && !!value.id
    && 'nickname' in value && validField(value.nickname, 16) && 'plate' in value && validField(value.plate, 10)
}

function isRecords(value: unknown): value is Records {
  const valid = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
  return !!value && typeof value === 'object'
    && 'time' in value && valid(value.time) && 'score' in value && valid(value.score)
}

function browserStore() {
  try { return window.localStorage } catch { return undefined }
}

function parse(value: string | null | undefined): unknown {
  try { return JSON.parse(value ?? 'null') }
  catch { return undefined }
}

export function sharedPlayer(store: Store | undefined = browserStore(), send = fetch) {
  return localPlayer(store, send)
}

export function localPlayer(store: Store | undefined = browserStore(), send?: typeof fetch) {
  // Storage may be disabled or full. Keep a working session even in that case.
  const memory = new Map<string, string>()
  function read(key: string): unknown {
    try { return parse(memory.get(key) ?? store?.getItem(key)) }
    catch { return undefined }
  }
  function readRecords(key: string): Saved | undefined {
    const stored = read(key)
    if (!isRecords(stored)) return
    const history = readHistory('history' in stored ? stored.history : undefined)
    // Migrate old personal bests once. Subsequent runs race the same field.
    const seed = 'rivals' in stored && isRecords(stored.rivals) ? stored.rivals : stored
    const rivals = { time: seed.time, score: seed.score, history: readHistory('history' in seed ? seed.history : undefined) }
    return { time: stored.time, score: stored.score, history, rivals }
  }
  function write(key: string, data: Profile | Saved) {
    const json = JSON.stringify(data)
    try {
      if (store && (key === profileKey || !send)) {
        store.setItem(key, json)
        memory.delete(key)
        return
      }
    } catch { /* Fall back to the current session. */ }
    memory.set(key, json)
  }
  const saved = read(profileKey)
  let replay: { track: string; day: string; pages: MenuPage[] } | undefined
  let profile = isProfile(saved) ? saved : undefined
  type Peer = Pace & Pick<Profile, 'nickname' | 'plate'>
  type Snapshot = { day: string; own?: Pace; peers: Peer[] }
  const fields = new Map<string, Snapshot>()
  const queued = new Map<string, unknown[]>()
  const syncing = new Map<string, Promise<boolean>>()
  const randomId = () => crypto.getRandomValues(new Uint32Array(4)).join('-')

  async function exchange(body: object) {
    const response = await send!('./api/scores', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), mode: 'same-origin', cache: 'no-store', keepalive: true,
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) throw Error('Score service returned ' + response.status)
    return response.json()
  }

  function sync(track: string): Promise<boolean> {
    if (!send || !profile) return Promise.resolve(false)
    const active = syncing.get(track)
    if (active) return active
    const current = profile
    const key = recordsKey(current.id, track)
    const queue = queued.get(track) ?? []
    queued.set(track, queue)
    const task = (async () => {
      let legacy
      try { legacy = parse(store?.getItem(key)) } catch { /* Storage is optional. */ }
      if (!isRecords(legacy)) legacy = undefined
      let result: Snapshot
      do {
        const run = queue[0]
        result = await exchange({ profile: current, track, legacy, run })
        if (profile !== current || !Array.isArray(result.peers) || !result.day) return false
        if (run) queue.shift()
        if (legacy && result.own) {
          try { store?.removeItem(key) } catch { /* The same import is idempotent. */ }
          legacy = undefined
        }
      } while (queue.length)
      const changed = JSON.stringify(fields.get(track)) !== JSON.stringify(result)
      fields.set(track, result)
      if (result.own) memory.set(key, JSON.stringify({ ...result.own, rivals: { ...paceForTrack(track), history: readHistory(undefined) } }))
      return changed
    })().catch(() => false).finally(() => syncing.delete(track))
    syncing.set(track, task)
    return task
  }
  return {
    sync,
    async removeRemote() {
      if (!send || !profile) return true
      try {
        await Promise.all(syncing.values())
        return (await exchange({ profile, remove: true })).removed === true
      } catch { return false }
    },
    get profile() { return profile },
    menu(track: string, budgets: readonly number[]) {
      if (!profile) return []
      const { day = localDay(), peers = [] } = fields.get(track) ?? {}
      if (replay?.track === track) {
        const previous = replay
        replay = undefined
        if (previous.day === day) return previous.pages
      }
      const saved = readRecords(recordsKey(profile.id, track))
      const { times, scores } = raceStandings(track, profile, saved, saved?.rivals, peers)
      return [
        mainPage({ times: { before: times, after: times }, scores: { before: scores, after: scores } }),
        ...extraPages(track, profile, saved?.history ?? readHistory(undefined), undefined, budgets, day, saved?.rivals, peers),
      ]
    },
    register(nickname: string, plate: string) {
      if (!validField(nickname, 16) || !validField(plate, 10)) throw new Error('Invalid driver details.')
      const id = randomId()
      replay = undefined
      profile = { id, nickname, plate }
      write(profileKey, profile)
      return profile
    },
    forget(confirm: () => boolean) {
      const current = profile
      if (!current || !confirm() || profile !== current) return false
      const prefix = recordsKey(current.id, '')
      if (store) {
        try {
          const marks: string[] = []
          for (let index = 0; index < store.length; index++) {
            const key = store.key(index)
            if (key?.startsWith(prefix)) marks.push(key)
          }
          // Removing a key changes the indices. Collect the marks first and delete the license last.
          for (const key of marks) store.removeItem(key)
          const stored = parse(store.getItem(profileKey))
          if (isProfile(stored) && stored.id === current.id) store.removeItem(profileKey)
        } catch { return false }
      }
      for (const key of memory.keys()) if (key.startsWith(prefix)) memory.delete(key)
      memory.delete(profileKey)
      profile = undefined
      replay = undefined
      return true
    },
    finish(track: string, run: ReturnType<typeof raceScore>, elapsed: number, budgets: readonly number[], splits: readonly number[] = [], finishSpeed?: number,
      { ranked = true } = {}) {
      if (!profile) throw new Error('Missing local driver.')
      const key = recordsKey(profile.id, track)
      const old = readRecords(key)
      const { day = localDay(), peers = [] } = fields.get(track) ?? {}
      const rivals = old?.rivals ?? { ...paceForTrack(track), history: readHistory(undefined) }
      // An unlimited circuit still has sectors. None carries a spare-time award.
      if (!budgets.length) budgets = Array(splits.length + 1).fill(0)
      const { records, summary } = run.finish(profile, old, elapsed, budgets, track, rivals)
      if (peers.length) {
        const before = raceStandings(track, profile, old, rivals, peers)
        const after = raceStandings(track, profile, records, rivals, peers)
        summary.times = { before: before.times, after: after.times }
        summary.scores = { before: before.scores, after: after.scores }
      }
      const previous = old?.history ?? readHistory(undefined)
      if (!ranked) {
        // Practice and Lab laps still get a tally, followed by the real daily boards.
        const pages = extraPages(track, profile, previous, undefined, budgets, day, rivals, peers).filter(page => page.daily)
        summary.times.after = summary.times.before
        summary.scores.after = summary.scores.before
        return { ...summary, pages }
      }
      const lap = {
        ...run.stats(), time: Math.round(elapsed * 1000), score: summary.total,
        splits: splits.map(split => Math.round(split * 1000)), finishKmh: Math.abs(finishSpeed ?? NaN) * 3.6,
      }
      const history = updateHistory(previous, old?.time, lap, budgets, day)
      const pages = [mainPage(summary), ...extraPages(track, profile, history, previous, budgets, day, rivals, peers)]
      replay = { track, day, pages }
      write(key, { ...records, history, rivals })
      if (send) {
        const queue = queued.get(track) ?? []
        queue.push({ ...lap, id: randomId() })
        queued.set(track, queue)
        void sync(track)
      }
      return { ...summary, pages }
    },
  }
}
