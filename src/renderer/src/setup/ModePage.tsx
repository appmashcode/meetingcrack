import { useState } from 'react'
import type { MeetingContexts, MeetingMode, Settings } from '@shared/types'
import { Icon } from '../components/Icon'
import { Card, Field } from '../components/ui'
import { MODE_INFO } from '../lib/options'

type ContextKey = keyof MeetingContexts['interview'] | keyof MeetingContexts['standup'] | keyof MeetingContexts['client']

interface FieldDef {
  key: ContextKey
  label: string
  placeholder: string
  rows: number
  importable?: boolean
}

const FIELDS: Record<MeetingMode, FieldDef[]> = {
  interview: [
    { key: 'cv', label: 'CV / Resume', placeholder: 'Paste your CV here or upload a file (PDF, DOCX, TXT).', rows: 7, importable: true },
    { key: 'jobDescription', label: 'Job Description', placeholder: 'Paste the job post details.', rows: 5, importable: true },
    { key: 'company', label: 'Company / Project Context', placeholder: 'What the company does, product, team…', rows: 3 },
    { key: 'custom', label: 'Custom Instructions', placeholder: 'Example: My notice period is 1 month. Expected salary is [X]. I want remote work.', rows: 3 }
  ],
  standup: [
    { key: 'dailyUpdate', label: 'Daily Update', placeholder: 'Yesterday: finished the login API.\nToday: integrating the frontend.\nBlockers: none.', rows: 5 },
    { key: 'agenda', label: 'Agenda / Topic', placeholder: 'What is today\'s meeting about?', rows: 3 },
    { key: 'currentTasks', label: 'Current Tasks', placeholder: 'Jira tickets, features, deadlines…', rows: 4, importable: true },
    { key: 'custom', label: 'Custom Instructions', placeholder: 'Example: The team lead is Ahmed. We use React Native.', rows: 3 }
  ],
  client: [
    { key: 'project', label: 'Project Details', placeholder: 'Paste the client\'s project or job post.', rows: 5, importable: true },
    { key: 'skills', label: 'Skills & Portfolio', placeholder: 'Your skills, past projects, portfolio links…', rows: 4, importable: true },
    { key: 'rates', label: 'Rate & Availability', placeholder: 'Example: $25/hour, or fixed price $500. Available 30 hours/week. Delivery in 2 weeks.', rows: 3 },
    { key: 'custom', label: 'Custom Instructions', placeholder: 'Example: Do not lower the price. Ask for milestone payments.', rows: 3 }
  ]
}

export function ModePage({
  settings,
  update
}: {
  settings: Settings
  update: (patch: Partial<Settings>) => void
}) {
  const [importMsg, setImportMsg] = useState<{ field: string; text: string; error?: boolean } | null>(null)
  const mode = settings.mode
  const ctx = settings.contexts[mode] as unknown as Record<string, string>

  const setField = (key: string, value: string): void => {
    update({
      contexts: { ...settings.contexts, [mode]: { ...settings.contexts[mode], [key]: value } }
    })
  }

  const importInto = async (key: string): Promise<void> => {
    const res = await window.api.importFile()
    if (!res.ok) return setImportMsg({ field: key, text: res.error, error: true })
    if (!res.data) return
    setField(key, res.data.text)
    setImportMsg({ field: key, text: `${res.data.name} se ${res.data.text.length.toLocaleString()} characters liye.` })
  }

  return (
    <div className="page page-mode">
      <header className="page-head">
        <h2>Meeting Mode</h2>
        <p className="muted">Choose the meeting type and add context. Better context means better answers.</p>
      </header>

      <div className="mode-cards">
        {(Object.keys(MODE_INFO) as MeetingMode[]).map((m) => (
          <button
            key={m}
            type="button"
            className={`mode-card ${mode === m ? 'active' : ''}`}
            onClick={() => update({ mode: m })}
          >
            <span className="mode-icon">
              <Icon name={MODE_INFO[m].icon} size={22} />
            </span>
            <span className="mode-title">{MODE_INFO[m].label}</span>
            <span className="mode-desc">{MODE_INFO[m].description}</span>
            {mode === m && (
              <span className="mode-check">
                <Icon name="check" size={14} />
              </span>
            )}
          </button>
        ))}
      </div>

      <Card title="About You" icon={<Icon name="user" />} subtitle="Answers are written as you.">
        <div className="grid-2">
          <Field label="Your name">
            <input
              value={settings.profile.name}
              placeholder="Muzammil"
              onChange={(e) => update({ profile: { ...settings.profile, name: e.target.value } })}
            />
          </Field>
          <Field label="Your role">
            <input
              value={settings.profile.role}
              placeholder="React Native developer, 4 years experience"
              onChange={(e) => update({ profile: { ...settings.profile, role: e.target.value } })}
            />
          </Field>
        </div>
      </Card>

      <Card title={`${MODE_INFO[mode].label} context`} icon={<Icon name="file" />}>
        <div className="fields">
          {FIELDS[mode].map((f) => {
            const key = f.key
            return (
              <Field
                key={key}
                label={f.label}
                hint={importMsg?.field === key ? importMsg.text : undefined}
                action={
                  f.importable ? (
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => importInto(key)}>
                      <Icon name="upload" size={14} /> Upload file
                    </button>
                  ) : undefined
                }
              >
                <textarea
                  rows={f.rows}
                  value={ctx[key] ?? ''}
                  placeholder={f.placeholder}
                  onChange={(e) => setField(key, e.target.value)}
                />
              </Field>
            )
          })}
        </div>
      </Card>
    </div>
  )
}
