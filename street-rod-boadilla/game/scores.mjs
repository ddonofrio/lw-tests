import { gameOrigin, token, validProfile } from './request.mjs'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { readHistory, updateHistory } from '../src/game/track-records.ts'

const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' })
const integer = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max
const validMarks = row => integer(row?.time, 86400000) && row.time > 0 && integer(row.score, 1000000)

function validRun(run, budgets) {
  if (
    !validMarks(run) ||
    !token(run.id) ||
    !integer(run.streak, 10000) ||
    ![run.clean, run.untouched, run.drift].every(v => typeof v === 'boolean') ||
    !(run.finishKmh === null || (Number.isFinite(run.finishKmh) && run.finishKmh >= 0 && run.finishKmh <= 1000)) ||
    !Array.isArray(run.splits) ||
    run.splits.length !== budgets.length - 1
  )
    return false
  let last = 0,
    deadline = 0
  for (const [i, mark] of [...run.splits, run.time].entries()) {
    deadline += budgets[i] * 1000
    if (!integer(mark, deadline) || mark <= last) return false
    last = mark
  }
  return true
}

export function scoreService(...args) {
  return new ScoreServiceSession(...args).api()
}

class ScoreServiceSession {
  constructor(filename, catalogue = new URL('../public/tracks/index.json', import.meta.url)) {
    this.tracks = new Map(JSON.parse(readFileSync(catalogue, 'utf8')).tracks.map(t => [t.id, t.race.seconds]))
    this.db = new DatabaseSync(filename)
    this.db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=3000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY, identity_hash TEXT NOT NULL UNIQUE,
      nickname TEXT NOT NULL, plate TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS scores (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      track_id TEXT NOT NULL, best_time_ms INTEGER NOT NULL, best_score INTEGER NOT NULL,
      history TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (track_id, player_id)
    );
    CREATE TABLE IF NOT EXISTS runs (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      track_id TEXT NOT NULL, run_id TEXT NOT NULL, time_ms INTEGER NOT NULL, score INTEGER NOT NULL,
      splits_ms TEXT NOT NULL, finished_at TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (player_id, track_id, run_id)
    );
  `)
    this.register = this.db.prepare('INSERT OR IGNORE INTO players(identity_hash,nickname,plate) VALUES(?,?,?)')
    this.identify = this.db.prepare('SELECT id FROM players WHERE identity_hash=?')
    this.forget = this.db.prepare('DELETE FROM players WHERE identity_hash=?')
    this.get = this.db.prepare('SELECT best_time_ms AS time, best_score AS score, history FROM scores WHERE player_id=? AND track_id=?')
    this.save = this.db.prepare(`INSERT INTO scores(player_id,track_id,best_time_ms,best_score,history) VALUES(?,?,?,?,?)
    ON CONFLICT(track_id,player_id) DO UPDATE SET best_time_ms=min(best_time_ms,excluded.best_time_ms),
    best_score=max(best_score,excluded.best_score), history=excluded.history, updated_at=CURRENT_TIMESTAMP`)
    this.log = this.db.prepare('INSERT OR IGNORE INTO runs(player_id,track_id,run_id,time_ms,score,splits_ms) VALUES(?,?,?,?,?,?)')
    this.list = this.db.prepare(`SELECT p.nickname,p.plate,s.best_time_ms AS time,s.best_score AS score,s.history
    FROM scores s JOIN players p ON p.id=s.player_id WHERE s.track_id=? AND p.id<>? ORDER BY p.id`)
  }

  exchange = ({ profile, track, legacy, run, remove }) => {
    const hash = createHash('sha256').update(profile.id).digest('hex')
    if (remove) {
      this.forget.run(hash)
      return { removed: true }
    }
    const day = clock.format(new Date())
    let id = this.identify.get(hash)?.id
    if (!id) {
      this.register.run(hash, profile.nickname, profile.plate)
      id = this.identify.get(hash).id
    }
    if (legacy && !this.get.get(id, track)) {
      const history = readHistory(legacy.history)
      history.sectors = history.sectors.slice(0, this.tracks.get(track).length)
      this.save.run(id, track, legacy.time, legacy.score, JSON.stringify(history))
    }
    if (run && this.log.run(id, track, run.id, run.time, run.score, JSON.stringify(run.splits)).changes) {
      const old = this.get.get(id, track)
      const previous = readHistory(old && JSON.parse(old.history))
      const history = updateHistory(previous, old?.time, { ...run, finishKmh: run.finishKmh ?? NaN }, this.tracks.get(track), day)
      this.save.run(id, track, run.time, run.score, JSON.stringify(history))
    }
    const own = this.get.get(id, track)
    if (own) own.history = JSON.parse(own.history)
    const peers = this.list.all(track, id).map(row => {
      const history = JSON.parse(row.history)
      delete history.recent
      return { ...row, history }
    })
    return { day, own, peers }
  }

  onHandle = async (req, res, next) => {
    if (req.url !== '/api/scores') return next()
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json')
    function end(status, body = {}) {
      res.statusCode = status
      res.end(JSON.stringify(body))
    }
    if (req.method !== 'POST') return end(405)
    if (!gameOrigin(req.headers)) return end(403)
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return end(415)
    let data
    try {
      const chunks = []
      let bytes = 0
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        bytes += chunk.length
        if (bytes > 16384) return end(413)
        chunks.push(chunk)
      }
      data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      return end(400)
    }
    const { profile, track, legacy, run, remove } = data ?? {}
    if (!validProfile(profile)) return end(400)
    if (remove !== true && (!this.tracks.has(track) || (legacy && !validMarks(legacy)) || (run && !validRun(run, this.tracks.get(track)))))
      return end(400)
    if (remove !== undefined && remove !== true) return end(400)
    try {
      this.db.exec('BEGIN IMMEDIATE')
      const result = this.exchange(data)
      this.db.exec('COMMIT')
      end(200, result)
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      console.error('Score database error', error.code)
      end(500)
    }
  }

  api() {
    const owner = this
    return {
      close: () => owner.db.close(),
      handle: this.onHandle,
    }
  }
}
