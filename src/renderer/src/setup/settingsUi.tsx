import type { ReactNode } from 'react'
import { Icon } from '../components/Icon'

/** Building blocks of the settings screen, in the style of Windows 11 Settings. */

export function Section({
  title,
  desc,
  action,
  children
}: {
  title: string
  desc?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="s-section">
      <div className="s-section-head">
        <div>
          <h3>{title}</h3>
          {desc && <p>{desc}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

/** A white panel holding rows, with thin lines between them. */
export function Group({ children }: { children: ReactNode }) {
  return <div className="s-group">{children}</div>
}

/** One setting: icon, name and a short explanation on the left, its control on the right. */
export function SettingRow({
  icon,
  title,
  desc,
  children,
  wide
}: {
  icon?: string
  title: ReactNode
  desc?: ReactNode
  children?: ReactNode
  /** Put the control under the text (for wide controls). */
  wide?: boolean
}) {
  return (
    <div className={`s-row${wide ? ' wide' : ''}`}>
      {icon && (
        <span className="s-row-icon">
          <Icon name={icon} size={18} />
        </span>
      )}
      <div className="s-row-text">
        <span className="s-row-title">{title}</span>
        {desc && <span className="s-row-desc">{desc}</span>}
      </div>
      {children !== undefined && <div className="s-row-control">{children}</div>}
    </div>
  )
}

export function Switch({
  on,
  onChange,
  label,
  disabled
}: {
  on: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      className={`switch ${on ? 'on' : ''}`}
      onClick={() => onChange(!on)}
    >
      <span />
    </button>
  )
}
