import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, resolve } from 'node:path'
import { scoreService } from './scores.mjs'
import { roomService } from './rooms.mjs'
import { storySaveService } from './story-saves.mjs'

export function gameService(filename, catalogue) {
  mkdirSync(dirname(filename), { recursive: true })
  const scores = scoreService(filename, catalogue)
  const rooms = roomService(catalogue)
  let storySaves
  return {
    async handle(req, res, next) {
      if (req.url === '/api/rooms') return rooms.handle(req, res, next)
      if (req.url === '/api/story-save') {
        storySaves ??= storySaveService(filename)
        return storySaves.handle(req, res, next)
      }
      return scores.handle(req, res, next)
    },
    close() {
      rooms.close()
      storySaves?.close()
      scores.close()
    },
  }
}

export function gameApi(root) {
  function mount(server) {
    let service
    server.middlewares.use((request, response, next) => {
      if (!request.url.startsWith('/api/')) return next()
      service ??= gameService(resolve(root, '.data/scores.sqlite'), resolve(root, 'public/tracks/index.json'))
      service.handle(request, response, next).catch(next)
    })
    server.httpServer?.once('close', () => service?.close())
  }
  return { name: 'game-api', configureServer: mount, configurePreviewServer: mount }
}

if (import.meta.main) {
  const service = gameService(resolve(process.env.STREET_ROD_DATA || '.data', 'scores.sqlite'))
  const server = createServer((request, response) => {
    service.handle(request, response, () => response.writeHead(404).end()).catch(() => response.writeHead(500).end())
  })
  server.on('close', () => service.close())
  server.listen(Number(process.env.PORT || 5175), '127.0.0.1')
}
