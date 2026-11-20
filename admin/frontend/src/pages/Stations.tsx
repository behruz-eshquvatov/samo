import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '../api/client'
import { useStations } from '../api/editorial'
import { destinationName, useDestinations } from '../api/queries'
import { CoordsFields, coordsFrom, coordsProblems, emptyCoords, isBlank, toPoint, type CoordsDraft } from '../components/CoordsFields'
import { LocalizedInputs, emptyLocalized, localizedProblems, type Localized } from '../components/LocalizedFields'
import { SourceFields, emptyVerifiedSource, sourceProblems, type VerifiedSource } from '../components/SourceFields'
import { Card, ErrorNotice, Field, Loading, PageHeader, PublishedPill } from '../components/ui'

type Station = Schemas['StationEditorView']
type Kind = Schemas['StationInput']['kind']
const KINDS: { value: Kind; label: string }[] = [
  { value: 'train', label: 'Train' },
  { value: 'bus', label: 'Bus' },
  { value: 'airport', label: 'Airport' },
]

export function Stations() {
  const stations = useStations()
  const destinations = useDestinations()
  // null: nothing open; 'new': empty form; otherwise a station ID.
  const [open, setOpen] = useState<string | null>(null)
  const list = stations.data ?? []
  const selected = list.find((s) => s.station_id === open)
  const published = list.filter((s) => s.published).length

  return (
    <>
      <PageHeader
        title="Stations"
        endpoint="GET · POST /admin/transport/stations · PUT /admin/transport/stations/{station_id}"
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setOpen('new')}>
            New station
          </button>
        }
      />
      <ErrorNotice error={stations.error} />
      <div className="row">
        <section className="card card-flush grow-1">
          <div className="card-head">
            <h2>{list.length} stations</h2>
            <span className="card-aside small muted">
              {published} published · {list.length - published} drafts
            </span>
          </div>
          {stations.isPending && <Loading />}
          {stations.data && list.length === 0 && <p className="empty">No stations yet.</p>}
          {list.map((s) => (
            <button
              key={s.station_id}
              type="button"
              className={`list-row${s.station_id === open ? ' selected' : ''}`}
              style={{ background: s.station_id === open ? undefined : 'transparent', border: 0, borderTop: '1px solid var(--line)', font: 'inherit', textAlign: 'left', cursor: 'pointer', width: '100%' }}
              onClick={() => setOpen(s.station_id)}
            >
              <span className="pill pill-neutral" style={{ flex: '0 0 64px', textAlign: 'center' }}>
                {KINDS.find((k) => k.value === s.kind)?.label ?? s.kind}
              </span>
              <span className="grow">
                <span className="list-title" style={{ display: 'block' }}>
                  {s.names.en}
                </span>
                <span className="small muted">
                  {destinationName(destinations.data?.items, s.destination_id)} · {s.names.uz}
                </span>
              </span>
              <PublishedPill published={s.published} />
            </button>
          ))}
          <p className="list-foot small muted">
            Travelers see only published stations. There is no delete, so unpublish a station to hide it.
          </p>
        </section>
        <div className="col grow-2">
          {open === 'new' ? (
            <StationForm key="new" onSaved={(s) => setOpen(s.station_id)} />
          ) : selected ? (
            <StationForm key={selected.station_id} station={selected} onSaved={() => undefined} />
          ) : (
            <Card>
              <p className="muted">Choose a station to edit, or add a new one.</p>
            </Card>
          )}
        </div>
      </div>
    </>
  )
}

function StationForm({ station, onSaved }: { station?: Station; onSaved: (s: Schemas['StationView']) => void }) {
  const queryClient = useQueryClient()
  const destinations = useDestinations()
  const [names, setNames] = useState<Localized>(station?.names ?? emptyLocalized())
  const [kind, setKind] = useState<Kind>(station?.kind ?? 'train')
  const [destinationId, setDestinationId] = useState(station?.destination_id ?? '')
  const [address, setAddress] = useState(station?.address ?? '')
  const [coords, setCoords] = useState<CoordsDraft>(coordsFrom(station?.coordinates))
  const [entrance, setEntrance] = useState<CoordsDraft>(station?.entrance ? coordsFrom(station.entrance) : emptyCoords())
  const [source, setSource] = useState<VerifiedSource>(station?.source ?? emptyVerifiedSource())
  const [published, setPublished] = useState(station?.published ?? false)
  const [problems, setProblems] = useState<string[]>([])
  const destination = destinationId || destinations.data?.items[0]?.id || ''

  const save = useMutation({
    mutationFn: (body: Schemas['StationInput']) =>
      station
        ? unwrap(
            api.PUT('/api/v1/admin/transport/stations/{station_id}', {
              params: { path: { station_id: station.station_id } },
              body,
            }),
          )
        : unwrap(api.POST('/api/v1/admin/transport/stations', { body })),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ['stations'] })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
      onSaved(saved)
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    const found = [
      ...(destination ? [] : ['Choose a city.']),
      ...localizedProblems('Names', names, 160),
      ...coordsProblems('Map pin', coords),
      ...(isBlank(entrance) ? [] : coordsProblems('Entrance', entrance)),
      ...sourceProblems('Source', source),
    ]
    setProblems(found)
    if (found.length) return
    save.mutate({
      destination_id: destination,
      names,
      kind,
      coordinates: toPoint(coords),
      entrance: isBlank(entrance) ? null : toPoint(entrance),
      address: address.trim() || null,
      source,
      published,
    })
  }

  return (
    <form className="card" onSubmit={submit}>
      <div className="card-head">
        <h2>{station ? station.names.en : 'New station'}</h2>
        {station && <PublishedPill published={station.published} />}
        <span className="card-aside">
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : station ? 'Save station' : 'Create station'}
          </button>
        </span>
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
      <LocalizedInputs value={names} onChange={setNames} />
      <div className="grid-fields">
        <Field label="Kind">
          <select className="select" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            {KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="City">
          <select className="select" value={destination} onChange={(e) => setDestinationId(e.target.value)}>
            {destinations.data?.items.map((d) => (
              <option key={d.id} value={d.id}>
                {d.names.en ?? d.slug}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Address" hint="optional">
          <input className="input" maxLength={200} value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
      </div>
      <div className="row">
        <div className="sub-box grow-1">
          <span className="list-title">Map pin</span>
          <CoordsFields value={coords} onChange={setCoords} />
        </div>
        <div className="sub-box grow-1">
          <span className="list-title">Passenger entrance · optional</span>
          <CoordsFields value={entrance} onChange={setEntrance} placeholder="Not set" />
        </div>
      </div>
      <span className="list-title">Verified source</span>
      <SourceFields verifiedOnly value={source} onChange={setSource} />
      <label className="check">
        <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
        Publish this station to travelers
      </label>
      <p className="notice notice-warn small">
        Saving replaces the whole station record. There is no version check, so the last save wins if two editors work
        on the same station.
      </p>
    </form>
  )
}
