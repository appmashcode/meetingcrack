import type { ProfileScore, ProfileTarget } from '../lib/profileScore'
import { Icon } from '../components/Icon'

/** "Profile 45% · 3 things to add": the more the AI knows, the fewer [placeholders] in answers. */
export function ProfileMeter({ score, onGo }: { score: ProfileScore; onGo: (t: ProfileTarget) => void }) {
  const { percent, missing } = score
  const level = percent >= 80 ? 'good' : percent >= 50 ? 'mid' : 'low'
  return (
    <div className={`profile-meter ${level}`}>
      <div className="pm-top">
        <b>Profile {percent}%</b>
        <span className="muted">
          {missing.length
            ? `Add ${missing.length === 1 ? 'this' : 'these'} and answers use your real details instead of [blanks]:`
            : 'Complete. The AI knows enough to answer with your real details.'}
        </span>
      </div>
      <div className="pm-bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${percent}%` }} />
      </div>
      {missing.length > 0 && (
        <div className="pm-chips">
          {missing.slice(0, 6).map((i) => (
            <button key={i.label} type="button" className="pm-chip" onClick={() => onGo(i.target)}>
              <Icon name="plus" size={12} />
              {i.label}
            </button>
          ))}
          {missing.length > 6 && <span className="muted small">+{missing.length - 6} more</span>}
        </div>
      )}
    </div>
  )
}
