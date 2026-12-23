import type { Settings } from '@shared/types'
import { MEETING_LANGUAGES, NATIVE_LANGUAGES, WPM_RANGE } from '@shared/defaults'
import { Chips, Segmented } from '../components/ui'
import { LENGTH_HINTS, LENGTH_OPTIONS, STYLE_OPTIONS } from '../lib/options'
import { Group, Section, SettingRow, Switch } from './settingsUi'

export function AnswerPage({
  settings,
  update
}: {
  settings: Settings
  update: (patch: Partial<Settings>) => void
}) {
  const style = STYLE_OPTIONS.find((o) => o.value === settings.answerStyle)

  return (
    <div className="page settings-page">
      <header className="page-head">
        <h2>Answers</h2>
        <p className="muted">How answers are written, and which language you understand best.</p>
      </header>

      <div className="settings-grid">
        <div className="settings-col">
          <Section title="Languages">
            <Group>
              <SettingRow
                icon="translate"
                title="My language"
                desc="Translations, meanings and explanations are shown in this language."
              >
                <select
                  className="s-select"
                  value={settings.nativeLanguage}
                  onChange={(e) => update({ nativeLanguage: e.target.value })}
                >
                  {NATIVE_LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l === 'Urdu' ? 'Urdu (اردو)' : l}
                    </option>
                  ))}
                </select>
              </SettingRow>
              <SettingRow
                icon="chat"
                title="Meeting language"
                desc="Answers are written in this language. Auto uses whatever the other person speaks."
              >
                <select
                  className="s-select"
                  value={settings.meetingLanguage}
                  onChange={(e) => update({ meetingLanguage: e.target.value })}
                >
                  <option value="auto">Auto detect</option>
                  {MEETING_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.name}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </SettingRow>
            </Group>
          </Section>

          <Section title="Answer style">
            <Group>
              <SettingRow icon="list" title="Length" desc={LENGTH_HINTS[settings.answerLength]}>
                <Segmented
                  value={settings.answerLength}
                  options={LENGTH_OPTIONS}
                  onChange={(v) => update({ answerLength: v })}
                />
              </SettingRow>
              <SettingRow icon="feather" title="Tone" desc={style?.hint} wide>
                <Chips value={settings.answerStyle} options={STYLE_OPTIONS} onChange={(v) => update({ answerStyle: v })} />
              </SettingRow>
            </Group>
          </Section>
        </div>

        <div className="settings-col">
          <Section title="Automatic">
            <Group>
              <SettingRow
                icon="sparkle"
                title="Answer questions by themselves"
                desc="When off, answers are written only when you press Answer or Ctrl + Shift + Space. Saves your Groq limit."
              >
                <Switch on={settings.autoAnswer} onChange={(v) => update({ autoAnswer: v })} label="Answer questions by themselves" />
              </SettingRow>
              <SettingRow
                icon="translate"
                title="Translate everything"
                desc="Shows the meaning in your language under everything the other person says."
              >
                <Switch on={settings.autoTranslate} onChange={(v) => update({ autoTranslate: v })} label="Translate everything" />
              </SettingRow>
              <SettingRow
                icon="gauge"
                title="Turbo answers"
                desc="Uses the fastest model: answers arrive sooner but are a little less polished. Keep it off for tough interviews."
              >
                <Switch on={settings.turboAnswers} onChange={(v) => update({ turboAnswers: v })} label="Turbo answers" />
              </SettingRow>
              <SettingRow
                icon="bolt"
                title="Start answers early"
                desc="When the other person pauses at the end of a question, the answer starts before they finish: about half a second sooner. Needs Local Whisper; uses the AI a little more."
              >
                <Switch on={settings.preAnswer} onChange={(v) => update({ preAnswer: v })} label="Start answers early" />
              </SettingRow>
            </Group>
          </Section>

          <Section title="Reading guide">
            <Group>
              <SettingRow
                icon="prompter"
                title="Reading speed"
                desc={`The guide button on an answer lights up its words at this speed (${settings.promptWpm} words a minute; most people speak 120 to 150). With the microphone on, it moves only while you speak.`}
              >
                <input
                  type="range"
                  className="s-range"
                  min={WPM_RANGE.min}
                  max={WPM_RANGE.max}
                  step={WPM_RANGE.step}
                  value={settings.promptWpm}
                  onChange={(e) => update({ promptWpm: Number(e.target.value) })}
                  aria-label="Reading speed"
                />
              </SettingRow>
            </Group>
          </Section>
        </div>
      </div>
    </div>
  )
}
