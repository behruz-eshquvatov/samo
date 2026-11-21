import { useState, type FormEvent } from 'react'
import { apiUrl } from '../api/client'
import { setToken } from './token'

type State = { kind: 'idle' } | { kind: 'checking' } | { kind: 'error'; message: string }

/** Accepts the bare token or a pasted header line such as `Authorization: Bearer abc`. */
export function normalizeToken(raw: string): string {
  return raw
    .trim()
    .replace(/^authorization\s*:\s*/i, '')
    .replace(/^bearer\s+/i, '')
    .replace(/^["']|["']$/g, '')
    .trim()
}

export function SignIn() {
  const [value, setValue] = useState('')
  const [state, setState] = useState<State>({ kind: 'idle' })

  async function submit(event: FormEvent) {
    event.preventDefault()
    const token = normalizeToken(value)
    if (!token) return
    setState({ kind: 'checking' })
    try {
      const response = await fetch(apiUrl('/api/v1/partner/me'), {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (response.ok) {
        setToken(token)
        return
      }
      const body = await response.json().catch(() => null)
      if (response.status === 401) {
        setState({
          kind: 'error',
          message: `Samo did not accept this access key (${token.length} characters, ending “${token.slice(-4)}”). Check that you pasted the whole key and nothing else.`,
        })
      } else if (response.status === 403 && body?.code === 'partner_suspended') {
        setState({
          kind: 'error',
          message: 'Your business account is suspended, so you cannot sign in. Contact the Samo team.',
        })
      } else {
        setState({ kind: 'error', message: body?.detail || `Samo answered with status ${response.status}.` })
      }
    } catch {
      setState({ kind: 'error', message: 'Cannot reach Samo. Check your connection and try again.' })
    }
  }

  return (
    <main className="signin">
      <form className="signin-card" onSubmit={submit}>
        <div className="brand">
          <img className="brand-mark brand-mark-lg" src="/samo-bird.png" alt="" width={52} height={56} />
          <span className="brand-name">
            Samo <span className="muted">Partner</span>
          </span>
        </div>
        <h1>Sign in to manage your venue</h1>
        <p className="muted">
          Use the access key the Samo team gave you. It stays in this browser tab and is sent only to Samo.
        </p>
        <label className="field">
          <span>Access key</span>
          <input
            className="input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
          />
        </label>
        {state.kind === 'error' && (
          <p className="notice notice-danger" role="alert">
            {state.message}
          </p>
        )}
        <button className="btn btn-primary" type="submit" disabled={state.kind === 'checking' || !value.trim()}>
          {state.kind === 'checking' ? 'Checking…' : 'Sign in'}
        </button>
        <p className="small muted">New to Samo? Ask the Samo team to add your business and send you a key.</p>
      </form>
    </main>
  )
}
