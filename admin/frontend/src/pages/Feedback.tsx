import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, unwrap } from '../api/client'
import { Card, ErrorNotice, Loading, PageHeader, formatDateTime, shortId } from '../components/ui'

const LANGUAGE_NAMES: Record<string, string> = { en: 'English', uz: 'Uzbek', ru: 'Russian' }

export function Feedback() {
  const [copied, setCopied] = useState(false)
  const feedback = useQuery({
    queryKey: ['translation-feedback'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/translation-feedback', { params: { query: { limit: 100 } } })),
  })
  const items = feedback.data ?? []
  const pairs = new Map<string, number>()
  for (const item of items) {
    const key = `${LANGUAGE_NAMES[item.source_language] ?? item.source_language} to ${
      LANGUAGE_NAMES[item.target_language] ?? item.target_language
    }`
    pairs.set(key, (pairs.get(key) ?? 0) + 1)
  }

  async function copyAll() {
    const text = items
      .map((i) => `[${i.source_language} → ${i.target_language}] ${formatDateTime(i.created_at)}\n${i.correction}`)
      .join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Translation feedback"
        endpoint="GET /admin/translation-feedback"
        aside={feedback.data && <span className="small muted">Newest first · {items.length} reports</span>}
        actions={
          <button type="button" className="btn" disabled={items.length === 0} onClick={() => void copyAll()}>
            {copied ? 'Copied' : 'Copy all as text'}
          </button>
        }
      />
      <ErrorNotice error={feedback.error} />
      <div className="row">
        <Card flush className="grow-3">
          {feedback.isPending && <Loading />}
          {feedback.data && items.length === 0 && <p className="empty">No translation feedback yet.</p>}
          {items.map((item) => (
            <article key={item.id} className="list-row" style={{ alignItems: 'flex-start' }}>
              <span className="pill pill-info" style={{ flex: '0 0 84px', textAlign: 'center' }}>
                {item.source_language.toUpperCase()} → {item.target_language.toUpperCase()}
              </span>
              <div className="grow stack" style={{ gap: 4 }}>
                <p style={{ whiteSpace: 'pre-wrap' }}>{item.correction}</p>
                <span className="small muted">
                  {formatDateTime(item.created_at)} · guest <span className="mono">{shortId(item.guest_id)}</span>
                </span>
              </div>
            </article>
          ))}
          {items.length > 0 && (
            <p className="list-foot small muted">End of list · the API returns up to 100 reports and has no paging</p>
          )}
        </Card>
        <div className="col grow-1">
          <Card title="By language pair">
            {pairs.size === 0 ? (
              <p className="muted">No reports to count.</p>
            ) : (
              <dl className="kv">
                {[...pairs.entries()].map(([pair, count]) => (
                  <div key={pair} style={{ display: 'contents' }}>
                    <dt>{pair}</dt>
                    <dd>{count}</dd>
                  </div>
                ))}
              </dl>
            )}
            <span className="small muted">Counted from the loaded reports.</span>
          </Card>
          <div className="notice notice-warn">
            <strong>Read-only list.</strong> Each report carries the two languages, the guest’s correction, the guest ID
            and a time. The original text and the wrong translation are not stored, and a report cannot be marked as
            handled yet.
          </div>
        </div>
      </div>
    </>
  )
}
