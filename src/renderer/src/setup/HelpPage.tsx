import { Icon } from '../components/Icon'
import { Card } from '../components/ui'
import { HOTKEYS } from '../lib/options'

const FLOW = [
  { icon: 'mic', title: 'Sunna', text: 'Meeting ki awaaz computer se capture hoti hai: Zoom, Teams, Google Meet, sab.' },
  { icon: 'translate', title: 'Samajhna', text: 'Har baat text mein aur aap ki language mein translate hoti hai.' },
  { icon: 'sparkle', title: 'Jawab', text: 'Sawal pehchaan kar, aap ke CV aur context se, usi language mein jawab.' },
  { icon: 'chat', title: 'Bolna', text: 'Jawab parh kar confidence se bolein. Mushkil alfaaz ka talaffuz bhi diya hota hai.' }
]

const TIPS = [
  'Headphones use karein, taake aap ka mic meeting ki awaaz dobara na sune.',
  'Meeting se pehle Meeting Mode mein CV / project details zaroor daalein.',
  'Jawab banne tak screen par diya hua "filler" jumla bolna shuru kar dein, khamoshi nahi hogi.',
  'Sawal samajh na aaye to Explain dabayein, ya Phrases se "Could you repeat that?" bolein.',
  'Overlay ko "Top center" par rakhein taake parhte waqt nazar camera ki taraf rahe.',
  'Groq free limit khatam ho jaye to Settings mein chhota model (llama-3.1-8b-instant) chunein.'
]

export function HelpPage() {
  return (
    <div className="page">
      <header className="page-head">
        <h2>Help & Hotkeys</h2>
        <p className="muted">App kaise kaam karti hai aur behtar result ke tips.</p>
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

      <Card title="Hotkeys" icon={<Icon name="list" />} subtitle="Live session ke dauran har jagah kaam karti hain, chahe meeting window saamne ho.">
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
