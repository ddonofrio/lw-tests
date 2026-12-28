import { sectionKey, type createRoadIndex, type RoadSection } from './roads.ts'

export function createStreetSelection(...args: ConstructorParameters<typeof StreetSelectionSession>) {
  return new StreetSelectionSession(...args).api()
}

class StreetSelectionSession {
  roads
  highlight
  signal
  element
  status
  selected
  revision = 0
  pending
  constructor(roads: ReturnType<typeof createRoadIndex>, highlight: (sections: RoadSection[]) => void, signal: AbortSignal) {
    this.roads = roads
    this.highlight = highlight
    this.signal = signal

    this.element = document.createElement('form')
    this.element.className = 'editor-selection'
    this.element.hidden = true
    this.element.setAttribute('aria-label', 'Save street selection')
    this.element.innerHTML = `
    <div class="editor-selection-fields">
      <input type="text" aria-label="Selection name" placeholder="Selection name" maxlength="100" required>
      <button type="submit">Save</button>
      <button type="button">Clear</button>
    </div>
    <p role="status" hidden></p>
  `
    const name = this.element.querySelector('input')!
    const save = this.element.querySelector<HTMLButtonElement>('[type="submit"]')!
    const clear = this.element.querySelector<HTMLButtonElement>('[type="button"]')!
    this.status = this.element.querySelector('p')!
    this.selected = new Map<string, RoadSection>()

    this.pending = Promise.resolve()

    clear.addEventListener(
      'click',
      () => {
        this.revision++
        this.selected.clear()
        name.value = ''
        this.showStatus('')
        this.update()
      },
      { signal },
    )

    this.bindSelection(signal, name, save, clear)
  }

  showStatus = (message: string) => {
    this.status.textContent = message
    this.status.hidden = !message
  }

  update = () => {
    this.element.hidden = this.selected.size === 0
    this.highlight([...this.selected.values()])
  }

  select = (x: number, z: number) => {
    const current = this.revision
    this.pending = this.pending
      .then(async () => {
        if (this.signal.aborted || current !== this.revision) return
        const next = await this.roads.pick(x, z)
        if (!next || this.signal.aborted || current !== this.revision) return
        if (this.selected.delete(sectionKey(next))) {
          this.showStatus('')
          this.update()
          return
        }
        const last = [...this.selected.values()].at(-1)
        const added = last ? await this.roads.extend(last, next) : [next]
        if (this.signal.aborted || current !== this.revision) return
        for (const section of added) this.selected.set(sectionKey(section), section)
        this.showStatus('')
        this.update()
      })
      .catch(error => {
        if (!this.signal.aborted) console.warn('Could not select the street', error)
      })
  }

  api() {
    const owner = this
    return { element: owner.element, select: owner.select }
  }

  bindSelection(signal: AbortSignal, name: HTMLInputElement, save: HTMLButtonElement, clear: HTMLButtonElement) {
    this.element.addEventListener(
      'submit',
      async event => {
        event.preventDefault()
        if (save.disabled || !this.selected.size) return
        save.disabled = clear.disabled = true
        this.showStatus('')
        try {
          const response = await fetch(`${import.meta.env.BASE_URL}__editor/selections`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal,
            body: JSON.stringify({ name: name.value, kind: 'street', sections: [...this.selected.values()] }),
          })
          const result = await response.json().catch(() => ({}))
          if (!response.ok || typeof result.filename !== 'string') {
            this.showStatus(result.error ?? 'The selection could not be saved.')
          } else {
            this.showStatus(`Saved to ${result.filename}`)
          }
        } catch (error) {
          if (!signal.aborted) {
            console.warn('Could not save the street selection', error)
            this.showStatus('The selection could not be saved.')
          }
        } finally {
          save.disabled = clear.disabled = false
        }
      },
      { signal },
    )
  }
}
