export type StreetDestination = [name: string, x: number, z: number, bearing: number]

const abbreviations: Record<string, string> = { av: 'avenida', avda: 'avenida', c: 'calle', cl: 'calle', pza: 'plaza' }

function nameKey(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function match(streets: StreetDestination[], query: string) {
  const words = query.split(' ').filter(Boolean)
  if (!words.length) return []
  return streets
    .flatMap(destination => {
      const name = nameKey(destination[0])
      if (!words.every(word => name.includes(word))) return []
      const rank = name === query ? 0 : name.startsWith(query) ? 1 : name.includes(query) ? 2 : 3
      return [{ destination, rank }]
    })
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 7)
    .map(result => result.destination)
}

export function searchAddresses(streets: StreetDestination[], input: string) {
  const query = nameKey(input).replace(/^(avda|av|cl|c|pza)\b/, abbreviation => abbreviations[abbreviation])
  const exact = match(streets, query)
  if (exact.length) return exact
  const street = query.replace(/\s+(?:28660\s+)?boadilla(?: del monte)?$/, '').replace(/\s+(?:n(?:o|umero)?\s+)?\d+[a-z]?$/, '')
  return street === query ? [] : match(streets, street)
}

export function createAddressSearch(...args: ConstructorParameters<typeof AddressSearchSession>) {
  return new AddressSearchSession(...args).api()
}

class AddressSearchSession {
  readStreets
  goTo
  signal
  form
  input
  results
  destinations!: Promise<StreetDestination[]> | undefined
  request = 0
  constructor(readStreets: () => Promise<StreetDestination[]>, goTo: (destination: StreetDestination) => void, signal: AbortSignal) {
    this.readStreets = readStreets
    this.goTo = goTo
    this.signal = signal

    this.form = document.createElement('form')
    this.form.className = 'editor-address-search'
    this.form.setAttribute('role', 'search')
    this.form.innerHTML = `
    <label class="editor-search-field">
      <span class="editor-search-icon" aria-hidden="true"></span>
      <input type="search" aria-label="Find an address" placeholder="Find an address" autocomplete="off" required>
    </label>
    <div class="editor-search-results" hidden></div>
  `
    this.input = this.form.querySelector('input')!
    this.results = this.form.querySelector<HTMLElement>('.editor-search-results')!

    this.input.addEventListener(
      'input',
      () => {
        void this.search()
      },
      { signal },
    )
    this.form.addEventListener(
      'submit',
      event => {
        event.preventDefault()
        this.results.querySelector('button')?.click()
      },
      { signal },
    )
  }

  choose = (destination: StreetDestination) => {
    this.input.value = ''
    this.results.hidden = true
    this.results.replaceChildren()
    this.goTo(destination)
  }

  search = async () => {
    const current = ++this.request
    this.results.hidden = true
    this.results.replaceChildren()
    if (!this.input.value.trim()) return

    try {
      this.destinations ??= this.readStreets().catch(error => {
        this.destinations = undefined
        throw error
      })
      const streets = await this.destinations
      if (this.signal.aborted || current !== this.request) return
      const matches = searchAddresses(streets, this.input.value)
      if (!matches.length) this.results.textContent = 'No matching streets.'
      for (const destination of matches) {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = destination[0]
        button.addEventListener('click', () => this.choose(destination), { once: true })
        this.results.append(button)
      }
      this.results.hidden = false
    } catch (error) {
      if (!this.signal.aborted && current === this.request) {
        console.warn('Could not load street destinations', error)
        this.results.textContent = 'Street search is unavailable.'
        this.results.hidden = false
      }
    }
  }

  api() {
    const owner = this
    return owner.form
  }
}
