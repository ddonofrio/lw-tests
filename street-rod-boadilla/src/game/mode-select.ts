export function createModeSelect(root: HTMLElement, signal: AbortSignal, openArcade: () => void) {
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
  button('story', 'STORY MODE').disabled = true
  button('options', 'OPTIONS').disabled = true

  function hide() {
    menu.hidden = true
    delete menu.dataset.leaving
  }
  function enterArcade() {
    if (signal.aborted || !menu.dataset.leaving) return
    hide()
    openArcade()
  }
  arcade.addEventListener(
    'click',
    () => {
      if (menu.hidden || menu.dataset.leaving) return
      menu.dataset.leaving = 'true'
      // Reduced motion skips the exit. A preference change mid-animation can cancel it.
      const [exit] = menu.getAnimations()
      if (exit) void exit.finished.then(enterArcade, enterArcade)
      else enterArcade()
    },
    { signal },
  )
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
