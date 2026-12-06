import type { ReactNode } from 'react'
import { Icon } from './Icon'

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="logo" style={{ width: size, height: size }}>
      <Icon name="chat" size={size * 0.62} />
    </span>
  )
}

/** Draggable custom title bar (the window is frameless). */
export function TitleBar({ children, compact }: { children?: ReactNode; compact?: boolean }) {
  return (
    <div className={`titlebar ${compact ? 'compact' : ''}`}>
      <div className="titlebar-content">{children}</div>
      <div className="window-buttons no-drag">
        <button type="button" title="Minimize" onClick={() => window.api.minimize()}>
          <Icon name="minus" size={16} />
        </button>
        <button type="button" className="close" title="Close" onClick={() => window.api.close()}>
          <Icon name="x" size={16} />
        </button>
      </div>
    </div>
  )
}
