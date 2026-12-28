import assert from 'node:assert/strict'
import test from 'node:test'
import { createMultiplayerMenu } from '../src/game/multiplayer-menu.ts'

function mount(t) {
  const commands = [],
    life = new AbortController()
  const document = { createElement, defaultView: { setTimeout, clearTimeout } }
  function createElement(tag) {
    return Object.assign(new EventTarget(), {
      tag,
      ownerDocument: document,
      dataset: {},
      children: [],
      attributes: {},
      append(...nodes) {
        this.children.push(...nodes)
      },
      replaceChildren(...nodes) {
        this.children = nodes
      },
      setAttribute(key, value) {
        this.attributes[key] = value
      },
      focus() {
        document.activeElement = this
      },
      click() {
        if (!this.disabled) this.dispatchEvent(new Event('click'))
      },
      remove() {
        this.removed = true
      },
    })
  }
  const root = createElement('section'),
    modes = createElement('div')
  const race = createElement('button')
  modes.append(race)
  race.after = node => modes.append(node)
  modes.querySelector = () => race
  const menu = createMultiplayerMenu(root, modes, life.signal, (...args) => commands.push(args))
  t.after(() => life.abort())
  const visible = node => (node.hidden ? [] : [node, ...node.children.flatMap(visible)])
  const button = (name, value) =>
    visible(root).find(node => node.dataset.action === name && (value === undefined || node.dataset.value === value))
  return { menu, modes, root, document, button, commands, life }
}

const rooms = [{ id: 'opaque "id"', host: '<Ace>', track: 'Track 1', count: 1 }]
const host = { id: 'a', nickname: '<Ace>', plate: 'A', car: 'mini', ready: true }
const guest = { id: 'b', nickname: 'Sam', plate: 'B', car: 'hatch', ready: false }
const room = { id: rooms[0].id, host: host.id, track: rooms[0].track, players: [host, guest] }

test('menu opens from the race choices, joins by opaque id, and backs out one level at a time', t => {
  const { menu, modes, button, commands, document } = mount(t)
  assert.equal(menu.visible, false)
  modes.children[1].click()
  menu.open()
  assert.equal(menu.visible, true)
  button('create').click()
  button('browse').click()
  assert.equal(button('join'), undefined)
  menu.update({ self: 'b', rooms })
  button('join').focus()
  menu.update({ self: 'b', rooms: [{ ...rooms[0], count: 2 }] })
  assert.equal(document.activeElement, button('join'))
  button('join').click()
  menu.update({ self: 'b', rooms: [{ ...rooms[0], full: true }] })
  assert.ok(button('join').disabled)
  assert.equal(document.activeElement, button('back'))
  menu.back()
  assert.ok(button('browse'))
  menu.back()
  menu.close()
  assert.equal(menu.visible, false)
  assert.deepEqual(commands, [['open'], ['create'], ['join', rooms[0].id], ['close']])
})

test('only the host can kick or start, with two or more ready drivers including the host', t => {
  const { menu, button, commands } = mount(t)
  const show = (players, startAt) => menu.update({ self: 'a', rooms, room: { ...room, players, startAt } })
  show([host])
  menu.open()
  assert.ok(button('start').disabled)
  assert.equal(button('kick', 'a'), undefined)
  show([host, guest])
  button('kick', 'b').click()
  assert.ok(button('start').disabled)
  const readyGuest = { ...guest, ready: true }
  show([{ ...host, ready: false }, readyGuest])
  assert.ok(button('start').disabled)
  show([host, readyGuest])
  button('start').click()
  show([host, readyGuest], 1000)
  assert.ok(button('start').disabled)
  assert.ok(button('ready').disabled)
  assert.deepEqual(commands, [['kick', 'b'], ['start']])
})

test('only the host can fill open grid slots with AI before launch', t => {
  const { menu, button, commands, root } = mount(t)
  menu.open()
  menu.update({ self: host.id, rooms, room })
  button('addAI').click()
  const ai = { ...guest, id: 'ai', ai: true, ready: true }
  menu.update({ self: host.id, rooms, room: { ...room, players: [host, ai] } })
  const labels = node => [node.textContent, ...node.children.flatMap(labels)]
  assert.ok(labels(root).includes('AI'))
  assert.equal(button('start').disabled, false)
  button('kick', ai.id).click()
  assert.deepEqual(commands, [['addAI'], ['kick', ai.id]])
  menu.update({ self: host.id, rooms, room: { ...room, players: [host, guest, ai, ai, ai, ai] } })
  assert.ok(button('addAI').disabled)
  menu.update({ self: host.id, rooms, room: { ...room, startAt: 123 } })
  assert.ok(button('addAI').disabled)
  menu.update({ self: guest.id, rooms, room })
  assert.equal(button('addAI'), undefined)
})

test('guests can change car, confirm readiness and leave without gaining host controls', t => {
  const { menu, button, commands, document } = mount(t)
  menu.open()
  menu.update({ self: 'b', rooms, room })
  assert.equal(button('start'), undefined)
  assert.equal(button('kick'), undefined)
  assert.equal(button('car', 'hatch').attributes['aria-pressed'], 'true')
  button('car', 'torino').click()
  button('ready').focus()
  button('ready').click()
  menu.update({ self: 'b', rooms, room: { ...room, players: [host, { ...guest, ready: true }] } })
  assert.equal(document.activeElement, button('ready'))
  assert.equal(button('ready').attributes['aria-pressed'], 'true')
  menu.back()
  menu.update({ self: 'b', rooms })
  assert.ok(button('browse'))
  assert.deepEqual(commands, [['car', 'torino'], ['ready'], ['leave']])
})

test('polling preserves live controls and arrow navigation until the roster changes', t => {
  const { menu, root, button, document } = mount(t)
  menu.open()
  menu.update({ self: 'b', rooms, room })
  const ready = button('ready')
  menu.update({ self: 'b', rooms: [], room: structuredClone(room) })
  assert.equal(ready, button('ready'))
  root.children[0].dispatchEvent(Object.assign(new Event('keydown'), { key: 'ArrowLeft' }))
  assert.equal(document.activeElement, button('car', 'mini'))
})

test('notifications leave focus alone and only offer entry from the main menu', t => {
  const { menu, modes, commands, button, document, life, root } = mount(t)
  modes.children[0].focus()
  menu.notice('<Ace>')
  assert.equal(document.activeElement, modes.children[0])
  assert.equal(button('open').textContent, '<Ace> started a race')
  assert.equal(button('open').children[0].textContent, ' · MULTIPLAYER')
  button('open').click()
  modes.hidden = true
  menu.notice('Sam')
  button('open').click()
  menu.error('Room closed')
  assert.equal(root.children[1].children[0].textContent, 'Room closed')
  assert.equal(button('open'), undefined)
  life.abort()
  assert.ok(root.children.every(node => node.removed))
  assert.ok(modes.children[1].removed)
  assert.deepEqual(commands, [['open']])
})
