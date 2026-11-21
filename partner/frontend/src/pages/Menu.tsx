import { useState, type FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '../api/client'
import { Card, ErrorNotice, Field, Loading } from '../components/ui'

type VenueDetail = Schemas['PartnerVenueDetail']
type Dish = { name: string; price: string; currency: string; description: string }

// The API stores dishes as an object keyed by dish; this portal keys them by a
// slug of the name and keeps name, price, currency and description in each.
type StoredDish = { name?: string; price?: string | number | null; currency?: string; description?: string | null }

function slug(text: string, taken: Set<string>): string {
  const base =
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
      .replace(/^-|-$/g, '') || 'dish'
  let key = base
  for (let i = 2; taken.has(key); i++) key = `${base}-${i}`
  taken.add(key)
  return key
}

function fromStored(menu: unknown): { dishes: Dish[]; notes: string } {
  const value = (menu ?? {}) as { dishes?: Record<string, StoredDish>; provenance_notes?: string | null }
  const dishes = Object.entries(value.dishes ?? {}).map(([key, d]) => ({
    name: d?.name ?? key,
    price: d?.price != null ? String(d.price) : '',
    currency: d?.currency ?? 'UZS',
    description: d?.description ?? '',
  }))
  return { dishes, notes: value.provenance_notes ?? '' }
}

export function Menu() {
  const venue = useOutletContext<VenueDetail>()
  const menu = useQuery({
    queryKey: ['menu', venue.id],
    queryFn: () =>
      unwrap(api.GET('/api/v1/partner/venues/{venue_id}/menu', { params: { path: { venue_id: venue.id } } })),
  })
  if (menu.isPending) return <Loading />
  if (menu.error) return <ErrorNotice error={menu.error} />
  const initial = fromStored((menu.data as { menu?: unknown }).menu)
  return <MenuEditor key={JSON.stringify(initial)} venueId={venue.id} initial={initial} />
}

function MenuEditor({ venueId, initial }: { venueId: string; initial: { dishes: Dish[]; notes: string } }) {
  const queryClient = useQueryClient()
  const [dishes, setDishes] = useState<Dish[]>(initial.dishes.length ? initial.dishes : [{ name: '', price: '', currency: 'UZS', description: '' }])
  const [notes, setNotes] = useState(initial.notes)
  const [problem, setProblem] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: (body: Schemas['VenueMenuUpsert']) =>
      unwrap(api.PUT('/api/v1/partner/venues/{venue_id}/menu', { params: { path: { venue_id: venueId } }, body })),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['menu', venueId] }),
  })

  const update = (index: number, patch: Partial<Dish>) =>
    setDishes(dishes.map((d, i) => (i === index ? { ...d, ...patch } : d)))

  function submit(event: FormEvent) {
    event.preventDefault()
    const filled = dishes.filter((d) => d.name.trim())
    for (const d of filled) {
      if (d.price.trim() && (Number.isNaN(Number(d.price)) || Number(d.price) < 0))
        return setProblem(`The price for ${d.name} must be a number.`)
      if (d.price.trim() && !/^[A-Za-z]{3}$/.test(d.currency.trim()))
        return setProblem(`Use a three-letter currency code such as UZS for ${d.name}.`)
    }
    setProblem(null)
    const taken = new Set<string>()
    const stored: Record<string, StoredDish> = {}
    for (const d of filled) {
      stored[slug(d.name, taken)] = {
        name: d.name.trim(),
        price: d.price.trim() || null,
        currency: d.currency.trim().toUpperCase() || 'UZS',
        description: d.description.trim() || null,
      }
    }
    save.mutate({ dishes: stored, provenance_notes: notes.trim() || null })
  }

  return (
    <form className="row" onSubmit={submit}>
      <div className="col grow-3">
        <Card
          title="Dishes"
          aside={<span className="small muted">{dishes.filter((d) => d.name.trim()).length} on the menu</span>}
        >
          {dishes.map((dish, index) => (
            <div key={index} className="sub-box">
              <div className="grid-fields">
                <Field label="Dish" className="grow-2">
                  <input className="input" value={dish.name} placeholder="Plov" onChange={(e) => update(index, { name: e.target.value })} />
                </Field>
                <Field label="Price" hint="optional">
                  <input className="input" inputMode="decimal" value={dish.price} onChange={(e) => update(index, { price: e.target.value })} />
                </Field>
                <Field label="Currency">
                  <input className="input" maxLength={3} value={dish.currency} onChange={(e) => update(index, { currency: e.target.value })} />
                </Field>
              </div>
              <div className="inline" style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}>
                <Field label="Short description" hint="optional" className="grow-3">
                  <input className="input" maxLength={200} value={dish.description} onChange={(e) => update(index, { description: e.target.value })} />
                </Field>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  aria-label={`Remove ${dish.name || 'dish'}`}
                  onClick={() => setDishes(dishes.filter((_, i) => i !== index))}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-soft btn-sm"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => setDishes([...dishes, { name: '', price: '', currency: 'UZS', description: '' }])}
          >
            Add dish
          </button>
        </Card>
      </div>
      <div className="col grow-2">
        <Card title="Save menu">
          <Field label="Where these prices come from" hint="optional, for example printed menu, November 2026">
            <textarea className="textarea" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          {problem && <p className="notice notice-danger">{problem}</p>}
          <ErrorNotice error={save.error} />
          {save.isSuccess && <p className="notice notice-success">Menu saved.</p>}
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save menu'}
          </button>
          <p className="small muted">Saving replaces your whole menu. Rows without a dish name are left out.</p>
        </Card>
        <div className="notice notice-warn">
          <strong>Not shown in the app yet.</strong> Samo stores your menu, but the traveler app currently lists dishes
          from Samo’s own catalog. Your menu will appear there once the Samo team connects it.
        </div>
      </div>
    </form>
  )
}
