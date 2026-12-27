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
  arcade.addEventListener('click', () => {
    menu.hidden = true
    openArcade()
  }, { signal })
  root.append(menu)
  signal.addEventListener('abort', () => menu.remove(), { once: true })

  return {
    get visible() { return !menu.hidden },
    show() {
      menu.hidden = false
      arcade.focus({ preventScroll: true })
    },
    hide() { menu.hidden = true },
  }
}
