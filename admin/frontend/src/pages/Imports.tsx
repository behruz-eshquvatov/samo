import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, binaryBody, unwrap, type Schemas } from '../api/client'
import { destinationName, useDestinations } from '../api/queries'
import { Card, ErrorNotice, Field, Loading, PageHeader, StatusPill, formatBytes, formatDateTime, shortId } from '../components/ui'

const IMPORT_MAX = 1024 * 1024
const PACK_MAX = 16 * 1024 * 1024
const JOBS_KEY = 'samo-admin-import-jobs'

type SavedJob = { id: string; file: string; at: string }

// There is no API list of past import jobs, so this browser remembers the ones started here.
function loadJobs(): SavedJob[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(JOBS_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.slice(0, 20) : []
  } catch {
    return []
  }
}

function storeJobs(jobs: SavedJob[]) {
  try {
    localStorage.setItem(JOBS_KEY, JSON.stringify(jobs.slice(0, 20)))
  } catch {
    // Storage unavailable: the list lasts until reload.
  }
}

async function sha256Hex(data: BufferSource): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function Imports() {
  return (
    <>
      <PageHeader
        title="Imports & offline packs"
        endpoint="POST /admin/place-imports · GET /admin/place-imports/{job_id} · POST /admin/offline/packs"
      />
      <div className="row">
        <div className="col grow-3">
          <PlaceImports />
        </div>
        <div className="col grow-2">
          <OfflinePacks />
        </div>
      </div>
    </>
  )
}

/* ---------- Place imports ---------- */

function PlaceImports() {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [rowCount, setRowCount] = useState<number | null>(null)
  const [license, setLicense] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [jobs, setJobs] = useState<SavedJob[]>(loadJobs)
  const [activeJob, setActiveJob] = useState<string | null>(jobs[0]?.id ?? null)

  async function choose(chosen: File | undefined) {
    setProblem(null)
    setFile(null)
    setRowCount(null)
    if (!chosen) return
    if (chosen.size > IMPORT_MAX) return setProblem('The file is larger than 1 MiB.')
    try {
      const rows = JSON.parse(await chosen.text())
      if (!Array.isArray(rows)) return setProblem('The file must hold a JSON array of places.')
      if (rows.length < 1 || rows.length > 100) return setProblem('The file must hold 1 to 100 places.')
      setRowCount(rows.length)
      setFile(chosen)
    } catch {
      setProblem('The file is not valid UTF-8 JSON.')
    }
  }

  const queue = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Choose a file first.')
      const bytes = await file.arrayBuffer()
      const licenseText = license.trim()
      // The same file and license always produce the same key, so a retry returns the same job.
      const key = await sha256Hex(new Uint8Array([...new TextEncoder().encode(licenseText + '\0'), ...new Uint8Array(bytes)]))
      return unwrap(
        api.POST('/api/v1/admin/place-imports', {
          params: { query: { license: licenseText }, header: { 'Idempotency-Key': key.slice(0, 64) } },
          ...binaryBody(new Blob([bytes], { type: 'application/octet-stream' })),
        }),
      )
    },
    onSuccess: (job) => {
      const next = [
        { id: job.job_id, file: file?.name ?? 'import.json', at: new Date().toISOString() },
        ...jobs.filter((j) => j.id !== job.job_id),
      ]
      setJobs(next)
      storeJobs(next)
      setActiveJob(job.job_id)
      setFile(null)
      setRowCount(null)
      if (input.current) input.current.value = ''
    },
  })

  return (
    <>
      <Card title="Import places from a licensed file">
        <div className="dropzone">
          <Field label="JSON file" hint="1 to 100 places, same fields as a new place, up to 1 MiB">
            <input
              ref={input}
              className="input"
              type="file"
              accept=".json,application/json"
              style={{ paddingTop: 10 }}
              onChange={(e) => void choose(e.target.files?.[0])}
            />
          </Field>
          {file && rowCount !== null && (
            <span className="small muted">
              {file.name} · {rowCount} places · {formatBytes(file.size)}
            </span>
          )}
        </div>
        <Field label="License for this dataset" hint="required">
          <input className="input" maxLength={240} value={license} onChange={(e) => setLicense(e.target.value)} />
        </Field>
        {problem && <p className="notice notice-danger">{problem}</p>}
        <ErrorNotice error={queue.error} />
        <button
          type="button"
          className="btn btn-primary"
          style={{ alignSelf: 'flex-start' }}
          disabled={!file || !license.trim() || queue.isPending}
          onClick={() => queue.mutate()}
        >
          {queue.isPending ? 'Queuing…' : 'Queue import'}
        </button>
        <p className="small muted">
          Sending the same file with the same license again returns the same job. A changed file or license starts a new
          one. Imported places are drafts.
        </p>
      </Card>

      {activeJob && <JobReport jobId={activeJob} />}

      {jobs.length > 0 && (
        <Card title="Imports started in this browser" flush>
          {jobs.map((job) => (
            <button
              key={job.id}
              type="button"
              className={`list-row${job.id === activeJob ? ' selected' : ''}`}
              style={{ background: job.id === activeJob ? undefined : 'transparent', border: 0, borderTop: '1px solid var(--line)', font: 'inherit', textAlign: 'left', cursor: 'pointer', width: '100%' }}
              onClick={() => setActiveJob(job.id)}
            >
              <span className="grow">
                <span className="list-title" style={{ display: 'block' }}>
                  {job.file}
                </span>
                <span className="small muted">
                  {formatDateTime(job.at)} · job <span className="mono">{shortId(job.id)}</span>
                </span>
              </span>
            </button>
          ))}
          <p className="list-foot small muted">
            The API has no list of past jobs, and only the staff account that queued a job can read its report.
          </p>
        </Card>
      )}
    </>
  )
}

function JobReport({ jobId }: { jobId: string }) {
  const queryClient = useQueryClient()
  const job = useQuery({
    queryKey: ['import-job', jobId],
    queryFn: async () => {
      const data = await unwrap(
        api.GET('/api/v1/admin/place-imports/{job_id}', { params: { path: { job_id: jobId } } }),
      )
      if (data.status === 'completed') void queryClient.invalidateQueries({ queryKey: ['places'] })
      return data
    },
    refetchInterval: (query) => (query.state.data?.status === 'queued' ? 2000 : false),
  })
  const rows = job.data?.rows ?? []
  const count = (status: Schemas['ImportRow']['status']) => rows.filter((r) => r.status === status).length

  return (
    <Card
      flush
      title={
        <div className="inline">
          <h2>Job report</h2>
          {job.data && <StatusPill status={job.data.status} />}
          <span className="mono muted">job {shortId(jobId)}</span>
        </div>
      }
      aside={
        job.data?.status === 'completed' && (
          <span className="small">
            <strong>{count('imported')}</strong> imported · <strong>{count('duplicate')}</strong> duplicate ·{' '}
            <strong>{count('invalid')}</strong> invalid
          </span>
        )
      }
    >
      <div style={{ padding: '0 18px' }}>
        <ErrorNotice error={job.error} />
      </div>
      {job.isPending && <Loading />}
      {job.data?.status === 'queued' && <Loading label="Waiting for the worker to process the file…" />}
      {rows.map((row) => (
        <div key={row.row} className="list-row">
          <span className="small muted" style={{ flex: '0 0 56px' }}>
            Row {row.row}
          </span>
          <span style={{ flex: '0 0 84px' }}>
            <StatusPill status={row.status} />
          </span>
          <span className="grow small">
            {row.errors?.length
              ? row.errors.join(' · ')
              : row.status === 'duplicate'
                ? 'Matches an existing place by name in the same city, or same category within 10 m.'
                : 'Draft created.'}
          </span>
          {row.place_id && (
            <Link className="btn btn-sm" to={`/places/${row.place_id}`}>
              {row.status === 'duplicate' ? 'Open existing' : 'Open draft'}
            </Link>
          )}
        </div>
      ))}
      {job.data?.status === 'completed' && (
        <p className="list-foot small muted">
          License: {job.data.license}. Review the drafts under <Link to="/places">Places</Link>, then publish them.
        </p>
      )}
    </Card>
  )
}

/* ---------- Offline packs ---------- */

function OfflinePacks() {
  const queryClient = useQueryClient()
  const destinations = useDestinations()
  const packs = useQuery({
    queryKey: ['offline-packs'],
    queryFn: () => unwrap(api.GET('/api/v1/offline/packs', { params: { query: { limit: 100 } } })),
  })
  const withdraw = useMutation({
    mutationFn: (packId: string) =>
      unwrap(api.DELETE('/api/v1/admin/media/{asset_id}', { params: { path: { asset_id: packId } } })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['offline-packs'] })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
    },
  })

  return (
    <>
      <Card title="Offline packs" aside={<span className="mono muted">GET /offline/packs</span>} flush>
        <div style={{ padding: '0 18px' }}>
          <ErrorNotice error={packs.error ?? withdraw.error} />
        </div>
        {packs.isPending && <Loading />}
        {packs.data?.length === 0 && <p className="empty">No packs uploaded yet.</p>}
        {packs.data?.map((pack) => (
          <div key={pack.pack_id} className="list-row">
            <div className="grow">
              <div className="list-title">
                {destinationName(destinations.data?.items, pack.destination_id)} · version {pack.version}
              </div>
              <div className="small muted">
                {formatBytes(pack.size_bytes)} · uploaded {formatDateTime(pack.uploaded_at)}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={withdraw.isPending}
              onClick={() => {
                if (window.confirm(`Withdraw version ${pack.version}? Travelers can no longer download it.`)) {
                  withdraw.mutate(pack.pack_id)
                }
              }}
            >
              Withdraw
            </button>
          </div>
        ))}
      </Card>
      <UploadPack />
    </>
  )
}

function UploadPack() {
  const queryClient = useQueryClient()
  const destinations = useDestinations()
  const input = useRef<HTMLInputElement>(null)
  const [destinationId, setDestinationId] = useState('')
  const [version, setVersion] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const destination = destinationId || destinations.data?.items[0]?.id || ''

  const upload = useMutation({
    mutationFn: (chosen: File) =>
      unwrap(
        api.POST('/api/v1/admin/offline/packs', {
          params: { query: { destination_id: destination, version: version.trim() } },
          ...binaryBody(chosen),
        }),
      ),
    onSuccess: () => {
      setFile(null)
      setVersion('')
      if (input.current) input.current.value = ''
      void queryClient.invalidateQueries({ queryKey: ['offline-packs'] })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
    },
  })

  function choose(chosen: File | undefined) {
    setProblem(null)
    setFile(null)
    if (!chosen) return
    if (!chosen.name.toLowerCase().endsWith('.zip')) return setProblem('Choose a ZIP file.')
    if (chosen.size > PACK_MAX) return setProblem('The file is larger than 16 MiB.')
    setFile(chosen)
  }

  return (
    <Card title="Upload a pack">
      <div className="grid-2">
        <Field label="City">
          <select className="select" value={destination} onChange={(e) => setDestinationId(e.target.value)}>
            {destinations.data?.items.map((d) => (
              <option key={d.id} value={d.id}>
                {d.names.en ?? d.slug}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Version">
          <input className="input" placeholder="2026.11.1" value={version} onChange={(e) => setVersion(e.target.value)} />
        </Field>
      </div>
      <Field label="ZIP file" hint="up to 16 MiB">
        <input
          ref={input}
          className="input"
          type="file"
          accept=".zip,application/zip"
          style={{ paddingTop: 10 }}
          onChange={(e) => choose(e.target.files?.[0])}
        />
      </Field>
      {problem && <p className="notice notice-danger">{problem}</p>}
      <ErrorNotice error={upload.error} />
      {upload.isSuccess && (
        <p className="notice notice-success">
          Uploaded version {upload.data.version} · sha256 {upload.data.files[0]?.sha256.slice(0, 12)}…
        </p>
      )}
      <button
        type="button"
        className="btn btn-primary"
        disabled={!file || !version.trim() || !destination || upload.isPending}
        onClick={() => file && upload.mutate(file)}
      >
        {upload.isPending ? 'Uploading…' : 'Upload pack'}
      </button>
      <p className="small muted">
        A new version does not remove the old one. Withdraw an old version once travelers no longer need it.
      </p>
    </Card>
  )
}
