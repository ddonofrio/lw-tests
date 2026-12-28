export function createModeSelect(root: HTMLElement, signal: AbortSignal, openArcade: () => void, openStory: () => void) {
  const document = root.ownerDocument
  const menu = document.createElement('nav')
  menu.className = 'srb-mode-select'
  menu.setAttribute('aria-label', 'Game modes')
  menu.hidden = true
  function button(mode: string, label: string) {
    const node = document.createElement('button')
    node.type = 'button'
    node.dataset.mode = mode
    node.textContent = label
    menu.append(node)
    return node
  }
  const arcade = button('arcade', 'ARCADE MODE')
  const story = button('story', 'STORY MODE')
  button('options', 'OPTIONS').disabled = true

  function hide() {
    menu.hidden = true
    delete menu.dataset.leaving
  }
  function enter(open: () => void) {
    if (signal.aborted || !menu.dataset.leaving) return
    hide()
    open()
  }
  for (const [node, open] of [
    [arcade, openArcade],
    [story, openStory],
  ] as const) {
    node.addEventListener('pointerenter', () => node.focus({ preventScroll: true }), { signal })
    node.addEventListener(
      'click',
      () => {
        if (menu.hidden || menu.dataset.leaving) return
        menu.dataset.leaving = 'true'
        // Reduced motion skips the exit. A preference change mid-animation can cancel it.
        const [exit] = menu.getAnimations()
        const finish = () => enter(open)
        if (exit) void exit.finished.then(finish, finish)
        else finish()
      },
      { signal },
    )
  }
  root.append(menu)
  signal.addEventListener('abort', () => menu.remove(), { once: true })
  return menuActions(menu, arcade, hide)
}

function menuActions(menu: HTMLElement, arcade: HTMLButtonElement, hide: () => void) {
  return {
    get visible() {
      return !menu.hidden
    },
    get coversScene() {
      return !menu.hidden && !menu.dataset.leaving
    },
    show() {
      menu.hidden = false
      arcade.focus({ preventScroll: true })
    },
    hide,
  }
}
