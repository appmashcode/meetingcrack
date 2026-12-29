// Reads a screenshot with an AI model that sees the image (Qwen on Groq), next to the Windows OCR.
// The OCR loses code symbols ("num % 2 === 0" was read "num num") and lines in small, coloured
// code; the vision model copies them as shown, in about half a second. When it is off, limited,
// slow or fails, the OCR text is used as before, so a screenshot always gets an answer.
// It runs whenever a Groq key is set, also when Groq is switched off for answers (the user chose
// this: answers can come from the local AI while screenshots are still read exactly).
import { nativeImage, net } from 'electron'
import { readImageText } from './ocr'
import { getApiKey, groqAvailable } from './store'
import { GROQ_BASE } from './groq'

const VISION_MODEL = 'qwen/qwen3.8-27b'
/** Longer than this and the OCR text is used: an answer should not wait on it. */
const VISION_TIMEOUT_MS = 6000
/** Wider screenshots are made smaller: the image costs tokens, and Groq allows 7000 a minute. */
const MAX_WIDTH = 1920
/** After a limit, the OCR alone for a while: no request that is sure to fail. */
const LIMIT_PAUSE_MS = 60_000

const PROMPT = `Write out the whole question or task in this screenshot as plain text, from its first line (title, number, task statement) to its last (answer options, examples, the answer box label), exactly as shown: every word, option and line of code character for character, with line breaks and indentation. A task can be split into panels (statement, examples, code editor): copy every panel. Code in a code editor belongs to the task. A closed dropdown (select box) shows only its current value: write it as "[dropdown, shows: <value>]" on the line of its item. An open dropdown list: copy every option in it. If an answer box already has text typed in it, copy that text last, after a line "Already typed in the answer box:". Leave out browser tabs, menus, buttons and other windows. Do not answer it and add nothing of your own.`

let pausedUntil = 0

/** The screenshot as a JPEG no wider than a full-HD screen. */
function shrink(png: Buffer): Buffer {
  let image = nativeImage.createFromBuffer(png)
  const { width, height } = image.getSize()
  if (!width || !height) return png
  if (width > MAX_WIDTH) image = image.resize({ width: MAX_WIDTH, height: Math.round((height * MAX_WIDTH) / width), quality: 'good' })
  return image.toJPEG(90)
}

/** The text of the question as the vision model reads it, or null to use the OCR. */
async function readWithVision(png: Buffer): Promise<string | null> {
  const apiKey = getApiKey()
  if (!apiKey || !groqAvailable() || Date.now() < pausedUntil) return null
  try {
    // Sent on its own, not through the Groq client: a limit on this model must not mark the whole
    // account as limited, which would stop the answers.
    const res = await net.fetch(`${GROQ_BASE}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: VISION_MODEL,
        temperature: 0,
        // Groq also allows 1000 output tokens a minute on this model: a long task still fits.
        max_tokens: 900,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: PROMPT },
              { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${shrink(png).toString('base64')}` } }
            ]
          }
        ]
      }),
      signal: AbortSignal.timeout(VISION_TIMEOUT_MS)
    })
    if (res.status === 429) pausedUntil = Date.now() + LIMIT_PAUSE_MS
    if (!res.ok) {
      console.warn(`[vision] ${res.status}: the OCR text is used`)
      return null
    }
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const text = clean(body.choices?.[0]?.message?.content ?? '')
    if (text) console.info('[vision] the screenshot was read by the vision model')
    return text
  } catch (err) {
    console.warn('[vision] failed, the OCR text is used:', err instanceof Error ? err.message : err)
    return null
  }
}

/** The model's text without hidden reasoning and code fence lines; null when it read nothing useful. */
export function clean(text: string): string | null {
  const out = text
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .split('\n')
    .filter((l) => !/^\s*```[\w+#.-]*\s*$/.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return out.replace(/\s/g, '').length >= 15 ? out : null
}

/**
 * The text in a screenshot: what the vision model read, which keeps code exact, or else the OCR
 * text. Both start at once, so the OCR costs no time when it is needed.
 */
export async function readScreenshotText(png: Buffer): Promise<string> {
  const ocr = readImageText(png)
  // A failed OCR must not end the call while the vision model may still answer.
  ocr.catch(() => undefined)
  const seen = await readWithVision(png)
  return seen ?? (await ocr)
}
