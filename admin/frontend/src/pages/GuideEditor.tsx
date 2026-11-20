import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query'
import { ApiError, api, binaryBody, unwrap, type Schemas } from '../api/client'
import { LANGS, titleOf, useAllContent, type Lang } from '../api/queries'
import {
  LocalizedInputs,
  LocalizedTextarea,
  emptyLocalized,
  localizedProblems,
  type Localized,
} from '../components/LocalizedFields'
import { SourceFields, emptyVerifiedSource, sourceProblems, type VerifiedSource } from '../components/SourceFields'
import { Card, ErrorNotice, Field, Loading, PageHeader, PublishedPill, formatBytes, shortId } from '../components/ui'

const MAX_AUDIO_BYTES = 16 * 1024 * 1024

export function GuideEditor() {
  const { guideId } = useParams()
  return guideId === 'new' || !guideId ? <NewGuide /> : <EditGuide key={guideId} guideId={guideId} />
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

function SourcesEditor({ value, onChange }: { value: VerifiedSource[]; onChange: (value: VerifiedSource[]) => void }) {
  return (
    <div className="stack">
      {value.map((source, index) => (
        <div key={index} className="sub-box">
          <div className="inline">
            <span className="list-title">Source {index + 1}</span>
            {value.length > 1 && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                style={{ marginLeft: 'auto' }}
                onClick={() => onChange(value.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            )}
          </div>
          <SourceFields
            verifiedOnly
            value={source}
            onChange={(next) => onChange(value.map((s, i) => (i === index ? next : s)))}
          />
        </div>
      ))}
      <button
        type="button"
        className="btn btn-sm"
        style={{ alignSelf: 'flex-start' }}
        onClick={() => onChange([...value, emptyVerifiedSource()])}
      >
        Add source
      </button>
    </div>
  )
}

function RadiusField({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <Field label={`${value} m around the place`} hint="10 to 500 m">
      <input
        type="range"
        min={10}
        max={500}
        step={5}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ minHeight: 44, accentColor: 'var(--primary)' }}
      />
    </Field>
  )
}

/* ---------- Edit ---------- */

type Edited = { titles: boolean; stories: boolean; sources: boolean; radius: boolean }
const NOTHING_EDITED: Edited = { titles: false, stories: false, sources: false, radius: false }

function EditGuide({ guideId }: { guideId: string }) {
  const queryClient = useQueryClient()
  const all = useAllContent('guides')
  const places = useAllContent('places')
  const row = all.data?.find((item) => item.id === guideId)
  const [savedVersion, setSavedVersion] = useState<number | null>(null)

  const details = useQueries({
    queries: LANGS.map(({ code }) => ({
      queryKey: ['guide-detail', guideId, code],
      enabled: row?.published === true,
      retry: false,
      queryFn: () =>
        unwrap(
          api.GET('/api/v1/guides/{guide_id}', { params: { path: { guide_id: guideId }, query: { language: code } } }),
        ),
    })),
  })

  if (all.isPending) return <Loading />
  if (all.error) return <ErrorNotice error={all.error} />
  if (!row) {
    return (
      <>
        <PageHeader title="Guide not found" crumbs={<Link to="/guides">Guides</Link>} />
        <p className="muted">No guide with ID {guideId} is in the admin list.</p>
      </>
    )
  }
  const settled = details.every((d) => !d.isFetching && (d.data || d.error))
  if (row.published && !settled) return <Loading />
  const texts = details.map((d) => d.data)
  const complete = texts.every(Boolean) ? (texts as Schemas['GuideDetail'][]) : null
  // A published guide on a draft place is hidden from the public detail, which answers 404.
  const detailError = details.find((d) => d.error && !(d.error instanceof ApiError && d.error.status === 404))?.error
  const place = places.data?.find((p) => p.id === complete?.[0].place_id)

  return (
    <GuideForm
      key={`${row.id}-${row.version}-${complete ? 'full' : 'titles'}`}
      row={row}
      texts={complete}
      detailError={detailError}
      placeTitle={place ? titleOf(place) : undefined}
      savedVersion={savedVersion}
      onSaved={(version) => {
        setSavedVersion(version)
        void queryClient.invalidateQueries({ queryKey: ['guides'] })
        void queryClient.invalidateQueries({ queryKey: ['guide-detail', guideId] })
      }}
    />
  )
}

function GuideForm(props: {
  row: Schemas['AdminContentItem']
  texts: Schemas['GuideDetail'][] | null
  detailError: unknown
  placeTitle?: string
  savedVersion: number | null
  onSaved: (version: number) => void
}) {
  const { row, texts } = props
  const guideId = row.id
  const detail = texts?.[0]
  const [titles, setTitles] = useState<Localized>({ en: row.titles.en ?? '', uz: row.titles.uz ?? '', ru: row.titles.ru ?? '' })
  const [stories, setStories] = useState<Localized>(
    texts ? (Object.fromEntries(LANGS.map(({ code }, i) => [code, texts[i].story])) as Localized) : emptyLocalized(),
  )
  const [sources, setSources] = useState<VerifiedSource[]>(
    detail?.sources.length ? detail.sources : [emptyVerifiedSource()],
  )
  const [radius, setRadius] = useState(detail?.radius_m ?? 75)
  const [published, setPublished] = useState(row.published)
  const [edited, setEdited] = useState<Edited>(NOTHING_EDITED)
  const [problems, setProblems] = useState<string[]>([])

  const save = useMutation({
    mutationFn: (body: Schemas['GuidePatch']) =>
      unwrap(api.PATCH('/api/v1/admin/guides/{guide_id}', { params: { path: { guide_id: guideId } }, body })),
    onSuccess: (saved) => props.onSaved(saved.version),
  })

  const textLoaded = !!texts
  const mark = (key: keyof Edited) => setEdited((e) => ({ ...e, [key]: true }))
  const anyEdited = Object.values(edited).some(Boolean) || published !== row.published

  function submit(event: FormEvent) {
    event.preventDefault()
    const found: string[] = []
    const body: Schemas['GuidePatch'] = { expected_version: row.version }
    if (published !== row.published) body.published = published
    if (edited.titles) {
      found.push(...localizedProblems('Titles', titles, 160))
      body.titles = titles
    }
    if (edited.stories) {
      found.push(...localizedProblems('Story', stories, 8000))
      body.stories = stories
    }
    if (edited.sources) {
      if (sources.length === 0) found.push('Add at least one source.')
      sources.forEach((s, i) => found.push(...sourceProblems(`Source ${i + 1}`, s)))
      body.sources = sources
    }
    if (edited.radius) body.radius_m = radius
    setProblems(found)
    if (found.length === 0) save.mutate(body)
  }

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
      <PageHeader
        crumbs={
          <>
            <Link to="/guides">Guides</Link> <span className="muted">/ {shortId(row.id)}</span>
          </>
        }
        title={titleOf(row)}
        aside={
          <div className="inline">
            <PublishedPill published={row.published} />
            <span className="mono muted">PATCH /admin/guides/{'{guide_id}'} · expected_version {row.version}</span>
          </div>
        }
        actions={
          <>
            <Link className="btn" to="/guides">
              Back
            </Link>
            <button type="submit" className="btn btn-primary" disabled={!anyEdited || save.isPending}>
              {save.isPending ? 'Saving…' : `Save version ${row.version + 1}`}
            </button>
          </>
        }
      />
      {!textLoaded && (
        <div className="notice notice-warn">
          <strong>{row.published ? 'This guide is not visible to travelers.' : 'Draft guide.'}</strong> The API returns
          story, sources and radius only for guides travelers can see, so those fields start empty. Fill a section only
          if you want to replace it; empty sections are left as they are.
        </div>
      )}
      <ErrorNotice error={props.detailError} />
      <Problems items={problems} />
      <ErrorNotice error={save.error} />
      {props.savedVersion === row.version && !anyEdited && (
        <p className="notice notice-success">Saved as version {row.version}.</p>
      )}

      <div className="row">
        <div className="col grow-3">
          <Card
            title="Titles"
            aside={
              detail && (
                <span className="small muted">
                  Place: <Link to={`/places/${detail.place_id}`}>{props.placeTitle ?? shortId(detail.place_id)}</Link> ·
                  fixed after creation
                </span>
              )
            }
          >
            <LocalizedInputs
              value={titles}
              onChange={(v) => {
                setTitles(v)
                mark('titles')
              }}
            />
          </Card>
          <Card title="Story">
            <LocalizedTextarea
              noun="Story"
              rows={9}
              value={stories}
              onChange={(v) => {
                setStories(v)
                mark('stories')
              }}
            />
          </Card>
          <Card title="Sources" aside={<span className="small muted">Verified sources only</span>}>
            <SourcesEditor
              value={sources}
              onChange={(v) => {
                setSources(v)
                mark('sources')
              }}
            />
          </Card>
        </div>
        <div className="col grow-1">
          <Card title="Publication" aside={<PublishedPill published={row.published} />}>
            <label className="check">
              <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
              Visible to travelers
            </label>
            <p className="small muted">
              Editing version {row.version}. A 409 means someone saved first and you need to reload. Travelers also need
              the place itself to be published.
            </p>
          </Card>
          <Card title="Trigger radius">
            <RadiusField
              value={radius}
              onChange={(v) => {
                setRadius(v)
                mark('radius')
              }}
            />
          </Card>
          <GuideAudio guideId={guideId} />
        </div>
      </div>
    </form>
  )
}

/* ---------- Narration ---------- */

type AudioFormat = 'mp3' | 'ogg' | 'wav'

function formatOf(file: File): AudioFormat | null {
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (ext === 'mp3' || file.type === 'audio/mpeg') return 'mp3'
  if (ext === 'ogg' || file.type === 'audio/ogg') return 'ogg'
  if (ext === 'wav' || file.type === 'audio/wav' || file.type === 'audio/x-wav') return 'wav'
  return null
}

function GuideAudio({ guideId }: { guideId: string }) {
  // The API has no staff route to list recordings, so only uploads made here are shown.
  const [uploaded, setUploaded] = useState<Partial<Record<Lang, Schemas['GuideAudio']>>>({})
  return (
    <Card title="Narration">
      {LANGS.map(({ code, label }) => (
        <AudioRow
          key={code}
          guideId={guideId}
          lang={code}
          label={label}
          current={uploaded[code]}
          onChange={(audio) => setUploaded((u) => ({ ...u, [code]: audio }))}
        />
      ))}
      <p className="small muted">
        MP3, OGG or WAV, up to 16 MiB. Uploading replaces the recording for that language. The API has no staff route
        to list existing recordings, so this panel shows only what you upload now.
      </p>
    </Card>
  )
}

function AudioRow(props: {
  guideId: string
  lang: Lang
  label: string
  current: Schemas['GuideAudio'] | undefined
  onChange: (audio: Schemas['GuideAudio'] | undefined) => void
}) {
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const upload = useMutation({
    mutationFn: ({ file, format }: { file: File; format: AudioFormat }) =>
      unwrap(
        api.PUT('/api/v1/admin/guides/{guide_id}/audio/{language}', {
          params: { path: { guide_id: props.guideId, language: props.lang }, query: { format } },
          ...binaryBody(file),
        }),
      ),
    onSuccess: (audio) => {
      props.onChange(audio)
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
    },
  })
  const remove = useMutation({
    mutationFn: (assetId: string) =>
      unwrap(api.DELETE('/api/v1/admin/media/{asset_id}', { params: { path: { asset_id: assetId } } })),
    onSuccess: () => props.onChange(undefined),
  })

  function choose(file: File | undefined) {
    setProblem(null)
    if (!file) return
    const format = formatOf(file)
    if (!format) return setProblem('Choose an MP3, OGG or WAV file.')
    if (file.size > MAX_AUDIO_BYTES) return setProblem('The file is larger than 16 MiB.')
    upload.mutate({ file, format })
    if (input.current) input.current.value = ''
  }

  return (
    <div className="photo" style={{ alignItems: 'center' }}>
      <div className="grow" style={{ flex: 1, minWidth: 0 }}>
        <div className="list-title">{props.label}</div>
        <div className="small muted">
          {upload.isPending
            ? 'Uploading…'
            : props.current
              ? `${props.current.content_type} · ${formatBytes(props.current.size_bytes)} · uploaded now`
              : 'Nothing uploaded in this session'}
        </div>
        {problem && <div className="small" style={{ color: 'var(--danger-fg)' }}>{problem}</div>}
        <ErrorNotice error={upload.error ?? remove.error} />
      </div>
      <input
        ref={input}
        type="file"
        accept=".mp3,.ogg,.wav,audio/mpeg,audio/ogg,audio/wav"
        className="sr-only"
        id={`audio-${props.lang}`}
        onChange={(e) => choose(e.target.files?.[0])}
      />
      <label htmlFor={`audio-${props.lang}`} className="btn btn-sm btn-soft">
        {props.current ? 'Replace' : 'Upload'}
      </label>
      {props.current && (
        <button
          type="button"
          className="btn btn-sm btn-danger"
          aria-label={`Remove ${props.label} narration`}
          disabled={remove.isPending}
          onClick={() => {
            if (props.current && window.confirm(`Remove the ${props.label} recording?`)) {
              remove.mutate(props.current.asset_id)
            }
          }}
        >
          Remove
        </button>
      )}
    </div>
  )
}

/* ---------- Create ---------- */

function NewGuide() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const places = useAllContent('places')
  const [placeId, setPlaceId] = useState('')
  const [titles, setTitles] = useState<Localized>(emptyLocalized())
  const [stories, setStories] = useState<Localized>(emptyLocalized())
  const [sources, setSources] = useState<VerifiedSource[]>([emptyVerifiedSource()])
  const [radius, setRadius] = useState(75)
  const [problems, setProblems] = useState<string[]>([])

  const create = useMutation({
    mutationFn: (body: Schemas['GuideCreate']) => unwrap(api.POST('/api/v1/admin/guides', { body })),
    onSuccess: (guide) => {
      void queryClient.invalidateQueries({ queryKey: ['guides'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      navigate(`/guides/${guide.guide_id}`)
    },
  })
  const chosen = placeId || places.data?.[0]?.id || ''

  function submit(event: FormEvent) {
    event.preventDefault()
    const found = [
      ...(chosen ? [] : ['Choose the place this guide belongs to.']),
      ...localizedProblems('Titles', titles, 160),
      ...localizedProblems('Story', stories, 8000),
      ...(sources.length ? [] : ['Add at least one source.']),
      ...sources.flatMap((s, i) => sourceProblems(`Source ${i + 1}`, s)),
    ]
    setProblems(found)
    if (found.length === 0) create.mutate({ place_id: chosen, titles, stories, sources, radius_m: radius })
  }

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
      <PageHeader
        crumbs={<Link to="/guides">Guides</Link>}
        title="New guide"
        aside={<span className="mono muted">POST /admin/guides</span>}
        actions={
          <>
            <Link className="btn" to="/guides">
              Cancel
            </Link>
            <button type="submit" className="btn btn-primary" disabled={create.isPending}>
              {create.isPending ? 'Creating…' : 'Create guide'}
            </button>
          </>
        }
      />
      <ErrorNotice error={places.error} />
      <Problems items={problems} />
      <ErrorNotice error={create.error} />
      <div className="row">
        <div className="col grow-3">
          <Card title="Place">
            <Field label="The monument or venue this story is about" hint="cannot be changed later">
              <select className="select" value={chosen} onChange={(e) => setPlaceId(e.target.value)}>
                {places.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {titleOf(p)}
                    {p.published ? '' : ' (draft)'}
                  </option>
                ))}
              </select>
            </Field>
          </Card>
          <Card title="Titles">
            <LocalizedInputs value={titles} onChange={setTitles} />
          </Card>
          <Card title="Story" aside={<span className="small muted">All three languages required</span>}>
            <LocalizedTextarea noun="Story" rows={9} value={stories} onChange={setStories} />
          </Card>
        </div>
        <div className="col grow-1">
          <Card title="Trigger radius">
            <RadiusField value={radius} onChange={setRadius} />
          </Card>
          <Card title="Sources" aside={<span className="small muted">Verified only</span>}>
            <SourcesEditor value={sources} onChange={setSources} />
          </Card>
          <p className="small muted">Narration can be uploaded after the guide is created.</p>
        </div>
      </div>
    </form>
  )
}
