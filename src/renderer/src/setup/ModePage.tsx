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
    { key: 'cv', label: 'CV / Resume', placeholder: 'Apna CV yahan paste karein ya file upload karein (PDF, DOCX, TXT).', rows: 7, importable: true },
    { key: 'jobDescription', label: 'Job Description', placeholder: 'Job post ki details paste karein.', rows: 5, importable: true },
    { key: 'company', label: 'Company / Project Context', placeholder: 'Company kya karti hai, product, team…', rows: 3 },
    { key: 'custom', label: 'Custom Instructions', placeholder: 'Misaal: Mera notice period 1 month hai. Expected salary [X] hai. Remote kaam chahiye.', rows: 3 }
  ],
  standup: [
    { key: 'dailyUpdate', label: 'Daily Update', placeholder: 'Kal: login API complete ki.\nAaj: frontend integrate karunga.\nBlockers: koi nahi.', rows: 5 },
    { key: 'agenda', label: 'Agenda / Topic', placeholder: 'Aaj ki meeting kis baare mein hai?', rows: 3 },
    { key: 'currentTasks', label: 'Current Tasks', placeholder: 'Jira tickets, features, deadlines…', rows: 4, importable: true },
    { key: 'custom', label: 'Custom Instructions', placeholder: 'Misaal: Team lead ka naam Ahmed hai. Hum React Native use karte hain.', rows: 3 }
  ],
  client: [
    { key: 'project', label: 'Project Details', placeholder: 'Client ka project / job post paste karein.', rows: 5, importable: true },
    { key: 'skills', label: 'Skills & Portfolio', placeholder: 'Aap ki skills, pichle projects, portfolio links…', rows: 4, importable: true },
    { key: 'rates', label: 'Rate & Availability', placeholder: 'Misaal: $25/hour, ya fixed price $500. 30 hours/week available. 2 hafte mein deliver.', rows: 3 },
    { key: 'custom', label: 'Custom Instructions', placeholder: 'Misaal: Price kam na karna. Milestones mein payment maangna.', rows: 3 }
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
    <div className="page">
      <header className="page-head">
        <h2>Meeting Mode</h2>
        <p className="muted">Meeting ki type chunein aur context dein. Jitna achha context, utna achha jawab.</p>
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

      <Card title="About You" icon={<Icon name="user" />} subtitle="Jawab aap ki taraf se banenge.">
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
