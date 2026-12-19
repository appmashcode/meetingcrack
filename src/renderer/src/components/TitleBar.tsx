import { useEffect, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="logo" style={{ width: size, height: size }}>
      <Icon name="chat" size={size * 0.62} />
    </span>
  )
}

/** Follows whether the window is maximized, so the button can show maximize or restore. */
function useMaximized(): boolean {
  const [maximized, setMaximized] = useState(false)
  useEffect(() => {
    void window.api.windowInfo().then((i) => setMaximized(i.maximized))
    return window.api.onMaximized(setMaximized)
  }, [])
  return maximized
}

/** Draggable custom title bar (the window is frameless) with Windows 11 style caption buttons. */
export function TitleBar({ children, compact }: { children?: ReactNode; compact?: boolean }) {
  const maximized = useMaximized()
  return (
    <div className={`titlebar ${compact ? 'compact' : ''}`} onDoubleClick={(e) => {
      // Double-click on the empty bar maximizes, like any Windows app.
      if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('titlebar-content')) {
        void window.api.toggleMaximize()
      }
    }}>
      <div className="titlebar-content">{children}</div>
      <div className="window-buttons no-drag">
        <button type="button" title="Minimize" onClick={() => window.api.minimize()}>
          <Icon name="minus" size={15} />
        </button>
        <button
          type="button"
          title={maximized ? 'Restore' : 'Maximize'}
          onClick={() => window.api.toggleMaximize()}
        >
          <Icon name={maximized ? 'restore' : 'maximize'} size={13} />
        </button>
        <button type="button" className="close" title="Close" onClick={() => window.api.close()}>
          <Icon name="x" size={15} />
        </button>
      </div>
    </div>
  )
}
