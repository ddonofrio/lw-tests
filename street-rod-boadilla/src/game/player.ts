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
  return (
    !!value &&
    typeof value === 'object' &&
    'id' in value &&
    typeof value.id === 'string' &&
    !!value.id &&
    'nickname' in value &&
    validField(value.nickname, 16) &&
    'plate' in value &&
    validField(value.plate, 10)
  )
}

function isRecords(value: unknown): value is Records {
  const valid = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
  return !!value && typeof value === 'object' && 'time' in value && valid(value.time) && 'score' in value && valid(value.score)
}

function browserStore() {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

function parse(value: string | null | undefined): unknown {
  try {
    return JSON.parse(value ?? 'null')
  } catch {
    return undefined
  }
}

export function sharedPlayer(store: Store | undefined = browserStore(), send = fetch) {
  return localPlayer(store, send)
}

type Peer = Pace & Pick<Profile, 'nickname' | 'plate'>

type Snapshot = { day: string; own?: Pace; peers: Peer[] }
export function localPlayer(...args: ConstructorParameters<typeof LocalPlayerSession>) {
  return new LocalPlayerSession(...args).api()
}

class LocalPlayerSession {
  store
  send
  memory
  replay!: { track: string; day: string; pages: MenuPage[] } | undefined
  profile
  fields
  queued
  syncing
  randomId
  constructor(store: Store | undefined = browserStore(), send?: typeof fetch) {
    this.store = store
    this.send = send

    // Storage may be disabled or full. Keep a working session even in that case.
    this.memory = new Map<string, string>()
    const saved = this.read(profileKey)

    this.profile = isProfile(saved) ? saved : undefined
    this.fields = new Map<string, Snapshot>()
    this.queued = new Map<string, unknown[]>()
    this.syncing = new Map<string, Promise<boolean>>()
    this.randomId = () => crypto.getRandomValues(new Uint32Array(4)).join('-')
  }

  read = (key: string): unknown => {
    try {
      return parse(this.memory.get(key) ?? this.store?.getItem(key))
    } catch {
      return undefined
    }
  }

  readRecords = (key: string): Saved | undefined => {
    const stored = this.read(key)
    if (!isRecords(stored)) return
    const history = readHistory('history' in stored ? stored.history : undefined)
    // Migrate old personal bests once. Subsequent runs race the same field.
    const seed = 'rivals' in stored && isRecords(stored.rivals) ? stored.rivals : stored
    const rivals = { time: seed.time, score: seed.score, history: readHistory('history' in seed ? seed.history : undefined) }
    return { time: stored.time, score: stored.score, history, rivals }
  }

  write = (key: string, data: Profile | Saved) => {
    const json = JSON.stringify(data)
    try {
      if (this.store && (key === profileKey || !this.send)) {
        this.store.setItem(key, json)
        this.memory.delete(key)
        return
      }
    } catch {
      /* Fall back to the current session. */
    }
    this.memory.set(key, json)
  }

  exchange = async (body: object) => {
    const response = await this.send!('./api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      mode: 'same-origin',
      cache: 'no-store',
      keepalive: true,
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) throw Error('Score service returned ' + response.status)
    return response.json()
  }

  sync = (track: string): Promise<boolean> => {
    if (!this.send || !this.profile) return Promise.resolve(false)
    const active = this.syncing.get(track)
    if (active) return active
    const current = this.profile
    const key = recordsKey(current.id, track)
    const queue = this.queued.get(track) ?? []
    this.queued.set(track, queue)
    const task = (async () => {
      let legacy
      try {
        legacy = parse(this.store?.getItem(key))
      } catch {
        /* Storage is optional. */
      }
      if (!isRecords(legacy)) legacy = undefined
      let result: Snapshot
      do {
        const run = queue[0]
        result = await this.exchange({ profile: current, track, legacy, run })
        if (this.profile !== current || !Array.isArray(result.peers) || !result.day) return false
        if (run) queue.shift()
        if (legacy && result.own) {
          try {
            this.store?.removeItem(key)
          } catch {
            /* The same import is idempotent. */
          }
          legacy = undefined
        }
      } while (queue.length)
      const changed = JSON.stringify(this.fields.get(track)) !== JSON.stringify(result)
      this.fields.set(track, result)
      if (result.own)
        this.memory.set(key, JSON.stringify({ ...result.own, rivals: { ...paceForTrack(track), history: readHistory(undefined) } }))
      return changed
    })()
      .catch(() => false)
      .finally(() => this.syncing.delete(track))
    this.syncing.set(track, task)
    return task
  }

  onRemoveRemote = async () => {
    if (!this.send || !this.profile) return true
    try {
      await Promise.all(this.syncing.values())
      return (await this.exchange({ profile: this.profile, remove: true })).removed === true
    } catch {
      return false
    }
  }

  onMenu = (track: string, budgets: readonly number[]) => {
    if (!this.profile) return []
    const { day = localDay(), peers = [] } = this.fields.get(track) ?? {}
    if (this.replay?.track === track) {
      const previous = this.replay
      this.replay = undefined
      if (previous.day === day) return previous.pages
    }
    const saved = this.readRecords(recordsKey(this.profile.id, track))
    const { times, scores } = raceStandings(track, this.profile, saved, saved?.rivals, peers)
    return [
      mainPage({ times: { before: times, after: times }, scores: { before: scores, after: scores } }),
      ...extraPages(track, this.profile, saved?.history ?? readHistory(undefined), undefined, budgets, day, saved?.rivals, peers),
    ]
  }

  onRegister = (nickname: string, plate: string) => {
    if (!validField(nickname, 16) || !validField(plate, 10)) throw new Error('Invalid driver details.')
    const id = this.randomId()
    this.replay = undefined
    this.profile = { id, nickname, plate }
    this.write(profileKey, this.profile)
    return this.profile
  }

  onForget = (confirm: () => boolean) => {
    const current = this.profile
    if (!current || !confirm() || this.profile !== current) return false
    const prefix = recordsKey(current.id, '')
    if (this.store) {
      try {
        const marks: string[] = []
        for (let index = 0; index < this.store.length; index++) {
          const key = this.store.key(index)
          if (key?.startsWith(prefix)) marks.push(key)
        }
        // Removing a key changes the indices. Collect the marks first and delete the license last.
        for (const key of marks) this.store.removeItem(key)
        const stored = parse(this.store.getItem(profileKey))
        if (isProfile(stored) && stored.id === current.id) this.store.removeItem(profileKey)
      } catch {
        return false
      }
    }
    for (const key of this.memory.keys()) if (key.startsWith(prefix)) this.memory.delete(key)
    this.memory.delete(profileKey)
    this.profile = undefined
    this.replay = undefined
    return true
  }

  onFinish = (
    track: string,
    run: ReturnType<typeof raceScore>,
    elapsed: number,
    budgets: readonly number[],
    splits: readonly number[] = [],
    finishSpeed?: number,
    { ranked = true } = {},
  ) => {
    if (!this.profile) throw new Error('Missing local driver.')
    const key = recordsKey(this.profile.id, track)
    const old = this.readRecords(key)
    const { day = localDay(), peers = [] } = this.fields.get(track) ?? {}
    const rivals = old?.rivals ?? { ...paceForTrack(track), history: readHistory(undefined) }
    // An unlimited circuit still has sectors. None carries a spare-time award.
    if (!budgets.length) budgets = Array(splits.length + 1).fill(0)
    const { records, summary } = run.finish(this.profile, old, elapsed, budgets, track, rivals)
    if (peers.length) {
      const before = raceStandings(track, this.profile, old, rivals, peers)
      const after = raceStandings(track, this.profile, records, rivals, peers)
      summary.times = { before: before.times, after: after.times }
      summary.scores = { before: before.scores, after: after.scores }
    }
    const previous = old?.history ?? readHistory(undefined)
    if (!ranked) {
      // Practice and Lab laps still get a tally, followed by the real daily boards.
      const pages = extraPages(track, this.profile, previous, undefined, budgets, day, rivals, peers).filter(page => page.daily)
      summary.times.after = summary.times.before
      summary.scores.after = summary.scores.before
      return { ...summary, pages }
    }
    const lap = {
      ...run.stats(),
      time: Math.round(elapsed * 1000),
      score: summary.total,
      splits: splits.map(split => Math.round(split * 1000)),
      finishKmh: Math.abs(finishSpeed ?? NaN) * 3.6,
    }
    const history = updateHistory(previous, old?.time, lap, budgets, day)
    const pages = [mainPage(summary), ...extraPages(track, this.profile, history, previous, budgets, day, rivals, peers)]
    this.replay = { track, day, pages }
    this.write(key, { ...records, history, rivals })
    if (this.send) {
      const queue = this.queued.get(track) ?? []
      queue.push({ ...lap, id: this.randomId() })
      this.queued.set(track, queue)
      void this.sync(track)
    }
    return { ...summary, pages }
  }

  api() {
    const owner = this
    return {
      sync: owner.sync,
      removeRemote: this.onRemoveRemote,
      get profile() {
        return owner.profile
      },
      menu: this.onMenu,
      register: this.onRegister,
      forget: this.onForget,
      finish: this.onFinish,
    }
  }
}
