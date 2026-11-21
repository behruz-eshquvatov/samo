import { useQuery } from '@tanstack/react-query'
import { api, unwrap } from '../api/client'
import { Card, ErrorNotice, Loading, PageHeader, StatusPill, formatDateTime } from '../components/ui'

const money = (amount: string, currency: string) => {
  try {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(Number(amount))
  } catch {
    return `${amount} ${currency}`
  }
}

/** Only real https links are shown; the API returns placeholder addresses for some billing links. */
const safeLink = (url: string | null | undefined) => (url && /^https:\/\//.test(url) ? url : null)

export function Billing() {
  const invoices = useQuery({
    queryKey: ['invoices'],
    queryFn: () => unwrap(api.GET('/api/v1/partner/billing/invoices')),
  })

  return (
    <>
      <PageHeader title="Billing" />
      <div className="notice notice-warn">
        <strong>Online payment is not connected yet.</strong> To update your card or change your plan, contact the
        Samo team.
      </div>
      <Card title="Invoices" flush>
        <ErrorNotice error={invoices.error} />
        {invoices.isPending && <Loading />}
        {invoices.data?.length === 0 && <p className="empty">No invoices yet.</p>}
        {invoices.data && invoices.data.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Paid</th>
                  <th>
                    <span className="sr-only">Documents</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {invoices.data.map((inv) => {
                  const view = safeLink(inv.hosted_invoice_url)
                  const pdf = safeLink(inv.pdf_url)
                  return (
                    <tr key={inv.id}>
                      <td className="mono">{inv.invoice_number}</td>
                      <td>{formatDateTime(inv.created_at).split(',')[0]}</td>
                      <td>{money(String(inv.amount), inv.currency)}</td>
                      <td>
                        <StatusPill status={inv.status} />
                      </td>
                      <td className="muted">{inv.paid_at ? formatDateTime(inv.paid_at).split(',')[0] : '—'}</td>
                      <td>
                        <div className="inline" style={{ flexWrap: 'nowrap' }}>
                          {view && (
                            <a className="btn btn-sm" href={view} target="_blank" rel="noreferrer">
                              View
                            </a>
                          )}
                          {pdf && (
                            <a className="btn btn-sm" href={pdf} target="_blank" rel="noreferrer">
                              PDF
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
