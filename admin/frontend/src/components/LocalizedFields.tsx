import { useState } from 'react'
import { LANGS, type Lang } from '../api/queries'
import { Chips, Field } from './ui'

export type Localized = Record<Lang, string>

export const emptyLocalized = (): Localized => ({ en: '', uz: '', ru: '' })

export function localizedProblems(label: string, value: Localized, max: number): string[] {
  const problems: string[] = []
  for (const { code, label: lang } of LANGS) {
    const text = value[code].trim()
    if (!text) problems.push(`${label}: fill in the ${lang} text.`)
    else if (text.length > max) problems.push(`${label}: the ${lang} text is longer than ${max} characters.`)
  }
  return problems
}

/** Three single-line inputs, one per language. */
export function LocalizedInputs(props: { value: Localized; onChange: (value: Localized) => void; max?: number }) {
  return (
    <div className="grid-fields">
      {LANGS.map(({ code, label }) => (
        <Field key={code} label={label}>
          <input
            className="input"
            maxLength={props.max ?? 160}
            value={props.value[code]}
            onChange={(e) => props.onChange({ ...props.value, [code]: e.target.value })}
          />
        </Field>
      ))}
    </div>
  )
}

/** One long-text area with a language switcher. */
export function LocalizedTextarea(props: {
  value: Localized
  onChange: (value: Localized) => void
  noun: string
  rows?: number
  max?: number
}) {
  const [lang, setLang] = useState<Lang>('en')
  const max = props.max ?? 8000
  const label = LANGS.find((l) => l.code === lang)?.label
  return (
    <div className="stack">
      <Chips
        label={`${props.noun} language`}
        value={lang}
        onChange={setLang}
        options={LANGS.map((l) => ({
          value: l.code,
          label: `${l.code.toUpperCase()}${props.value[l.code].trim() ? '' : ' · empty'}`,
        }))}
      />
      <Field label={`${label} ${props.noun.toLowerCase()}`} hint={`${props.value[lang].length} of ${max}`}>
        <textarea
          className="textarea"
          rows={props.rows ?? 6}
          maxLength={max}
          value={props.value[lang]}
          onChange={(e) => props.onChange({ ...props.value, [lang]: e.target.value })}
        />
      </Field>
    </div>
  )
}
