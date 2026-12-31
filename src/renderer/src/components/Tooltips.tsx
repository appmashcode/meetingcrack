import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// One tooltip for the whole app: hovering anything with a title (or an icon button with only an
// aria-label) shows what it does, at once and readable, instead of Windows' small, late tooltip.
// The title moves to data-tip on first hover, so the native one never shows as well. A shortcut at
// the end of the text, "(Ctrl+Shift+V)", is shown as keys.

const SHOW_AFTER_MS = 300
const GAP = 8
const EDGE = 8

/** The element whose help to show: the nearest one with a title, data-tip or a labelled button. */
function tipTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null
  const el = node.closest<HTMLElement>('[title], [data-tip], button[aria-label]')
  if (!el) return null
  // Typing boxes keep the native tooltip: one in front of the text being typed gets in the way.
  if (el.matches('input, textarea, select, [contenteditable="true"]')) return null
  return el
}

function tipText(el: HTMLElement): string {
  const title = el.getAttribute('title')
  if (title) {
    el.dataset.tip = title
    el.removeAttribute('title')
  }
  return (el.dataset.tip || el.getAttribute('aria-label') || '').trim()
}

/** "Answer (Enter)" → the words and the keys. */
function splitKeys(text: string): { words: string; keys: string } {
  const m = text.match(/^(.*?)\s*\(([^()]*\b(?:Ctrl|Shift|Alt|Enter|Esc|Win)\b[^()]*)\)\s*\.?$/)
  return m ? { words: m[1], keys: m[2] } : { words: text, keys: '' }
}

export function Tooltips() {
  const [tip, setTip] = useState<{ text: string; rect: DOMRect } | null>(null)
  const [place, setPlace] = useState<{ left: number; top: number; below: boolean } | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let timer = 0
    let current: HTMLElement | null = null
    const hide = (): void => {
      window.clearTimeout(timer)
      current = null
      setTip(null)
    }
    const over = (e: PointerEvent): void => {
      const el = tipTarget(e.target)
      if (el === current) return
      window.clearTimeout(timer)
      current = el
      setTip(null)
      if (!el) return
      const text = tipText(el)
      if (!text) return
      timer = window.setTimeout(() => {
        if (current === el && el.isConnected) setTip({ text: el.dataset.tip || text, rect: el.getBoundingClientRect() })
      }, SHOW_AFTER_MS)
    }
    const out = (e: PointerEvent): void => {
      if (current && !current.contains(e.relatedTarget as Node | null)) hide()
    }
    document.addEventListener('pointerover', over, true)
    document.addEventListener('pointerout', out, true)
    // A click, a key, scrolling or leaving the window ends it: the help is for before acting.
    document.addEventListener('pointerdown', hide, true)
    document.addEventListener('keydown', hide, true)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('blur', hide)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('pointerover', over, true)
      document.removeEventListener('pointerout', out, true)
      document.removeEventListener('pointerdown', hide, true)
      document.removeEventListener('keydown', hide, true)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('blur', hide)
    }
  }, [])

  // Below the element, or above it when there is no room; always inside the window.
  useLayoutEffect(() => {
    if (!tip || !box.current) {
      setPlace(null)
      return
    }
    const { width, height } = box.current.getBoundingClientRect()
    const r = tip.rect
    const below = r.bottom + GAP + height <= window.innerHeight - EDGE || r.top - GAP - height < EDGE
    const top = below ? r.bottom + GAP : r.top - GAP - height
    const left = Math.min(Math.max(EDGE, r.left + r.width / 2 - width / 2), window.innerWidth - EDGE - width)
    setPlace({ left, top, below })
  }, [tip])

  if (!tip) return null
  const { words, keys } = splitKeys(tip.text)
  return (
    <div
      ref={box}
      role="tooltip"
      className={`app-tip${place ? ' shown' : ''}${place?.below === false ? ' above' : ''}`}
      style={place ? { left: place.left, top: place.top } : { left: -9999, top: -9999 }}
    >
      <span>{words}</span>
      {keys && <kbd>{keys}</kbd>}
    </div>
  )
}
