import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query'
import { ApiError, api, unwrap, type Schemas } from '../api/client'
import { LANGS, titleOf, useAllContent, useCategories, useDestinations, destinationName } from '../api/queries'
import {
  LocalizedInputs,
  LocalizedTextarea,
  emptyLocalized,
  localizedProblems,
  type Localized,
} from '../components/LocalizedFields'
import { SourceFields, emptySource, sourceProblems, type Source } from '../components/SourceFields'
import { Card, ErrorNotice, Field, Loading, PageHeader, PublishedPill, shortId } from '../components/ui'
import { PlacePhotos } from './PlacePhotos'

type Category = Schemas['PlaceCreate']['category']
type Hours = Schemas['OpeningHours']
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function coordsProblems(lat: string, lon: string): string[] {
  const la = Number(lat)
  const lo = Number(lon)
  const problems: string[] = []
  if (lat.trim() === '' || Number.isNaN(la) || la < -90 || la > 90) problems.push('Latitude must be between -90 and 90.')
  if (lon.trim() === '' || Number.isNaN(lo) || lo < -180 || lo > 180)
    problems.push('Longitude must be between -180 and 180.')
  return problems
}

function Problems({ items }: { items: string[] }) {
  if (items.length === 0) return null
  return (
    <div className="notice notice-danger" role="alert">
      <strong>Fix these before saving</strong>
      <ul>
        {items.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  )
}

export function PlaceEditor() {
  const { placeId } = useParams()
  return placeId === 'new' || !placeId ? <NewPlace /> : <EditPlace key={placeId} placeId={placeId} />
}

/* ---------- Edit an existing place ---------- */

type Edited = { names: boolean; descriptions: boolean; location: boolean; identity: boolean; hours: boolean }
const NOTHING_EDITED: Edited = { names: false, descriptions: false, location: false, identity: false, hours: false }

function EditPlace({ placeId }: { placeId: string }) {
  const queryClient = useQueryClient()
  const all = useAllContent('places')
  const row = all.data?.find((item) => item.id === placeId)
  const destinations = useDestinations()
  const categories = useCategories()
  const [savedVersion, setSavedVersion] = useState<number | null>(null)

  // The public detail has descriptions, sources and hours, but only for published places.
  const details = useQueries({
    queries: LANGS.map(({ code }) => ({
      queryKey: ['place-detail', placeId, code],
      enabled: row?.published === true,
      retry: false,
      queryFn: () =>
        unwrap(
          api.GET('/api/v1/places/{place_id}', { params: { path: { place_id: placeId }, query: { language: code } } }),
        ),
    })),
  })

  if (all.isPending) return <Loading />
  if (all.error) return <ErrorNotice error={all.error} />
  if (!row) {
    return (
      <>
        <PageHeader title="Place not found" crumbs={<Link to="/places">Places</Link>} />
        <p className="muted">No place with ID {placeId} is in the admin list.</p>
      </>
    )
  }
  // Wait for the detail of a published place so the form starts from current text.
  const settled = details.every((d) => !d.isFetching && (d.data || d.error))
  if (row.published && !settled) return <Loading />
  const texts = details.map((d) => d.data)
  const complete = texts.every(Boolean) ? (texts as Schemas['PlaceDetail'][]) : null
  const detailError = details.find((d) => d.error)?.error

  return (
    <PlaceForm
      // A saved edit bumps the version, which remounts the form with the fresh record.
      key={`${row.id}-${row.version}-${complete ? 'full' : 'titles'}`}
      row={row}
      texts={complete}
      detailError={detailError instanceof ApiError && detailError.status === 404 ? null : detailError}
      cityName={complete ? destinationName(destinations.data?.items, complete[0].destination_id) : undefined}
      categoryName={
        complete
          ? (categories.data?.find((c) => c.code === complete[0].category)?.names.en ?? complete[0].category)
          : undefined
      }
      savedVersion={savedVersion}
      onSaved={(version) => {
        setSavedVersion(version)
        void queryClient.invalidateQueries({ queryKey: ['places'] })
        void queryClient.invalidateQueries({ queryKey: ['place-detail', placeId] })
      }}
    />
  )
}

function PlaceForm(props: {
  row: Schemas['AdminContentItem']
  texts: Schemas['PlaceDetail'][] | null
  detailError: unknown
  cityName?: string
  categoryName?: string
  savedVersion: number | null
  onSaved: (version: number) => void
}) {
  const { row, texts } = props
  const placeId = row.id
  const detail = texts?.[0]
  const [names, setNames] = useState<Localized>({ en: row.titles.en ?? '', uz: row.titles.uz ?? '', ru: row.titles.ru ?? '' })
  const [descriptions, setDescriptions] = useState<Localized>(
    texts
      ? (Object.fromEntries(LANGS.map(({ code }, i) => [code, texts[i].description])) as Localized)
      : emptyLocalized(),
  )
  const [lat, setLat] = useState(detail ? String(detail.coordinates.lat) : '')
  const [lon, setLon] = useState(detail ? String(detail.coordinates.lon) : '')
  const [locationSource, setLocationSource] = useState<Source>(detail?.location_source ?? emptySource())
  const [identitySource, setIdentitySource] = useState<Source>(detail?.identity_source ?? emptySource())
  const [hours, setHours] = useState<Hours | null>(detail?.opening_hours ?? null)
  const [published, setPublished] = useState(row.published)
  const [edited, setEdited] = useState<Edited>(NOTHING_EDITED)
  const [problems, setProblems] = useState<string[]>([])

  const save = useMutation({
    mutationFn: (body: Schemas['PlacePatch']) =>
      unwrap(api.PATCH('/api/v1/admin/places/{place_id}', { params: { path: { place_id: placeId } }, body })),
    onSuccess: (saved) => props.onSaved(saved.version),
  })

  const isDraft = !texts
  const detailError = props.detailError
  const mark = (key: keyof Edited) => setEdited((e) => ({ ...e, [key]: true }))
  const anyEdited = Object.values(edited).some(Boolean) || published !== row.published

  function submit(event: FormEvent) {
    event.preventDefault()
    const found: string[] = []
    const body: Schemas['PlacePatch'] = { expected_version: row.version }
    if (published !== row.published) body.published = published
    if (edited.names) {
      found.push(...localizedProblems('Names', names, 160))
      body.names = names
    }
    if (edited.descriptions) {
      found.push(...localizedProblems('Description', descriptions, 8000))
      body.descriptions = descriptions
    }
    if (edited.location) {
      found.push(...coordsProblems(lat, lon), ...sourceProblems('Location source', locationSource))
      body.coordinates = { lat: Number(lat), lon: Number(lon) }
      body.location_source = locationSource
    }
    if (edited.identity) {
      found.push(...sourceProblems('Identity source', identitySource))
      body.identity_source = identitySource
    }
    if (edited.hours && hours) {
      if (!hours.opens_at || !hours.closes_at) found.push('Opening hours: set both times.')
      found.push(...sourceProblems('Hours source', hours.source))
      body.opening_hours = hours
    }
    setProblems(found)
    if (found.length === 0) save.mutate(body)
  }

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
      <PageHeader
        crumbs={
          <>
            <Link to="/places">Places</Link> <span className="muted">/ {shortId(row.id)}</span>
          </>
        }
        title={titleOf(row)}
        aside={
          <div className="inline">
            <PublishedPill published={row.published} />
            <span className="mono muted">PATCH /admin/places/{'{place_id}'} · expected_version {row.version}</span>
          </div>
        }
        actions={
          <>
            <Link className="btn" to="/places">
              Back
            </Link>
            <button type="submit" className="btn btn-primary" disabled={!anyEdited || save.isPending}>
              {save.isPending ? 'Saving…' : 'Save changes'}
            </button>
          </>
        }
      />
      {isDraft && (
        <div className="notice notice-warn">
          <strong>{row.published ? 'Details could not be loaded.' : 'Draft place.'}</strong> The API returns names and
          status for drafts only, so descriptions, location, sources and hours start empty. Fill a section only if you
          want to replace it; empty sections are left as they are.
        </div>
      )}
      <ErrorNotice error={detailError} />
      <Problems items={problems} />
      <ErrorNotice error={save.error} />
      {props.savedVersion === row.version && !anyEdited && (
        <p className="notice notice-success">Saved as version {row.version}.</p>
      )}

      <div className="row">
        <div className="col grow-2">
          <Card title="Names">
            <LocalizedInputs
              value={names}
              onChange={(v) => {
                setNames(v)
                mark('names')
              }}
            />
          </Card>
          <Card title="Description" aside={isDraft && <span className="small muted">All three languages required</span>}>
            <LocalizedTextarea
              noun="Description"
              value={descriptions}
              onChange={(v) => {
                setDescriptions(v)
                mark('descriptions')
              }}
            />
          </Card>
          <Card title="Opening hours">
            {hours ? (
              <HoursFields
                value={hours}
                onChange={(v) => {
                  setHours(v)
                  mark('hours')
                }}
              />
            ) : (
              <>
                <p className="muted">No published hours on record.</p>
                <button
                  type="button"
                  className="btn btn-soft"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() => {
                    setHours({
                      opens_at: '09:00',
                      closes_at: '18:00',
                      timezone: 'Asia/Tashkent',
                      source: emptySource(),
                      open_weekdays: null,
                    })
                    mark('hours')
                  }}
                >
                  Add opening hours
                </button>
              </>
            )}
          </Card>
        </div>

        <div className="col grow-2">
          <Card title="Location">
            <div className="grid-2">
              <Field label="Latitude">
                <input
                  className="input"
                  inputMode="decimal"
                  value={lat}
                  onChange={(e) => {
                    setLat(e.target.value)
                    mark('location')
                  }}
                />
              </Field>
              <Field label="Longitude">
                <input
                  className="input"
                  inputMode="decimal"
                  value={lon}
                  onChange={(e) => {
                    setLon(e.target.value)
                    mark('location')
                  }}
                />
              </Field>
            </div>
            <span className="small muted" style={{ fontWeight: 600 }}>
              Location source
            </span>
            <SourceFields
              value={locationSource}
              onChange={(v) => {
                setLocationSource(v)
                mark('location')
              }}
            />
          </Card>
          <Card title="Identity source">
            <SourceFields
              value={identitySource}
              onChange={(v) => {
                setIdentitySource(v)
                mark('identity')
              }}
            />
          </Card>
          {detail && (
            <Card title="Set when the place was created">
              <dl className="kv">
                <dt>City</dt>
                <dd>{props.cityName}</dd>
                <dt>Category</dt>
                <dd>{props.categoryName}</dd>
                <dt>Dishes</dt>
                <dd>{Object.keys(detail.dishes).join(', ') || 'None listed'}</dd>
                <dt>Wheelchair access</dt>
                <dd>
                  {detail.wheelchair_accessible === null ? 'Unknown' : detail.wheelchair_accessible ? 'Yes' : 'No'}
                </dd>
              </dl>
              <span className="small muted">The edit operation does not accept these fields.</span>
            </Card>
          )}
        </div>

        <div className="col grow-1">
          <Card title="Publication">
            <label className="check">
              <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
              Visible to travelers
            </label>
            <p className="small muted">
              You are editing version {row.version}. If someone saves first, the API answers 409 and you reload before
              editing again.
            </p>
          </Card>
          <PlacePhotos placeId={placeId} />
        </div>
      </div>
    </form>
  )
}

function HoursFields({ value, onChange }: { value: Hours; onChange: (value: Hours) => void }) {
  const days = value.open_weekdays ?? []
  const toggleDay = (day: number) => {
    const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort()
    onChange({ ...value, open_weekdays: next.length ? next : null })
  }
  return (
    <div className="stack">
      <div className="grid-fields">
        <Field label="Opens">
          <input
            className="input"
            type="time"
            value={value.opens_at.slice(0, 5)}
            onChange={(e) => onChange({ ...value, opens_at: e.target.value })}
          />
        </Field>
        <Field label="Closes">
          <input
            className="input"
            type="time"
            value={value.closes_at.slice(0, 5)}
            onChange={(e) => onChange({ ...value, closes_at: e.target.value })}
          />
        </Field>
        <Field label="Valid through" hint="optional">
          <input
            className="input"
            type="date"
            value={value.valid_through ?? ''}
            onChange={(e) => onChange({ ...value, valid_through: e.target.value || null })}
          />
        </Field>
      </div>
      <span className="small muted" style={{ fontWeight: 600 }}>
        Open weekdays · none selected means every day
      </span>
      <div className="inline" role="group" aria-label="Open weekdays">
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
      <Field label="Entry note" hint="optional, up to 240 characters">
        <input
          className="input"
          maxLength={240}
          value={value.entry_note ?? ''}
          onChange={(e) => onChange({ ...value, entry_note: e.target.value || null })}
        />
      </Field>
      {(value.closed_dates?.length ?? 0) > 0 && (
        <p className="small muted">Closed on {value.closed_dates?.join(', ')} (kept as recorded).</p>
      )}
      <span className="small muted" style={{ fontWeight: 600 }}>
        Hours source · timezone Asia/Tashkent
      </span>
      <SourceFields value={value.source} onChange={(source) => onChange({ ...value, source })} />
    </div>
  )
}

/* ---------- Create a place ---------- */

function NewPlace() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const destinations = useDestinations()
  const categories = useCategories()
  const [destinationId, setDestinationId] = useState('')
  const [category, setCategory] = useState<Category>('landmark')
  const [names, setNames] = useState<Localized>(emptyLocalized())
  const [descriptions, setDescriptions] = useState<Localized>(emptyLocalized())
  const [lat, setLat] = useState('')
  const [lon, setLon] = useState('')
  const [identitySource, setIdentitySource] = useState<Source>(emptySource())
  const [locationSource, setLocationSource] = useState<Source>(emptySource())
  const [sameSource, setSameSource] = useState(true)
  const [wheelchair, setWheelchair] = useState<'unknown' | 'yes' | 'no'>('unknown')
  const [problems, setProblems] = useState<string[]>([])

  const create = useMutation({
    mutationFn: (body: Schemas['PlaceCreate']) => unwrap(api.POST('/api/v1/admin/places', { body })),
    onSuccess: (place) => {
      void queryClient.invalidateQueries({ queryKey: ['places'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      navigate(`/places/${place.place_id}`)
    },
  })

  const destination = destinationId || destinations.data?.items[0]?.id || ''

  function submit(event: FormEvent) {
    event.preventDefault()
    const location = sameSource ? identitySource : locationSource
    const found = [
      ...(destination ? [] : ['Choose a city.']),
      ...localizedProblems('Names', names, 160),
      ...localizedProblems('Description', descriptions, 8000),
      ...coordsProblems(lat, lon),
      ...sourceProblems('Identity source', identitySource),
      ...(sameSource ? [] : sourceProblems('Location source', locationSource)),
    ]
    setProblems(found)
    if (found.length) return
    create.mutate({
      destination_id: destination,
      category,
      names,
      descriptions,
      coordinates: { lat: Number(lat), lon: Number(lon) },
      identity_source: identitySource,
      location_source: location,
      wheelchair_accessible: wheelchair === 'unknown' ? null : wheelchair === 'yes',
      accessibility_source: wheelchair === 'unknown' ? null : location,
    })
  }

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
      <PageHeader
        crumbs={<Link to="/places">Places</Link>}
        title="New place"
        aside={<span className="mono muted">POST /admin/places</span>}
        actions={
          <>
            <Link className="btn" to="/places">
              Cancel
            </Link>
            <button type="submit" className="btn btn-primary" disabled={create.isPending}>
              {create.isPending ? 'Creating…' : 'Create place'}
            </button>
          </>
        }
      />
      <ErrorNotice error={destinations.error ?? categories.error} />
      <Problems items={problems} />
      <ErrorNotice error={create.error} />
      <div className="row">
        <div className="col grow-2">
          <Card title="Basics">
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
              <Field label="Category">
                <select
                  className="select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as Category)}
                >
                  {categories.data?.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.names.en ?? c.code}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Wheelchair access">
                <select
                  className="select"
                  value={wheelchair}
                  onChange={(e) => setWheelchair(e.target.value as typeof wheelchair)}
                >
                  <option value="unknown">Unknown</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </Field>
            </div>
          </Card>
          <Card title="Names">
            <LocalizedInputs value={names} onChange={setNames} />
          </Card>
          <Card title="Description" aside={<span className="small muted">All three languages required</span>}>
            <LocalizedTextarea noun="Description" value={descriptions} onChange={setDescriptions} />
          </Card>
        </div>
        <div className="col grow-2">
          <Card title="Location">
            <div className="grid-2">
              <Field label="Latitude">
                <input className="input" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} />
              </Field>
              <Field label="Longitude">
                <input className="input" inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} />
              </Field>
            </div>
          </Card>
          <Card title="Identity source">
            <SourceFields value={identitySource} onChange={setIdentitySource} />
            <label className="check">
              <input type="checkbox" checked={sameSource} onChange={(e) => setSameSource(e.target.checked)} />
              The same source confirms the location
            </label>
          </Card>
          {!sameSource && (
            <Card title="Location source">
              <SourceFields value={locationSource} onChange={setLocationSource} />
            </Card>
          )}
          <p className="small muted">
            Opening hours and photos can be added after the place is created. New places start as drafts.
          </p>
        </div>
      </div>
    </form>
  )
}
