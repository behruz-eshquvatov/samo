import { useState, type FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '../api/client'
import { OFFER_STATUS, useOffers } from '../api/queries'
import { Card, ErrorNotice, Field, Loading, Pill } from '../components/ui'

type Offer = Schemas['PartnerOfferDetail']
type VenueDetail = Schemas['PartnerVenueDetail']

// Offer dates are whole days in Tashkent time.
const TZ = '+05:00'
const startOfDay = (day: string) => `${day}T00:00:00${TZ}`
const endOfDay = (day: string) => `${day}T23:59:59${TZ}`
const dayOf = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date(iso))
const showDay = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Tashkent' }).format(
    new Date(iso),
  )
const today = () => dayOf(new Date().toISOString())
const inDays = (n: number) => dayOf(new Date(Date.now() + n * 86_400_000).toISOString())

export function Offers() {
  const venue = useOutletContext<VenueDetail>()
  const offers = useOffers(venue.id)
  const [editing, setEditing] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  return (
    <div className="row">
      <div className="col grow-3">
        <Card
          title="Offers"
          flush
          aside={
            !creating && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
                New offer
              </button>
            )
          }
        >
          <ErrorNotice error={offers.error} />
          {offers.isPending && <Loading />}
          {offers.data?.length === 0 && !creating && (
            <p className="empty">No offers yet. Offers show on your venue page in the Samo app once approved.</p>
          )}
          {offers.data?.map((offer) =>
            editing === offer.id ? (
              <div key={offer.id} className="list-row" style={{ display: 'block' }}>
                <OfferForm venueId={venue.id} offer={offer} onDone={() => setEditing(null)} />
              </div>
            ) : (
              <OfferRow key={offer.id} offer={offer} venueId={venue.id} onEdit={() => setEditing(offer.id)} />
            ),
          )}
        </Card>
      </div>
      <div className="col grow-2">
        {creating ? (
          <Card title="New offer">
            <OfferForm venueId={venue.id} onDone={() => setCreating(false)} />
          </Card>
        ) : (
          <Card title="How offers work">
            <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: '20px' }}>
              <li>You create an offer. It goes to the Samo team for review.</li>
              <li>Once approved it shows as Live on your venue in the Samo app, between its start and end dates.</li>
              <li>Mark an offer as sponsored if you pay to promote it. Travelers see your disclosure text with it.</li>
            </ol>
          </Card>
        )}
      </div>
    </div>
  )
}

function OfferRow({ offer, venueId, onEdit }: { offer: Offer; venueId: string; onEdit: () => void }) {
  const queryClient = useQueryClient()
  const status = OFFER_STATUS[offer.status] ?? { label: offer.status, tone: 'neutral' as const }
  const remove = useMutation({
    mutationFn: () =>
      unwrap(api.DELETE('/api/v1/partner/offers/{offer_id}', { params: { path: { offer_id: offer.id } } })),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['offers', venueId] }),
  })
  return (
    <article className="list-row" style={{ alignItems: 'flex-start' }}>
      <div className="grow stack" style={{ gap: 4 }}>
        <div className="inline">
          <span className="list-title">{offer.title}</span>
          <Pill tone={status.tone}>{status.label}</Pill>
          {offer.discount_percent != null && <Pill tone="info">{offer.discount_percent}% off</Pill>}
          {offer.is_sponsored && <Pill tone="neutral">Sponsored</Pill>}
        </div>
        <p>{offer.description}</p>
        <span className="small muted">
          {showDay(offer.valid_from)} to {showDay(offer.valid_through)}
          {offer.promo_code && <> · code <span className="mono">{offer.promo_code}</span></>}
        </span>
        {offer.terms && <span className="small muted">Terms: {offer.terms}</span>}
        <ErrorNotice error={remove.error} />
      </div>
      <div className="inline">
        <button type="button" className="btn btn-sm" onClick={onEdit}>
          Edit
        </button>
        <button
          type="button"
          className="btn btn-sm btn-danger"
          disabled={remove.isPending}
          onClick={() => {
            if (window.confirm(`Delete “${offer.title}”? Travelers will stop seeing it.`)) remove.mutate()
          }}
        >
          Delete
        </button>
      </div>
    </article>
  )
}

function OfferForm({ venueId, offer, onDone }: { venueId: string; offer?: Offer; onDone: () => void }) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState(offer?.title ?? '')
  const [description, setDescription] = useState(offer?.description ?? '')
  const [discount, setDiscount] = useState(offer?.discount_percent != null ? String(offer.discount_percent) : '')
  const [promo, setPromo] = useState(offer?.promo_code ?? '')
  const [terms, setTerms] = useState(offer?.terms ?? '')
  const [from, setFrom] = useState(offer ? dayOf(offer.valid_from) : today())
  const [through, setThrough] = useState(offer ? dayOf(offer.valid_through) : inDays(30))
  const [sponsored, setSponsored] = useState(false)
  const [disclosure, setDisclosure] = useState('Sponsored promotion')
  const [problem, setProblem] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: async () => {
      const percent = discount.trim() ? Number(discount) : null
      const common = {
        title: title.trim(),
        description: description.trim(),
        discount_percent: percent,
        promo_code: promo.trim() || null,
        terms: terms.trim() || null,
        valid_from: startOfDay(from),
        valid_through: endOfDay(through),
      }
      if (offer) {
        return unwrap(
          api.PATCH('/api/v1/partner/offers/{offer_id}', { params: { path: { offer_id: offer.id } }, body: common }),
        )
      }
      return unwrap(
        api.POST('/api/v1/partner/venues/{venue_id}/offers', {
          params: { path: { venue_id: venueId } },
          body: { ...common, is_sponsored: sponsored, sponsorship_disclosure: sponsored ? disclosure.trim() : null },
        }),
      )
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['offers', venueId] })
      onDone()
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    const percent = Number(discount)
    if (!title.trim() || !description.trim()) return setProblem('Add a title and a description.')
    if (discount.trim() && (!Number.isInteger(percent) || percent < 1 || percent > 100))
      return setProblem('The discount must be a whole number from 1 to 100.')
    if (!from || !through || through < from) return setProblem('The end date must be on or after the start date.')
    if (sponsored && !disclosure.trim()) return setProblem('Add the text travelers see for a sponsored offer.')
    setProblem(null)
    save.mutate()
  }

  return (
    <form className="stack" onSubmit={submit}>
      <Field label="Title" hint="up to 200 characters">
        <input className="input" maxLength={200} value={title} placeholder="10% off plov for Samo guests" onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Description" hint={`${description.length} of 1000`}>
        <textarea className="textarea" rows={3} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <div className="grid-fields">
        <Field label="Discount" hint="% · optional">
          <input className="input" inputMode="numeric" value={discount} onChange={(e) => setDiscount(e.target.value)} />
        </Field>
        <Field label="Promo code" hint="optional">
          <input className="input" maxLength={50} value={promo} onChange={(e) => setPromo(e.target.value)} />
        </Field>
        <Field label="Starts">
          <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="Ends">
          <input className="input" type="date" value={through} onChange={(e) => setThrough(e.target.value)} />
        </Field>
      </div>
      <Field label="Terms" hint="optional, for example dine-in only">
        <textarea className="textarea" rows={2} maxLength={1000} value={terms} onChange={(e) => setTerms(e.target.value)} />
      </Field>
      {!offer && (
        <>
          <label className="check">
            <input type="checkbox" checked={sponsored} onChange={(e) => setSponsored(e.target.checked)} />
            This is a paid, sponsored promotion
          </label>
          {sponsored && (
            <Field label="Text travelers see" hint="up to 200 characters">
              <input className="input" maxLength={200} value={disclosure} onChange={(e) => setDisclosure(e.target.value)} />
            </Field>
          )}
        </>
      )}
      {problem && <p className="notice notice-danger">{problem}</p>}
      <ErrorNotice error={save.error} />
      <div className="inline">
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : offer ? 'Save offer' : 'Send for review'}
        </button>
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  )
}
