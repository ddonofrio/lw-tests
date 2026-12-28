import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { gameOrigin, validProfile } from './request.mjs'
import { validSave } from '../src/game/story/checkpoint.ts'

const bodyLimit = 131_072
const slots = 3

export function storySaveService(filename) {
  return new StorySaveService(filename).api()
}

function initialize(db) {
  db.exec('PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; BEGIN IMMEDIATE')
  const columns = db.prepare('PRAGMA table_info(story_saves)').all()
  const legacy = columns.length && !columns.some(column => column.name === 'slot')
  if (legacy) db.exec('ALTER TABLE story_saves RENAME TO single_story_saves')
  db.exec(`CREATE TABLE IF NOT EXISTS story_saves (
        profile_hash TEXT NOT NULL,
        slot INTEGER NOT NULL,
        save_json TEXT NOT NULL,
        revision INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY(profile_hash, slot)
      )`)
  if (legacy) {
    db.exec(`INSERT INTO story_saves(profile_hash,slot,save_json,revision,updated_at)
      SELECT profile_hash,1,save_json,revision,
        CASE WHEN typeof(updated_at)='integer' THEN updated_at
        ELSE coalesce(unixepoch(updated_at)*1000,0) END
      FROM single_story_saves;
      DROP TABLE single_story_saves;`)
  }
  db.exec('COMMIT')
}

class StorySaveService {
  constructor(filename) {
    this.db = new DatabaseSync(filename)
    try {
      initialize(this.db)
      this.prepare()
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      this.db.close()
      throw error
    }
  }

  prepare() {
    this.list = this.db.prepare(
      'SELECT slot,save_json AS data,revision,updated_at FROM story_saves WHERE profile_hash=? ORDER BY updated_at DESC',
    )
    this.get = this.db.prepare('SELECT slot,save_json AS data, revision,updated_at FROM story_saves WHERE profile_hash=? AND slot=?')
    this.activate = this.db.prepare('UPDATE story_saves SET updated_at=? WHERE profile_hash=? AND slot=?')
    this.put = this.db.prepare(`INSERT INTO story_saves(profile_hash,slot,save_json,revision,updated_at) VALUES(?,?,?,1,?)
      ON CONFLICT(profile_hash,slot) DO UPDATE SET save_json=excluded.save_json,revision=story_saves.revision+1,updated_at=excluded.updated_at`)
    this.remove = this.db.prepare('DELETE FROM story_saves WHERE profile_hash=? AND slot=?')
    this.latestTime = this.db.prepare('SELECT max(updated_at) AS time FROM story_saves WHERE profile_hash=?')
  }

  read(row, profile) {
    if (!row) return
    try {
      const saved = { savedAt: row.updated_at, ...JSON.parse(row.data), slot: row.slot, revision: row.revision, updatedAt: row.updated_at }
      if (validSave(saved, profile.id)) return saved
    } catch {
      // Leave unreadable records available for recovery.
    }
  }

  exchange({ action, profile, save, slot, expectedRevision }) {
    const key = createHash('sha256').update(profile.id).digest('hex')
    if (action === 'load') {
      const saves = this.list
        .all(key)
        .map(row => this.read(row, profile))
        .filter(Boolean)
      return { saves, save: saves[0] ?? null }
    }
    if (action === 'delete') {
      this.remove.run(key, slot)
      return { deleted: true }
    }
    const updatedAt = Math.max(Date.now(), (this.latestTime.get(key).time ?? 0) + 1)
    if (action === 'activate' || expectedRevision !== undefined) {
      const current = this.read(this.get.get(key, slot), profile)
      if (action === 'activate') {
        if (!current) return { status: 404, error: 'Campaign unavailable.' }
        this.activate.run(updatedAt, key, slot)
        return { save: { ...current, updatedAt } }
      }
      if ((current?.revision ?? 0) !== expectedRevision) return { status: 409, error: 'Campaign changed. Check the list again.' }
    }
    this.put.run(key, slot, JSON.stringify(save), updatedAt)
    return { saved: true, revision: this.get.get(key, slot).revision }
  }

  handle = async (req, res, next) => {
    if (req.url !== '/api/story-save') return next()
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json')
    const end = (status, body = {}) => {
      res.statusCode = status
      res.end(JSON.stringify(body))
    }
    if (req.method !== 'POST') return end(405, { error: 'Use POST for Story saves.' })
    if (!gameOrigin(req.headers)) return end(403, { error: 'Use the game origin.' })
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return end(415, { error: 'Use JSON.' })
    let data
    try {
      const chunks = []
      let bytes = 0
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        bytes += chunk.length
        if (bytes > bodyLimit) return end(413, { error: 'Save is too large.' })
        chunks.push(chunk)
      }
      data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      return end(400, { error: 'Invalid JSON.' })
    }
    if (!validProfile(data?.profile) || !['load', 'activate', 'save', 'delete'].includes(data.action))
      return end(400, { error: 'Invalid request.' })
    if (data.action !== 'load' && (!Number.isSafeInteger(data.slot) || data.slot < 1 || data.slot > slots))
      return end(400, { error: 'Invalid save slot.' })
    if (data.action === 'save' && !validSave({ ...data.save, slot: data.slot }, data.profile.id))
      return end(400, { error: 'Invalid Story save.' })
    try {
      this.db.exec('BEGIN IMMEDIATE')
      const result = this.exchange(data)
      this.db.exec('COMMIT')
      end(result.status ?? 200, result)
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      console.error('Story save database error', error.message)
      end(500, { error: 'Story save unavailable.' })
    }
  }

  api() {
    return { handle: this.handle, close: () => this.db.close() }
  }
}
