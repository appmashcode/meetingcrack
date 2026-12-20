import { Icon } from '../components/Icon'
import { Card } from '../components/ui'
import { HOTKEYS } from '../lib/options'

const FLOW = [
  { icon: 'mic', title: 'Listen', text: 'Meeting audio is captured from your computer: Zoom, Teams, Google Meet, any app.' },
  { icon: 'translate', title: 'Understand', text: 'Everything said is turned into text and translated into your language.' },
  { icon: 'sparkle', title: 'Answer', text: 'Questions are detected and answered from your CV and context, in the same language.' },
  { icon: 'chat', title: 'Speak', text: 'Read the answer and say it with confidence. Hard words come with pronunciation tips.' }
]

const TIPS = [
  'Use headphones so your mic does not pick up the meeting audio again.',
  'Before the meeting, add your CV or project details in Meeting Mode.',
  'While the answer loads, start with the filler sentence on screen so there is no silence.',
  'If you do not understand a question, press Explain, or say "Could you repeat that?" from Phrases.',
  'Put the overlay at "Top center" so your eyes stay near the camera while reading.',
  'Groq counts limits per model and per account: check Settings → Groq limits, add another account, or use a different model.'
]

export function HelpPage() {
  return (
    <div className="page two-col">
      <header className="page-head">
        <h2>Help & Hotkeys</h2>
        <p className="muted">How the app works and tips for better results.</p>
      </header>

      <div className="flow">
        {FLOW.map((f, i) => (
          <div className="flow-step" key={f.title}>
            <span className="flow-icon">
              <Icon name={f.icon} size={20} />
            </span>
            <b>
              {i + 1}. {f.title}
            </b>
            <span className="muted">{f.text}</span>
          </div>
        ))}
      </div>

      <Card title="Hotkeys" icon={<Icon name="list" />} subtitle="Work everywhere during a live session, even when the meeting window is in front.">
        <div className="hotkeys">
          {HOTKEYS.map((h) => (
            <div className="hotkey" key={h.keys}>
              <kbd>{h.keys}</kbd>
              <span>{h.action}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Tips" icon={<Icon name="help" />}>
        <ul className="tips">
          {TIPS.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
