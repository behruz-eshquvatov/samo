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

const looksLikeHash = (token: string) => /^[0-9a-f]{64}$/i.test(token)

export function SignIn() {
  const [value, setValue] = useState('')
  const [state, setState] = useState<State>({ kind: 'idle' })

  async function submit(event: FormEvent) {
    event.preventDefault()
    const token = normalizeToken(value)
    if (!token) return
    if (looksLikeHash(token)) {
      setState({
        kind: 'error',
        message:
          'This looks like the SHA-256 hash of a token. The hash goes in the API settings; sign in with the token itself.',
      })
      return
    }
    setState({ kind: 'checking' })
    try {
      const response = await fetch(apiUrl('/api/v1/admin/overview'), {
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
          message: `The API did not accept this staff token (${token.length} characters, ending “${token.slice(-4)}”). Check that you pasted the whole token and nothing else.`,
        })
      } else if (response.status === 403 && body?.code === 'admin_role_required') {
        setState({
          kind: 'error',
          message:
            'This is a read-only staff token. The API currently blocks read-only staff from every admin route, so ask for a content administrator token.',
        })
      } else {
        setState({ kind: 'error', message: body?.detail || `The API answered with status ${response.status}.` })
      }
    } catch {
      setState({ kind: 'error', message: 'Cannot reach the API. Check that the admin backend is running.' })
    }
  }

  return (
    <main className="signin">
      <form className="signin-card" onSubmit={submit}>
        <div className="brand">
          <img className="brand-mark brand-mark-lg" src="/samo-bird.png" alt="" width={52} height={56} />
          <span className="brand-name">
            Samo <span className="muted">Admin</span>
          </span>
        </div>
        <h1>Sign in with your staff token</h1>
        <p className="muted">
          Staff tokens are issued by whoever runs the Samo API. The token stays in this browser tab and is sent only to
          the Samo API.
        </p>
        <label className="field">
          <span>Staff token</span>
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
      </form>
    </main>
  )
}
