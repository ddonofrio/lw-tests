import { manifestPayload, mapSchema, packPath, packUrlPattern, parseMapManifest, type MapPack } from './map-manifest.ts'

export type MapAssets = (path: string, signal: AbortSignal) => Promise<Response>

type LoaderOptions = {
  fetch: typeof fetch
  openCache: (name: string) => Promise<Cache>
  warn: (message: string, error?: unknown) => void
}

const mimeTypes = new Map([
  ['json', 'application/json'],
  ['webp', 'image/webp'],
  ['png', 'image/png'],
])

class PackRequestError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`Map pack request failed (${status})`)
    this.status = status
  }
}

function backoff(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    function onAbort() {
      clearTimeout(timer)
      reject(signal.reason)
    }

    signal.throwIfAborted()
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export function createMapLoader(...args: ConstructorParameters<typeof MapLoaderSession>) {
  return new MapLoaderSession(...args).api()
}

class MapLoaderSession {
  base
  request
  openCache
  warn
  subtle
  retained
  warned = false
  constructor(base: URL, options: Partial<LoaderOptions> = {}) {
    this.base = base

    const {
      fetch: request = (...args) => globalThis.fetch(...args),
      openCache = name => globalThis.caches.open(name),
      warn = console.warn,
    } = options
    this.request = request
    this.openCache = openCache
    this.warn = warn
    this.subtle = globalThis.crypto?.subtle
    this.retained = new Map<string, Blob>()
  }

  reportStorageFailure = (error?: unknown) => {
    if (this.warned) return
    this.warned = true
    this.warn('Persistent map storage is unavailable. The map can still load for this session.', error)
  }

  hash = async (bytes: ArrayBuffer) => {
    const digest = new Uint8Array(await this.subtle!.digest('SHA-256', bytes))
    return [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('')
  }

  verify = async (response: Response, pack: MapPack) => {
    if (response.status !== 200) {
      await response.body?.cancel()
      throw new PackRequestError(response.status)
    }
    const bytes = await response.arrayBuffer()
    if (bytes.byteLength !== pack.bytes || (this.subtle && (await this.hash(bytes)) !== pack.sha256)) {
      throw new Error(`Map pack failed verification: ${pack.sha256}`)
    }
    return new Blob([bytes])
  }

  download = async (url: string, pack: MapPack, signal: AbortSignal) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.verify(await this.request(url, { signal, cache: 'reload', redirect: 'error' }), pack)
      } catch (error) {
        signal.throwIfAborted()
        const permanent = error instanceof PackRequestError && error.status < 500 && ![408, 425, 429].includes(error.status)
        if (permanent || attempt === 2) throw error
      }
      await backoff(250 * 2 ** attempt, signal)
    }
  }

  load = async (signal: AbortSignal, progress: (ready: number, total: number) => void = () => {}): Promise<MapAssets> => {
    const { owner, totalBytes, packs } = await this.beginLoad(signal, progress)

    const cache = await this.openStorage()
    const storage = { canWrite: Boolean(cache) }
    const urls = new Set<string>()
    const files = new Map<string, { hash: string; start: number; end: number }>()
    this.indexPacks(packs, urls, files)

    signal.throwIfAborted()
    const jobs = new AbortController()
    const cancelJobs = () => jobs.abort(signal.reason)
    signal.addEventListener('abort', cancelJobs, { once: true })
    let next = 0
    let ready = 0

    async function worker() {
      try {
        while (next < packs.length) {
          jobs.signal.throwIfAborted()
          const pack = packs[next++]
          const url = new URL(packPath(pack.sha256), owner.base).href
          const hit = owner.retained.get(pack.sha256) ?? (await owner.readCache(cache, storage, url, pack))
          jobs.signal.throwIfAborted()
          const blob = hit ?? (await owner.download(url, pack, jobs.signal))
          if (blob.size !== pack.bytes) throw new Error(`Invalid stored map pack length: ${pack.sha256}`)
          jobs.signal.throwIfAborted()
          owner.retained.set(pack.sha256, blob)
          ready += pack.bytes
          progress(ready, totalBytes)
          if (!hit && cache && storage.canWrite) {
            try {
              await cache.put(url, new Response(blob))
            } catch (error) {
              storage.canWrite = false
              owner.reportStorageFailure(error)
            }
          }
        }
      } catch (error) {
        jobs.abort(error)
      }
    }

    await this.downloadPacks(signal, packs, jobs, cancelJobs, worker)
    await this.persistPacks(signal, cache, storage.canWrite, urls)

    return this.readAsset(files)
  }

  api() {
    const owner = this
    return { load: owner.load, clear: () => owner.retained.clear() }
  }

  readAsset(files: Map<string, { hash: string; start: number; end: number }>) {
    return async (path: string, readSignal: AbortSignal) => {
      readSignal.throwIfAborted()
      const file = files.get(path)
      const pack = file && this.retained.get(file.hash)
      if (!file || !pack) throw new Error(`Map asset is unavailable: ${path}`)
      const type = mimeTypes.get(path.split('.').at(-1) ?? '') ?? 'application/octet-stream'
      return new Response(pack.slice(file.start, file.end, type))
    }
  }

  async loadPack(signal: AbortSignal, cache: Cache, urls: Set<string>) {
    try {
      for (const key of await cache.keys()) {
        signal.throwIfAborted()
        if (key.url.startsWith(this.base.href) && packUrlPattern.test(key.url.slice(this.base.href.length)) && !urls.has(key.url)) {
          await cache.delete(key)
        }
      }
    } catch (error) {
      signal.throwIfAborted()
      this.reportStorageFailure(error)
    }
  }

  indexPacks(packs: MapPack[], urls: Set<string>, files: Map<string, { hash: string; start: number; end: number }>) {
    for (const pack of packs) {
      urls.add(new URL(packPath(pack.sha256), this.base).href)
      let start = 0
      for (const file of pack.files) {
        const end = start + file.bytes
        files.set(file.path, { hash: pack.sha256, start, end })
        start = end
      }
    }
  }

  async persistPacks(signal: AbortSignal, cache: Cache | undefined, canWrite: boolean, urls: Set<string>) {
    if (cache && canWrite) {
      await this.loadPack(signal, cache, urls)
    }
    signal.throwIfAborted()
    for (const hash of this.retained.keys()) {
      if (!urls.has(new URL(packPath(hash), this.base).href)) this.retained.delete(hash)
    }
  }

  async readCache(cache: Cache | undefined, storage: { canWrite: boolean }, url: string, pack: MapPack) {
    if (!cache) return
    try {
      const hit = await cache.match(url)
      if (!hit) return
      try {
        return await this.verify(hit, pack)
      } catch {
        await cache.delete(url)
      }
    } catch (error) {
      storage.canWrite = false
      this.reportStorageFailure(error)
    }
  }

  async openStorage() {
    let cache: Cache | undefined
    try {
      if (this.subtle) cache = await this.openCache(`srb-map-v${mapSchema}:${this.base.pathname}`)
      else this.reportStorageFailure()
    } catch (error) {
      this.reportStorageFailure(error)
    }
    return cache
  }

  async beginLoad(signal: AbortSignal, progress: (ready: number, total: number) => void) {
    const owner = this
    signal.throwIfAborted()
    const response = await this.request(new URL('map-manifest.json', this.base), { signal, cache: 'no-store', redirect: 'error' })
    if (response.status !== 200) throw new Error(`Could not load map manifest (${response.status})`)
    const { totalBytes, packs, version } = parseMapManifest(await response.json())
    if (this.subtle && (await this.hash(new TextEncoder().encode(manifestPayload(totalBytes, packs)).buffer)) !== version) {
      throw new Error('Map manifest failed verification')
    }
    signal.throwIfAborted()
    progress(0, totalBytes)
    return { owner, totalBytes, packs }
  }

  async downloadPacks(signal: AbortSignal, packs: MapPack[], jobs: AbortController, cancelJobs: () => void, worker: () => Promise<void>) {
    try {
      await Promise.all(Array.from({ length: Math.min(4, packs.length) }, worker))
      jobs.signal.throwIfAborted()
    } finally {
      signal.removeEventListener('abort', cancelJobs)
    }
  }
}
