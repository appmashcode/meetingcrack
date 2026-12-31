import { memo, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'

/** Reads a pasted or dropped image file as base64 data (without the data: prefix). */
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

/**
 * Always under the transcript: type or paste a question, or paste/drop a screenshot, and the
 * answer appears in the answer card while listening goes on. Memoised with stable callbacks,
 * so streaming answers never redraw it.
 */
export const AskBar = memo(function AskBar({
  askText,
  askImage,
  askClipboard,
  askScreen
}: {
  askText: (text: string) => string | null
  askImage: (pngBase64: string) => Promise<void>
  askClipboard: () => Promise<void>
  askScreen: () => Promise<void>
}) {
  const [text, setText] = useState('')
  const [shooting, setShooting] = useState(false)
  const shoot = async (): Promise<void> => {
    if (shooting) return
    setShooting(true)
    try {
      await askScreen()
    } finally {
      setShooting(false)
    }
  }
  const [dragging, setDragging] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)

  // Grows with the text up to four lines, then scrolls.
  const fit = (): void => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 96)}px`
  }
  const ask = (): void => {
    if (!askText(text)) return
    setText('')
    requestAnimationFrame(fit)
  }
  const image = async (file: File | undefined | null): Promise<boolean> => {
    if (!file || !file.type.startsWith('image/')) return false
    await askImage(await fileToBase64(file))
    return true
  }

  return (
    <div
      className={`ask-bar${dragging ? ' dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        void image(e.dataTransfer.files[0])
      }}
    >
      <div className="ask-row">
        {/* Always here, also once an answer has replaced the big buttons in the middle: small, with
            what they do on hover. */}
        <button
          type="button"
          className="icon-btn ask-tool"
          onClick={() => void askClipboard()}
          title="Paste question or screenshot: answers what you copied, text or a screenshot (Ctrl+Shift+V)"
          aria-label="Paste question or screenshot"
        >
          <Icon name="paste" size={16} />
        </button>
        <button
          type="button"
          className="icon-btn ask-tool"
          onClick={() => void shoot()}
          disabled={shooting}
          title="Take screenshot: answers the question on your screen. This window stays out of the picture"
          aria-label="Take screenshot"
        >
          {shooting ? <Spinner small /> : <Icon name="camera" size={16} />}
        </button>
        <textarea
          ref={box}
          rows={1}
          value={text}
          placeholder="Type or paste a question, then Enter"
          title="Enter answers it. Copied it somewhere else? Ctrl+Shift+V answers it from any app."
          onChange={(e) => {
            setText(e.target.value)
            fit()
          }}
          onPaste={(e) => {
            const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'))
            if (file) {
              e.preventDefault()
              void image(file)
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              ask()
            }
          }}
        />
        <button
          type="button"
          className="icon-btn ask-send"
          onClick={ask}
          disabled={!text.trim()}
          title="Answer (Enter)"
        >
          <Icon name="sparkle" size={16} />
        </button>
      </div>
    </div>
  )
})
