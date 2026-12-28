// Load the road and simulate AI away from the HTTP and standings event loop.
import { parentPort } from 'node:worker_threads'
import { prepareGrid, startGrid } from './ai-grid.mjs'

const towns = new Map(),
  races = new Map()
let timer
function update() {
  const now = Date.now()
  for (const [id, grid] of races) {
    grid.advance(now, 60)
    parentPort.postMessage({ type: 'update', id, players: grid.snapshot() })
    if (grid.done()) races.delete(id)
  }
  if (!races.size) {
    clearInterval(timer)
    timer = undefined
  }
}

parentPort.on('message', async message => {
  const { type, id, track } = message
  if (type === 'prepare') {
    towns.set(track, await prepareGrid(track))
    parentPort.postMessage({ type: 'ready', track })
  } else if (type === 'start') {
    races.set(id, startGrid(towns.get(track), message.players, message.startAt))
    timer ??= setInterval(update, 200)
  } else if (type === 'human') races.get(id)?.human(message)
  else if (type === 'stop') races.delete(id)
})
