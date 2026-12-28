import type { MenuPage } from './track-records.ts'
import type { ScoreSummary, Standings } from './score.ts'

type Board = ScoreSummary['times']
type Cue = 'count' | 'lock' | 'done'

const firstAward = 2.5,
  awardSeconds = 1.2,
  countFrom = 0.32,
  countUntil = 0.88
const pageSeconds = 3.65,
  rankTime = 1.4,
  newMarks = 0.59
const numberFormat = new Intl.NumberFormat('en-US')

function html<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, name: string, text?: string) {
  const element = document.createElement(tag)
  element.className = `srb-score-${name}`
  if (text !== undefined) element.textContent = text
  return element
}

function put(element: HTMLElement, value: string) {
  if (element.textContent !== value) element.textContent = value
}

export function points(value: number, signed = false) {
  const sign = value < 0 ? '−' : signed && value > 0 ? '+' : ''
  return `${sign}${numberFormat.format(Math.abs(value))}`
}

export function duration(milliseconds: number) {
  const minutes = Math.floor(milliseconds / 60000)
  const seconds = String(Math.floor(milliseconds / 1000) % 60).padStart(2, '0')
  return `${minutes}:${seconds}.${String(milliseconds % 1000).padStart(3, '0')}`
}

function progress(age: number, start: number, end: number) {
  const linear = Math.max(0, Math.min(1, (age - start) / (end - start)))
  return 1 - (1 - linear) ** 2
}

function calculation(...args: ConstructorParameters<typeof CalculationSession>) {
  return new CalculationSession(...args).api()
}

class CalculationSession {
  summary
  panel
  row
  label
  amount
  value
  history
  current = -1
  awards
  ends
  recorded = 0
  finalAt
  constructor(summary: ScoreSummary) {
    this.summary = summary

    this.panel = html('section', 'tally')
    this.panel.setAttribute('aria-label', 'Score calculation')
    this.row = html('div', 'point-row')
    this.label = html('span', 'row-label')
    this.amount = html('span', 'row-value')
    this.row.append(this.label, this.amount)
    const total = html('div', 'total')
    this.value = html('span', 'total-value', '0')
    const sparks = html('span', 'stars')
    sparks.setAttribute('aria-hidden', 'true')
    total.append(this.value, sparks)
    this.history = html('ol', 'history')
    this.panel.append(this.row, total, this.history)

    let sum = 0

    this.awards = summary.lines
      .filter(line => line.points !== 0)
      .map(line => {
        const from = sum
        sum += line.points
        return { label: line.label, amount: points(line.points, true), from, to: sum }
      })
    for (const bonus of summary.bonuses) {
      if (!sum) break
      const from = sum
      sum *= bonus.factor
      this.awards.push({ label: bonus.label, amount: '\u00d7' + bonus.factor, from, to: sum })
    }
    this.ends = this.awards.map((_, i) => firstAward + i * awardSeconds + countUntil)

    this.finalAt = firstAward + this.awards.length * awardSeconds
  }

  settle = (index: number) => {
    while (this.recorded < Math.min(index, this.awards.length)) {
      const award = this.awards[this.recorded]
      const line = html('li', 'earned')
      line.dataset.loss = String(award.to < award.from)
      line.append(html('span', 'earned-name', award.label), html('span', 'earned-amount', award.amount))
      this.history.append(line)
      // Measure only at the handoff. A late frame fills missed rows in place.
      if (this.recorded === this.current && line.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const from = this.row.getBoundingClientRect(),
          to = line.getBoundingClientRect()
        const x = from.left + from.width / 2 - to.left - to.width / 2
        const y = from.top + from.height / 2 - to.top - to.height / 2
        line.animate(
          [
            { transform: 'translate(' + x + 'px,' + y + 'px) scale(1.25)', opacity: 0.5 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 330, easing: 'cubic-bezier(.16,.86,.3,1)' },
        )
      }
      this.recorded++
    }
  }

  api() {
    const owner = this
    return {
      panel: owner.panel,
      finalAt: owner.finalAt,
      ends: owner.ends,
      advance(age: number) {
        const index = Math.floor((age - firstAward) / awardSeconds)
        owner.settle(index)
        if (index >= owner.awards.length) {
          put(owner.label, 'Final score')
          put(owner.amount, '')
          put(owner.value, points(owner.summary.total))
          owner.panel.dataset.stage = 'final'
          owner.panel.dataset.loss = 'false'
          return false
        }
        const award = owner.awards[index]
        const time = age - firstAward - index * awardSeconds
        const state = time < countFrom ? 'title' : time < countUntil ? 'rolling' : 'locked'
        if (owner.current !== index) {
          owner.current = index
          put(owner.label, award.label)
          put(owner.amount, award.amount)
          owner.panel.dataset.loss = String(award.to < award.from)
        }
        if (owner.panel.dataset.stage !== state) owner.panel.dataset.stage = state
        const earned = Math.round(award.from + (award.to - award.from) * progress(time, countFrom, countUntil))
        put(owner.value, points(earned))
        return state === 'rolling'
      },
    }
  }
}

export function mainPage({ times, scores }: Pick<ScoreSummary, 'times' | 'scores'>): MenuPage {
  return {
    title: 'All Time',
    tables: [
      { title: 'Best Time Ever', board: times, format: duration },
      { title: 'Top Players', board: scores, format: points },
    ],
  }
}

function leaderboardTable(title: string, entries: Standings['times'], format: (value: number) => string) {
  const column = format === duration ? 'Time' : format === points ? 'Points' : 'Mark'
  const table = html('table', 'board')
  const caption = html('caption', 'board-title', title)
  const columns = document.createElement('colgroup')
  columns.append(html('col', 'rank-col'), html('col', 'nickname-col'), html('col', 'plate-col'), html('col', 'value-col'))
  const header = html('thead', 'board-header')
  const heading = document.createElement('tr')
  for (const label of ['Rank', 'Driver', 'Plate', column]) {
    const cell = html('th', 'visually-hidden', label)
    cell.setAttribute('scope', 'col')
    heading.append(cell)
  }
  header.append(heading)
  const body = document.createElement('tbody')
  table.append(caption, columns, header, body)
  const rows: { row: HTMLTableRowElement; rank: HTMLTableCellElement; mark: HTMLTableCellElement; index: number }[] = []
  for (const { nickname, plate, value, player, rank: place } of entries) {
    if (value === null) continue
    const index = rows.length
    const row = html('tr', 'board-row')
    if (player) row.dataset.player = 'true'
    const rank = html('td', 'rank', String(place ?? index + 1))
    const name = html('th', 'nickname', nickname)
    name.setAttribute('scope', 'row')
    const mark = html('td', 'board-value', format(value))
    row.append(rank, name, html('td', 'plate', plate), mark)
    body.append(row)
    rows.push({ row, rank, mark, index })
  }
  return { table, body, rows }
}

export function leaderboard(title: string, board: Board, format: (value: number) => string, reduced: boolean) {
  const standings = board.after.filter(entry => entry.value !== null)
  const after = standings.findIndex(entry => entry.player)
  const recorded = standings[after]
  const previous = board.before.find(entry => entry.player)?.value
  const next = recorded?.value
  let entries = board.before
  if (reduced || next == null) entries = standings
  else if (previous == null) entries = [...board.before.filter(entry => !entry.player), recorded]
  const { table, body, rows } = leaderboardTable(title, entries, format)
  const before = rows.findIndex(({ row }) => row.dataset.player === 'true')
  const player = rows[before]
  let settled = reduced || next == null || (previous == null && after === before)

  function rise(animate: boolean) {
    const ordered = [...rows]
    ordered.splice(before, 1)
    ordered.splice(after, 0, player)
    ordered.forEach(({ row, rank, index }, position) => {
      put(rank, String(standings[position]?.rank ?? position + 1))
      if (!animate || position === index) return
      row.style.setProperty('--srb-score-move', String(index - position))
      row.dataset.moving = 'true'
    })
    body.replaceChildren(...ordered.map(({ row }) => row))
  }

  return {
    table,
    advance(age: number, animate: boolean) {
      if (settled || !player || next == null || age < newMarks) return false
      if (age >= rankTime) {
        settled = true
        put(player.mark, format(next))
        if (animate) player.row.dataset.markLocked = 'true'
        if (after >= 0 && after !== before) rise(animate)
        return false
      }
      if (previous == null || next === previous) return false
      put(player.mark, format(Math.round(previous + (next - previous) * progress(age, newMarks, rankTime))))
      return true
    },
  }
}

export function scoreShow(...args: ConstructorParameters<typeof ScoreShowSession>) {
  return new ScoreShowSession(...args).api()
}

class ScoreShowSession {
  report
  reduced
  stage
  boards
  tally
  selected
  count
  start
  end
  age = 0
  lastSound = 0
  done = false
  page = -1
  tables: ReturnType<typeof leaderboard>[] = []
  constructor(report: HTMLElement, summary: ScoreSummary, reduced: boolean) {
    this.report = report
    this.reduced = reduced

    this.stage = html('div', 'show')
    this.boards = html('div', 'boards')
    this.tally = calculation(summary)
    const pages = summary.pages ?? [mainPage(summary)]
    const changed = pages
      .flatMap(page => page.tables)
      .filter(({ board }) => board.before.findIndex(row => row.player) !== board.after.findIndex(row => row.player))
    this.selected = changed.length ? changed : (pages.find(page => page.daily)?.tables ?? mainPage(summary).tables)
    this.count = Math.ceil(this.selected.length / 2)
    this.start = (reduced ? 0 : this.tally.finalAt) + 2.45
    this.end = this.start + this.count * pageSeconds
    report.classList.add('srb-score-report')
    report.append(this.stage)
    this.stage.append(this.tally.panel, this.boards)
    this.boards.hidden = true
    this.stage.dataset.phase = 'waiting'

    if (reduced) {
      this.stage.dataset.reduced = 'true'
      this.stage.dataset.phase = 'tally'
      this.tally.advance(Infinity)
    }
  }

  display = (index: number) => {
    this.page = index
    this.stage.dataset.phase = 'boards'
    this.tally.panel.hidden = true
    this.boards.hidden = false
    this.tables = this.selected
      .slice(index * 2, index * 2 + 2)
      .map(({ title, board, format }) => leaderboard(title, board, format, this.reduced))
    this.boards.dataset.single = String(this.tables.length === 1)
    this.boards.replaceChildren(...this.tables.map(({ table }) => table))
  }

  onAdvance = (seconds: number): Cue | undefined => {
    if (this.done) return
    const previous = this.age
    this.age += seconds
    const crossed = (time: number) => previous < time && this.age >= time
    let rolling = false,
      lock = false
    if (this.age >= this.start) {
      const index = Math.min(this.count - 1, Math.floor((this.age - this.start) / pageSeconds))
      const opened = this.start + index * pageSeconds
      if (index !== this.page) this.display(index)
      const elapsed = this.age - opened
      const leaving = !this.reduced && index < this.count - 1 && elapsed >= pageSeconds - 0.25
      if (this.boards.dataset.leaving !== String(leaving)) this.boards.dataset.leaving = String(leaving)
      for (const table of this.tables) {
        if (table.advance(elapsed, elapsed < 2.29)) rolling = true
      }
      lock = crossed(opened) || crossed(opened + rankTime)
    } else if (!this.reduced && this.age >= firstAward) {
      this.stage.dataset.phase = this.age >= this.start - 0.3 ? 'fading' : 'tally'
      rolling = this.tally.advance(this.age)
      lock = this.tally.ends.some(crossed) || crossed(this.tally.finalAt)
    }
    if (this.age >= this.end) {
      this.done = true
      return this.reduced ? undefined : 'done'
    }
    if (this.reduced) return
    if (lock || (rolling && this.age - this.lastSound >= 0.058)) {
      this.lastSound = this.age
      return lock ? 'lock' : 'count'
    }
  }

  onDispose = () => {
    this.done = true
    this.stage.remove()
    this.report.classList.remove('srb-score-report')
  }

  api() {
    const owner = this
    return {
      get complete() {
        return owner.done
      },
      advance: this.onAdvance,
      dispose: this.onDispose,
    }
  }
}
