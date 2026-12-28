import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, rmdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'
import { editorSelections, saveStreetSelection } from '../editor/selections-server.mjs'

const section = {
  tile: '2_-1',
  roadIndex: 2,
  segmentIndex: 0,
  partIndex: 1,
  name: 'Avenida de Adolfo Suárez',
  highway: 'living_street',
  widthMeters: 6,
  points: [
    [810, -316],
    [830, -320],
  ],
}

async function editor(t, hook = 'configureServer') {
  const root = await mkdtemp(join(tmpdir(), 'street-editor-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  let post
  editorSelections()[hook]({
    config: { root, base: './', logger: { error: assert.fail } },
    middlewares: {
      use(path, handle) {
        assert.equal(path, '/__editor/selections')
        post = handle
      },
    },
  })
  return async (remoteAddress, localAddress, headers = {}) => {
    const data = { kind: 'street', name: 'Test Street', sections: [section] }
    const host = localAddress === '::1' ? '[::1]:5173' : localAddress + ':5173'
    const request = Object.assign(Readable.from([Buffer.from(JSON.stringify(data))]), {
      method: 'POST',
      socket: { remoteAddress, localAddress },
      headers: { host, origin: 'http://' + host, 'content-type': 'application/json', ...headers },
    })
    const response = {
      setHeader() {},
      end(body) {
        this.body = JSON.parse(body)
      },
    }
    await post(request, response, assert.fail)
    return { status: response.statusCode, body: response.body, root }
  }
}

test('the editor and preview save from the same machine through its own network address', async t => {
  for (const hook of ['configureServer', 'configurePreviewServer']) {
    const post = await editor(t, hook)
    const address = '192.168.1.3'
    const saved = await post(address, address)
    assert.equal(saved.status, 201)
    const record = JSON.parse(await readFile(join(saved.root, saved.body.filename), 'utf8'))
    assert.deepEqual(record.sections, [section])
    // The same name on another local connection must reach the duplicate-name check.
    assert.equal((await post('::ffff:' + address, address)).status, 409)
    assert.equal((await post('127.0.0.1', '127.0.0.1', { origin: undefined })).status, 409)
    assert.equal((await post('::1', '::1')).status, 409)
  }
})

test('another computer or a different origin cannot save selections', async t => {
  const post = await editor(t)
  const local = '192.168.1.3'
  const other = await post('192.168.1.7', local, { 'x-forwarded-for': local })
  assert.equal(other.status, 403)
  assert.equal((await post(undefined, undefined)).status, 403)
  for (const origin of ['http://192.168.1.3:5174', 'https://192.168.1.3:5173', 'null', undefined]) {
    assert.equal((await post(local, local, { origin })).status, 403)
  }
  assert.equal((await post(local, local, { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.deepEqual(await readdir(other.root), [])
})

test('simultaneous saves publish complete readable records and protect an existing name', async () => {
  const root = await mkdtemp(join(tmpdir(), 'street-selection-test-'))
  const folder = join(root, 'editor', 'selections')
  try {
    const data = { kind: 'street', sections: [section] }
    const [one, two] = await Promise.all([
      saveStreetSelection(root, { ...data, name: 'Palace Approach' }),
      saveStreetSelection(root, { ...data, name: 'Nearby Streets' }),
    ])
    assert.equal(one.filename, 'editor/selections/street-palace-approach.json')
    assert.notEqual(one.filename, two.filename)
    const saved = JSON.parse(await readFile(join(root, one.filename), 'utf8'))
    assert.equal(saved.name, 'Palace Approach')
    assert.deepEqual(saved.streetNames, [section.name])
    assert.deepEqual(saved.sections, [section])

    const collision = { ...data, name: 'New name' }
    const responses = await Promise.allSettled([saveStreetSelection(root, collision), saveStreetSelection(root, collision)])
    assert.equal(responses.filter(result => result.status === 'fulfilled').length, 1)
    assert.equal(responses.find(result => result.status === 'rejected').reason.status, 409)
    await assert.rejects(saveStreetSelection(root, { ...data, name: ' palace approach ' }), { status: 409 })
    await assert.rejects(saveStreetSelection(root, { ...data, name: 'Invalid', sections: [] }), { status: 400 })
  } finally {
    for (const file of await readdir(folder)) await unlink(join(folder, file))
    await rmdir(folder)
    await rmdir(join(root, 'editor'))
    await rmdir(join(root, '.tmp'))
    await rmdir(root)
  }
})
