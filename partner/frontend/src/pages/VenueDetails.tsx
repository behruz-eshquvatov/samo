import { useState, type FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '../api/client'
import { Card, ErrorNotice, Field } from '../components/ui'

type VenueDetail = Schemas['PartnerVenueDetail']
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const LABELS: Record<string, string> = {
  proposed_name: 'Name',
  proposed_description: 'Description',
  proposed_hours: 'Opening hours',
  proposed_phone: 'Phone',
  notes: 'Note to the Samo team',
}

type ProposedHours = { opens_at?: string; closes_at?: string; open_weekdays?: number[]; note?: string }

function describeHours(value: unknown): string {
  if (!value || typeof value !== 'object') return String(value ?? '')
  const h = value as ProposedHours
  const days = h.open_weekdays?.length ? h.open_weekdays.map((d) => WEEKDAYS[d - 1]).join(', ') : 'Every day'
  return [`${days}, ${h.opens_at ?? '?'} to ${h.closes_at ?? '?'}`, h.note].filter(Boolean).join(' · ')
}

export function VenueDetails() {
  const venue = useOutletContext<VenueDetail>()
  const proposed = venue.proposed_changes ?? null
  const inReview = venue.verification_status === 'pending' && proposed && Object.keys(proposed).length > 0

  return (
    <div className="row">
      <div className="col grow-2">
        <Card title="What travelers see now">
          <dl className="kv">
            <dt>Name</dt>
            <dd>{venue.name}</dd>
            <dt>Description</dt>
            <dd style={{ fontWeight: 400 }}>{venue.description || 'No description yet.'}</dd>
            <dt>Address</dt>
            <dd>{venue.address || 'Not listed'}</dd>
          </dl>
          <p className="small muted">
            Shown in English. The Samo team keeps the Uzbek and Russian versions in step when they apply your changes.
          </p>
        </Card>
        {inReview && (
          <Card title="Changes waiting for review" aside={<span className="small muted">The Samo team checks every change</span>}>
            <dl className="kv sub-box">
              {Object.entries(proposed).map(([key, value]) => (
                <div key={key} style={{ display: 'contents' }}>
                  <dt>{LABELS[key] ?? key}</dt>
                  <dd style={{ fontWeight: 400, whiteSpace: 'pre-wrap' }}>
                    {key === 'proposed_hours' ? describeHours(value) : String(value)}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
        )}
      </div>
      <div className="col grow-2">
        <ProposeForm venue={venue} replacing={!!inReview} />
      </div>
    </div>
  )
}

function ProposeForm({ venue, replacing }: { venue: VenueDetail; replacing: boolean }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [phone, setPhone] = useState('')
  const [changeHours, setChangeHours] = useState(false)
  const [opens, setOpens] = useState('09:00')
  const [closes, setCloses] = useState('22:00')
  const [days, setDays] = useState<number[]>([])
  const [hoursNote, setHoursNote] = useState('')
  const [notes, setNotes] = useState('')
  const [problem, setProblem] = useState<string | null>(null)

  const send = useMutation({
    mutationFn: (body: Schemas['VenueProposeChanges']) =>
      unwrap(api.PATCH('/api/v1/partner/venues/{venue_id}', { params: { path: { venue_id: venue.id } }, body })),
    onSuccess: (updated) => {
      queryClient.setQueryData(['venue', venue.id], updated)
      void queryClient.invalidateQueries({ queryKey: ['venues'] })
      setName('')
      setDescription('')
      setPhone('')
      setChangeHours(false)
      setNotes('')
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    const body: Schemas['VenueProposeChanges'] = {}
    if (name.trim()) body.proposed_name = name.trim()
    if (description.trim()) body.proposed_description = description.trim()
    if (phone.trim()) body.proposed_phone = phone.trim()
    if (changeHours) {
      if (!opens || !closes) return setProblem('Set both opening and closing times.')
      body.proposed_hours = {
        opens_at: opens,
        closes_at: closes,
        open_weekdays: days.length ? days : null,
        note: hoursNote.trim() || null,
      }
    }
    if (notes.trim()) body.notes = notes.trim()
    if (!body.proposed_name && !body.proposed_description && !body.proposed_phone && !body.proposed_hours) {
      return setProblem('Change at least one of name, description, phone or hours.')
    }
    setProblem(null)
    send.mutate(body)
  }

  const toggleDay = (day: number) =>
    setDays(days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort())

  return (
    <form className="card" onSubmit={submit}>
      <div className="card-head">
        <h2>Suggest a change</h2>
      </div>
      <p className="small muted">
        Fill in only what should change. The Samo team reviews it before travelers see it.
        {replacing && ' Sending now replaces the changes already waiting for review.'}
      </p>
      <Field label="New name" hint="optional">
        <input className="input" maxLength={200} value={name} placeholder={venue.name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="New description" hint={`optional · ${description.length} of 2000`}>
        <textarea className="textarea" rows={4} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field label="Phone" hint="optional">
        <input className="input" type="tel" maxLength={50} value={phone} placeholder="+998" onChange={(e) => setPhone(e.target.value)} />
      </Field>
      <label className="check">
        <input type="checkbox" checked={changeHours} onChange={(e) => setChangeHours(e.target.checked)} />
        Change opening hours
      </label>
      {changeHours && (
        <div className="sub-box">
          <div className="grid-2">
            <Field label="Opens">
              <input className="input" type="time" value={opens} onChange={(e) => setOpens(e.target.value)} />
            </Field>
            <Field label="Closes">
              <input className="input" type="time" value={closes} onChange={(e) => setCloses(e.target.value)} />
            </Field>
          </div>
          <span className="small muted" style={{ fontWeight: 600 }}>
            Open days · none selected means every day
          </span>
          <div className="inline" role="group" aria-label="Open days">
            {WEEKDAYS.map((label, index) => (
              <button
                key={label}
                type="button"
                className="btn btn-sm chip"
                aria-pressed={days.includes(index + 1)}
                onClick={() => toggleDay(index + 1)}
              >
                {label}
              </button>
            ))}
          </div>
          <Field label="Note about hours" hint="optional, for example winter hours from 1 December">
            <input className="input" maxLength={200} value={hoursNote} onChange={(e) => setHoursNote(e.target.value)} />
          </Field>
        </div>
      )}
      <Field label="Note to the Samo team" hint="optional, up to 500 characters">
        <textarea className="textarea" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {problem && <p className="notice notice-danger">{problem}</p>}
      <ErrorNotice error={send.error} />
      {send.isSuccess && (
        <p className="notice notice-success">Sent for review. You can see it under “Changes waiting for review”.</p>
      )}
      <button type="submit" className="btn btn-primary" disabled={send.isPending} style={{ alignSelf: 'flex-start' }}>
        {send.isPending ? 'Sending…' : 'Send for review'}
      </button>
    </form>
  )
}
