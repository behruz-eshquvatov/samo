import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '../api/client'
import { useExperiences } from '../api/editorial'
import { destinationName, useDestinations } from '../api/queries'
import { CoordsFields, coordsFrom, coordsProblems, emptyCoords, isBlank, toPoint, type CoordsDraft } from '../components/CoordsFields'
import {
  LocalizedInputs,
  LocalizedTextarea,
  emptyLocalized,
  localizedProblems,
  type Localized,
} from '../components/LocalizedFields'
import { SourceFields, emptyVerifiedSource, sourceProblems, today, type VerifiedSource } from '../components/SourceFields'
import { Card, ErrorNotice, Field, Loading, PageHeader, PublishedPill } from '../components/ui'

type Experience = Schemas['ExperienceEditorView']
type OrganizerDraft = { name: string; booking_url: string; checked_on: string; amount: string; currency: string }

function organizerDraft(o?: Schemas['Organizer-Output']): OrganizerDraft {
  return {
    name: o?.name ?? '',
    booking_url: o?.booking_url ?? '',
    checked_on: o?.checked_on ?? today(),
    amount: o?.price_estimate?.amount ?? '',
    currency: o?.price_estimate?.currency ?? 'UZS',
  }
}

function money(amount: string, currency: string): Schemas['Money-Input'] | null {
  return amount.trim() ? { amount: amount.trim(), currency: currency.trim().toUpperCase() } : null
}

function moneyProblems(label: string, amount: string, currency: string): string[] {
  if (!amount.trim()) return []
  const problems: string[] = []
  if (Number.isNaN(Number(amount)) || Number(amount) < 0) problems.push(`${label}: the amount must be a number.`)
  if (!/^[A-Za-z]{3}$/.test(currency.trim())) problems.push(`${label}: use a three-letter currency code such as UZS.`)
  return problems
}

export function Experiences() {
  const experiences = useExperiences()
  const destinations = useDestinations()
  const [open, setOpen] = useState<string | null>(null)
  const list = experiences.data ?? []
  const selected = list.find((x) => x.experience_id === open)
  const published = list.filter((x) => x.published).length

  return (
    <>
      <PageHeader
        title="Experiences"
        endpoint="GET · POST /admin/experiences · PUT /admin/experiences/{experience_id}"
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setOpen('new')}>
            New experience
          </button>
        }
      />
      <ErrorNotice error={experiences.error} />
      <div className="row">
        <section className="card card-flush grow-1">
          <div className="card-head">
            <h2>{list.length} experiences</h2>
            <span className="card-aside small muted">
              {published} published · {list.length - published} drafts
            </span>
          </div>
          {experiences.isPending && <Loading />}
          {experiences.data && list.length === 0 && <p className="empty">No experiences yet.</p>}
          {list.map((x) => (
            <button
              key={x.experience_id}
              type="button"
              className={`list-row${x.experience_id === open ? ' selected' : ''}`}
              style={{ background: x.experience_id === open ? undefined : 'transparent', border: 0, borderTop: '1px solid var(--line)', font: 'inherit', textAlign: 'left', cursor: 'pointer', width: '100%' }}
              onClick={() => setOpen(x.experience_id)}
            >
              <span className="grow">
                <span className="list-title" style={{ display: 'block' }}>
                  {x.names.en}
                </span>
                <span className="small muted">
                  {destinationName(destinations.data?.items, x.destination_id)} · {x.duration_minutes} min ·{' '}
                  {x.providers?.length ?? 0} organizers
                </span>
              </span>
              <PublishedPill published={x.published} />
            </button>
          ))}
          <p className="list-foot small muted">
            Samo lists organizers and their booking links. It does not book or check live availability.
          </p>
        </section>
        <div className="col grow-3">
          {open === 'new' ? (
            <ExperienceForm key="new" onSaved={(x) => setOpen(x.experience_id)} />
          ) : selected ? (
            <ExperienceForm key={selected.experience_id} experience={selected} onSaved={() => undefined} />
          ) : (
            <Card>
              <p className="muted">Choose an experience to edit, or add a new one.</p>
            </Card>
          )}
        </div>
      </div>
    </>
  )
}

function ListEditor(props: { label: string; items: string[]; onChange: (items: string[]) => void; numbered?: boolean }) {
  return (
    <div className="stack">
      {props.items.map((item, index) => (
        <div key={index} className="inline" style={{ flexWrap: 'nowrap' }}>
          {props.numbered && (
            <span className="list-title muted" style={{ flex: '0 0 20px' }}>
              {index + 1}
            </span>
          )}
          <input
            className="input"
            aria-label={`${props.label} ${index + 1}`}
            maxLength={200}
            value={item}
            onChange={(e) => props.onChange(props.items.map((x, i) => (i === index ? e.target.value : x)))}
          />
          <button
            type="button"
            className="btn btn-icon"
            aria-label={`Remove ${props.label.toLowerCase()} ${index + 1}`}
            onClick={() => props.onChange(props.items.filter((_, i) => i !== index))}
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn btn-soft btn-sm"
        style={{ alignSelf: 'flex-start' }}
        onClick={() => props.onChange([...props.items, ''])}
      >
        Add {props.label.toLowerCase()}
      </button>
    </div>
  )
}

function ExperienceForm(props: { experience?: Experience; onSaved: (x: Schemas['ExperienceView']) => void }) {
  const x = props.experience
  const queryClient = useQueryClient()
  const destinations = useDestinations()
  const [names, setNames] = useState<Localized>(x?.names ?? emptyLocalized())
  const [descriptions, setDescriptions] = useState<Localized>(x?.descriptions ?? emptyLocalized())
  const [destinationId, setDestinationId] = useState(x?.destination_id ?? '')
  const [duration, setDuration] = useState(String(x?.duration_minutes ?? 120))
  const [itinerary, setItinerary] = useState<string[]>(x?.itinerary.length ? x.itinerary : [''])
  const [inclusions, setInclusions] = useState<string[]>(x?.inclusions ?? [])
  const [amount, setAmount] = useState(x?.price_estimate?.amount ?? '')
  const [currency, setCurrency] = useState(x?.price_estimate?.currency ?? 'UZS')
  const [meetingPoint, setMeetingPoint] = useState(x?.meeting_point ?? '')
  const [meetingCoords, setMeetingCoords] = useState<CoordsDraft>(
    x?.meeting_coordinates ? coordsFrom(x.meeting_coordinates) : emptyCoords(),
  )
  const [organizers, setOrganizers] = useState<OrganizerDraft[]>((x?.providers ?? []).map(organizerDraft))
  const [source, setSource] = useState<VerifiedSource>(x?.source ?? emptyVerifiedSource())
  const [published, setPublished] = useState(x?.published ?? false)
  const [problems, setProblems] = useState<string[]>([])
  const destination = destinationId || destinations.data?.items[0]?.id || ''

  const save = useMutation({
    mutationFn: (body: Schemas['ExperienceInput']) =>
      x
        ? unwrap(
            api.PUT('/api/v1/admin/experiences/{experience_id}', {
              params: { path: { experience_id: x.experience_id } },
              body,
            }),
          )
        : unwrap(api.POST('/api/v1/admin/experiences', { body })),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ['experiences'] })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
      props.onSaved(saved)
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    const steps = itinerary.map((s) => s.trim()).filter(Boolean)
    const minutes = Number(duration)
    const found = [
      ...(destination ? [] : ['Choose a city.']),
      ...localizedProblems('Names', names, 160),
      ...localizedProblems('Description', descriptions, 8000),
      ...(Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440 ? [] : ['Duration must be 1 to 1440 minutes.']),
      ...(steps.length ? [] : ['Add at least one itinerary step.']),
      ...moneyProblems('Price estimate', amount, currency),
      ...(isBlank(meetingCoords) ? [] : coordsProblems('Meeting point', meetingCoords)),
      ...organizers.flatMap((o, i) => [
        ...(o.name.trim() ? [] : [`Organizer ${i + 1}: add a name.`]),
        ...(/^https?:\/\/\S+$/.test(o.booking_url.trim()) ? [] : [`Organizer ${i + 1}: add a booking URL.`]),
        ...moneyProblems(`Organizer ${i + 1}`, o.amount, o.currency),
      ]),
      ...sourceProblems('Source', source),
    ]
    setProblems(found)
    if (found.length) return
    save.mutate({
      destination_id: destination,
      names,
      descriptions,
      duration_minutes: minutes,
      itinerary: steps,
      inclusions: inclusions.map((s) => s.trim()).filter(Boolean),
      price_estimate: money(amount, currency),
      meeting_point: meetingPoint.trim() || null,
      meeting_coordinates: isBlank(meetingCoords) ? null : toPoint(meetingCoords),
      providers: organizers.map((o) => ({
        name: o.name.trim(),
        booking_url: o.booking_url.trim(),
        checked_on: o.checked_on,
        price_estimate: money(o.amount, o.currency),
      })),
      source,
      published,
    })
  }

  const setOrganizer = (index: number, patch: Partial<OrganizerDraft>) =>
    setOrganizers(organizers.map((o, i) => (i === index ? { ...o, ...patch } : o)))

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
      <div className="inline">
        <h2>{x ? x.names.en : 'New experience'}</h2>
        {x && <PublishedPill published={x.published} />}
        <button type="submit" className="btn btn-primary" style={{ marginLeft: 'auto' }} disabled={save.isPending}>
          {save.isPending ? 'Saving…' : x ? 'Save experience' : 'Create experience'}
        </button>
      </div>
      {problems.length > 0 && (
        <div className="notice notice-danger" role="alert">
          <strong>Fix these before saving</strong>
          <ul>
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      <ErrorNotice error={save.error} />
      {save.isSuccess && <p className="notice notice-success">Saved.</p>}
      <div className="row">
        <div className="col grow-2">
          <Card title="Names">
            <LocalizedInputs value={names} onChange={setNames} />
          </Card>
          <Card title="Description">
            <LocalizedTextarea noun="Description" rows={4} value={descriptions} onChange={setDescriptions} />
          </Card>
          <Card title="Itinerary" aside={<span className="small muted">Steps travelers see, in order</span>}>
            <ListEditor label="Step" numbered items={itinerary} onChange={setItinerary} />
          </Card>
          <Card title="Duration, price and inclusions">
            <div className="grid-fields">
              <Field label="City">
                <select className="select" value={destination} onChange={(e) => setDestinationId(e.target.value)}>
                  {destinations.data?.items.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.names.en ?? d.slug}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Duration" hint="minutes">
                <input className="input" inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} />
              </Field>
              <Field label="Price estimate" hint="optional">
                <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
              <Field label="Currency">
                <input className="input" maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value)} />
              </Field>
            </div>
            <span className="list-title">Inclusions</span>
            <ListEditor label="Inclusion" items={inclusions} onChange={setInclusions} />
          </Card>
        </div>
        <div className="col grow-1">
          <Card title="Publication">
            <label className="check">
              <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
              Visible to travelers
            </label>
            <p className="small muted">Saving replaces the whole record; there is no version check.</p>
          </Card>
          <Card title="Meeting point" aside={<span className="small muted">optional</span>}>
            <Field label="Where to meet">
              <input className="input" maxLength={200} value={meetingPoint} onChange={(e) => setMeetingPoint(e.target.value)} />
            </Field>
            <CoordsFields value={meetingCoords} onChange={setMeetingCoords} placeholder="Not set" />
          </Card>
          <Card
            title="Organizers"
            aside={
              <button type="button" className="btn btn-sm" onClick={() => setOrganizers([...organizers, organizerDraft()])}>
                Add
              </button>
            }
          >
            {organizers.length === 0 && <p className="muted">No organizers yet.</p>}
            {organizers.map((o, i) => (
              <div key={i} className="sub-box">
                <div className="inline">
                  <span className="list-title">Organizer {i + 1}</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    style={{ marginLeft: 'auto' }}
                    onClick={() => setOrganizers(organizers.filter((_, j) => j !== i))}
                  >
                    Remove
                  </button>
                </div>
                <Field label="Name">
                  <input className="input" maxLength={200} value={o.name} onChange={(e) => setOrganizer(i, { name: e.target.value })} />
                </Field>
                <Field label="Booking URL">
                  <input className="input" type="url" placeholder="https://" value={o.booking_url} onChange={(e) => setOrganizer(i, { booking_url: e.target.value })} />
                </Field>
                <div className="grid-fields">
                  <Field label="Link checked on">
                    <input className="input" type="date" value={o.checked_on} onChange={(e) => setOrganizer(i, { checked_on: e.target.value })} />
                  </Field>
                  <Field label="Price" hint="optional">
                    <input className="input" inputMode="decimal" value={o.amount} onChange={(e) => setOrganizer(i, { amount: e.target.value })} />
                  </Field>
                  <Field label="Currency">
                    <input className="input" maxLength={3} value={o.currency} onChange={(e) => setOrganizer(i, { currency: e.target.value })} />
                  </Field>
                </div>
              </div>
            ))}
          </Card>
          <Card title="Verified source">
            <SourceFields verifiedOnly value={source} onChange={setSource} />
          </Card>
        </div>
      </div>
    </form>
  )
}
