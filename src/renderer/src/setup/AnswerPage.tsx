import type { Settings } from '@shared/types'
import { MEETING_LANGUAGES, NATIVE_LANGUAGES } from '@shared/defaults'
import { Icon } from '../components/Icon'
import { Card, Chips, Field, Segmented, Toggle } from '../components/ui'
import { LENGTH_OPTIONS, STYLE_OPTIONS } from '../lib/options'

export function AnswerPage({
  settings,
  update
}: {
  settings: Settings
  update: (patch: Partial<Settings>) => void
}) {
  return (
    <div className="page">
      <header className="page-head">
        <h2>Answer Controls</h2>
        <p className="muted">Jawab kaise banay, aur aap kis language mein samajhna chahte hain.</p>
      </header>

      <Card title="Languages" icon={<Icon name="translate" />}>
        <div className="grid-2">
          <Field label="Meri language (samajhne ke liye)" hint="Translation, matlab aur explanation isi mein aayenge.">
            <select value={settings.nativeLanguage} onChange={(e) => update({ nativeLanguage: e.target.value })}>
              {NATIVE_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l === 'Roman Urdu' ? 'Roman Urdu (Aap kaise hain)' : l === 'Urdu' ? 'Urdu (اردو)' : l}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Meeting ki language"
            hint="Auto: saamne wala jis language mein bolega, jawab usi mein banega."
          >
            <select value={settings.meetingLanguage} onChange={(e) => update({ meetingLanguage: e.target.value })}>
              <option value="auto">Auto detect (recommended)</option>
              {MEETING_LANGUAGES.map((l) => (
                <option key={l.code} value={l.name}>
                  {l.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Card>

      <Card title="Answer" icon={<Icon name="sliders" />}>
        <div className="fields">
          <Field label="Answer Length">
            <Segmented value={settings.answerLength} options={LENGTH_OPTIONS} onChange={(v) => update({ answerLength: v })} />
          </Field>
          <Field label="Answer Style">
            <Chips value={settings.answerStyle} options={STYLE_OPTIONS} onChange={(v) => update({ answerStyle: v })} />
          </Field>
        </div>
      </Card>

      <Card title="Automatic" icon={<Icon name="sparkle" />}>
        <Toggle
          label="⚡ Turbo jawab"
          hint="Jawab sab se tez model se banega: bohat jaldi aata hai, thora kam polished. Mushkil interview mein band rakhein."
          checked={settings.turboAnswers}
          onChange={(v) => update({ turboAnswers: v })}
        />
        <Toggle
          label="Har baat ka translation dikhao"
          hint="Saamne wala jo bhi bole, uske neeche aap ki language mein matlab."
          checked={settings.autoTranslate}
          onChange={(v) => update({ autoTranslate: v })}
        />
        <Toggle
          label="Sawal pehchaan kar khud jawab banao"
          hint="Band karein to sirf button/hotkey dabane par jawab banega (Groq ki free limit bachti hai)."
          checked={settings.autoAnswer}
          onChange={(v) => update({ autoAnswer: v })}
        />
      </Card>
    </div>
  )
}
