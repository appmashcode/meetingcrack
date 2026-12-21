import { Icon } from '../components/Icon'
import { HOTKEYS } from '../lib/options'
import { Group, Section, SettingRow } from './settingsUi'

const FLOW = [
  { icon: 'mic', title: 'Listen', text: 'Meeting sound is picked up from your computer: Zoom, Teams, Meet or any app.' },
  { icon: 'translate', title: 'Understand', text: 'Everything said becomes text, with the meaning in your language.' },
  { icon: 'sparkle', title: 'Answer', text: 'Questions are spotted and answered from your CV and notes.' },
  { icon: 'chat', title: 'Speak', text: 'Read the answer out loud. Hard words come with how to say them.' }
]

const TIPS = [
  { icon: 'mic', text: 'Use headphones, so your microphone does not pick up the meeting sound a second time.' },
  { icon: 'file', text: 'Before the meeting, add your CV or project details on the Meeting page.' },
  { icon: 'chat', text: 'While an answer is being written, start with the opening line on screen so there is no silence.' },
  { icon: 'help', text: 'Did not understand a question? Press Explain, or say "Could you repeat that?" from Phrases.' },
  { icon: 'maximize', text: 'The meeting window sits as a bar along the top; drag it under your camera so you look at the other person while reading.' },
  { icon: 'gauge', text: 'If Groq reaches its limit, a backup answers by itself. Settings shows who is answering and what is left.' }
]

/** "Ctrl + Shift + E" as separate key caps. */
function Keys({ keys }: { keys: string }) {
  return (
    <span className="keys">
      {keys.split(' + ').map((k, i) => (
        <span key={k} className="keys-item">
          {i > 0 && <span className="keys-plus">+</span>}
          <kbd>{k}</kbd>
        </span>
      ))}
    </span>
  )
}

export function HelpPage() {
  return (
    <div className="page settings-page">
      <header className="page-head">
        <h2>Help</h2>
        <p className="muted">How the app works, keyboard shortcuts and tips for better results.</p>
      </header>

      <Section title="How it works">
        <div className="flow">
          {FLOW.map((f, i) => (
            <div className="flow-step" key={f.title}>
              <span className="flow-num">{i + 1}</span>
              <span className="flow-icon">
                <Icon name={f.icon} size={20} />
              </span>
              <b>{f.title}</b>
              <span className="muted">{f.text}</span>
            </div>
          ))}
        </div>
      </Section>

      <div className="settings-grid">
        <div className="settings-col">
          <Section title="Keyboard shortcuts" desc="They work everywhere during a meeting, even when another app is in front.">
            <Group>
              {HOTKEYS.map((h) => (
                <SettingRow key={h.keys} icon={h.icon} title={h.action} desc={h.hint}>
                  <Keys keys={h.keys} />
                </SettingRow>
              ))}
            </Group>
          </Section>
        </div>
        <div className="settings-col">
          <Section title="Tips">
            <Group>
              {TIPS.map((t) => (
                <SettingRow key={t.text} icon={t.icon} title={<span className="tip-text">{t.text}</span>} />
              ))}
            </Group>
          </Section>
        </div>
      </div>
    </div>
  )
}
