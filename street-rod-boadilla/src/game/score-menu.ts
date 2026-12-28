import type { Board } from './score.ts'
import { leaderboard } from './score-show.ts'
import type { MenuPage } from './track-records.ts'

const riseSeconds = 2.29
const pageMilliseconds = 10000

function rises({ before, after }: Board) {
  const previous = before.findIndex(entry => entry.player)
  const current = after.findIndex(entry => entry.player)
  return current >= 0 && current < previous
}

export function scoreMenu(...args: ConstructorParameters<typeof ScoreMenuSession>) {
  return new ScoreMenuSession(...args).api()
}

class ScoreMenuSession {
  modes
  signal
  document
  view
  motion
  section
  page
  boards
  navigation
  dots: HTMLButtonElement[] = []
  pages: MenuPage[] = []
  index = 0
  animation!: number | undefined
  pause!: number | undefined
  pending: number[] = []
  constructor(modes: HTMLElement, signal: AbortSignal) {
    this.modes = modes
    this.signal = signal

    this.document = modes.ownerDocument
    this.view = this.document.defaultView!
    this.motion = this.view.matchMedia('(prefers-reduced-motion: reduce)')

    this.section = this.document.createElement('div')
    this.section.className = 'srb-score-menu'
    this.page = this.document.createElement('div')
    this.page.className = 'srb-score-menu-page'
    this.page.setAttribute('role', 'group')
    this.boards = this.document.createElement('div')
    this.boards.className = 'srb-score-boards'
    this.page.append(this.boards)

    this.navigation = this.document.createElement('nav')
    this.navigation.className = 'srb-score-page-nav'
    this.navigation.setAttribute('aria-label', 'Leaderboard pages')

    this.section.append(this.page, this.navigation)
    this.section.hidden = true
    modes.append(this.section)
    this.rotatePages(modes, signal)
  }

  stop = () => {
    if (this.animation !== undefined) this.view.cancelAnimationFrame(this.animation)
    this.view.clearTimeout(this.pause)
    this.animation = this.pause = undefined
  }

  visible = () => {
    return !this.modes.hidden && !this.section.hidden && !this.signal.aborted && !this.document.querySelector('dialog[open]')
  }

  draw = (position: number, animate: boolean) => {
    this.index = position
    const current = this.pages[this.index]
    this.page.setAttribute('aria-label', current.title)
    this.dots.forEach((dot, i) => dot.setAttribute('aria-current', String(this.index === i)))
    this.boards.dataset.single = String(current.tables.length === 1)
    const tables = current.tables.map(({ title, board, format }) => leaderboard(title, board, format, !animate || !rises(board)))
    this.boards.replaceChildren(...tables.map(({ table }) => table))
    return tables
  }

  play = (position: number, animate = false) => {
    const owner = this
    this.stop()
    const tables = this.draw(position, animate && !this.motion.matches)
    const start = this.view.performance.now()
    function advance(now: number) {
      owner.animation = undefined
      if (!owner.visible()) return
      const age = (now - start) / 1000
      for (const table of tables) table.advance(age, age < riseSeconds)
      if (age < riseSeconds) owner.animation = owner.view.requestAnimationFrame(advance)
    }
    if (animate && !this.motion.matches) this.animation = this.view.requestAnimationFrame(advance)
    if (this.pages.length > 1) {
      this.pause = this.view.setTimeout(() => {
        if (!this.visible()) return
        const next = this.pending.shift()
        this.play(next ?? (this.index + 1) % this.pages.length, next !== undefined)
      }, pageMilliseconds)
    }
  }

  navigate = (position: number) => {
    if (!this.visible() || this.pages.length <= 1) return
    this.pending = []
    this.play((position + this.pages.length) % this.pages.length)
  }

  api() {
    const owner = this
    return (nextPages: MenuPage[]) => {
      if (owner.signal.aborted) return
      owner.stop()
      owner.pages = nextPages
      owner.section.hidden = owner.pages.length === 0
      owner.navigation.hidden = owner.pages.length <= 1
      owner.dots = owner.pages.map(({ tables }, i) => {
        const dot = owner.document.createElement('button')
        dot.type = 'button'
        dot.className = 'srb-score-page-dot'
        dot.setAttribute('aria-label', tables.map(table => table.title).join(', '))
        dot.addEventListener('click', () => owner.navigate(i))
        return dot
      })
      owner.navigation.replaceChildren(...owner.dots)
      if (!owner.pages.length) return
      owner.pending = owner.pages.flatMap(({ tables }, position) => (tables.some(({ board }) => rises(board)) ? [position] : []))
      const first = owner.pending.shift()
      owner.play(first ?? 0, first !== undefined)
    }
  }

  rotatePages(modes: HTMLElement, signal: AbortSignal) {
    // Replay improved pages once, then cycle through the complete set.

    this.document.addEventListener(
      'keydown',
      event => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        if (!this.visible() || this.pages.length <= 1) return
        const target = event.target as Element | null
        if (target?.closest?.('input, select, textarea, [contenteditable], [role="dialog"]')) return
        event.preventDefault()
        this.navigate(this.index + (event.key === 'ArrowLeft' ? -1 : 1))
        if (this.dots.includes(this.document.activeElement as HTMLButtonElement)) this.dots[this.index].focus({ preventScroll: true })
      },
      { signal },
    )
    this.motion.addEventListener(
      'change',
      () => {
        if (!this.motion.matches || !this.visible()) return
        this.play(this.index)
      },
      { signal },
    )

    const visibility = new this.view.MutationObserver(() => {
      if (modes.hidden) this.stop()
    })
    visibility.observe(modes, { attributes: true, attributeFilter: ['hidden'] })
    if (!signal.aborted)
      signal.addEventListener(
        'abort',
        () => {
          this.stop()
          visibility.disconnect()
          this.section.hidden = true
        },
        { once: true },
      )
    else visibility.disconnect()
  }
}
