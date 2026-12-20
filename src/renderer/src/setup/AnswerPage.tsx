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
    <div className="page two-col">
      <header className="page-head">
        <h2>Answer Controls</h2>
        <p className="muted">How answers are written, and which language you understand best.</p>
      </header>

      <Card title="Languages" icon={<Icon name="translate" />}>
        <div className="grid-2">
          <Field label="My language" hint="Translations, meanings and explanations are shown in this language.">
            <select value={settings.nativeLanguage} onChange={(e) => update({ nativeLanguage: e.target.value })}>
              {NATIVE_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l === 'Roman Urdu' ? 'Roman Urdu (Urdu in English letters)' : l === 'Urdu' ? 'Urdu (اردو)' : l}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Meeting language"
            hint="Auto: answers are written in whatever language the other person speaks."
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
          label="⚡ Turbo answers"
          hint="Answers use the fastest model: they arrive much sooner but are a little less polished. Keep it off for tough interviews."
          checked={settings.turboAnswers}
          onChange={(v) => update({ turboAnswers: v })}
        />
        <Toggle
          label="Translate everything"
          hint="Show the meaning in your language under everything the other person says."
          checked={settings.autoTranslate}
          onChange={(v) => update({ autoTranslate: v })}
        />
        <Toggle
          label="Detect questions and answer automatically"
          hint="When off, answers are only written when you press the button or hotkey (saves Groq free limit)."
          checked={settings.autoAnswer}
          onChange={(v) => update({ autoAnswer: v })}
        />
      </Card>
    </div>
  )
}
