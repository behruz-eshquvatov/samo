import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, apiUrl, binaryBody, unwrap, type Schemas } from '../api/client'
import { getToken } from '../auth/token'
import { Card, ErrorNotice, Field, Loading, Pill, formatBytes } from '../components/ui'

type Photo = Schemas['PlacePhotoView']
const MAX_BYTES = 16 * 1024 * 1024
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** Image URLs need the staff token for drafts, so the bytes are fetched and shown from a blob. */
function Thumb({ photo }: { photo: Photo }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let url: string | null = null
    let cancelled = false
    const token = getToken()
    fetch(apiUrl(photo.url), { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob || cancelled) return
        url = URL.createObjectURL(blob)
        setSrc(url)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [photo.url])
  return src ? (
    <img className="photo-thumb" src={src} alt={photo.caption ?? 'Place photo'} />
  ) : (
    <div className="photo-thumb" role="img" aria-label="Photo loading" />
  )
}

export function PlacePhotos({ placeId }: { placeId: string }) {
  const queryClient = useQueryClient()
  const key = ['photos', placeId]
  const photos = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(api.GET('/api/v1/admin/places/{place_id}/photos', { params: { path: { place_id: placeId } } })),
  })
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: key })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
  }
  const remove = useMutation({
    mutationFn: (photo: Photo) =>
      unwrap(
        api.DELETE('/api/v1/admin/places/{place_id}/photos/{photo_id}', {
          params: { path: { place_id: placeId, photo_id: photo.photo_id } },
        }),
      ),
    onSuccess: refresh,
  })
  const [editing, setEditing] = useState<string | null>(null)

  return (
    <Card
      title="Photos"
      aside={photos.data && <span className="small muted">{photos.data.length} · cover first</span>}
    >
      <ErrorNotice error={photos.error ?? remove.error} />
      {photos.isPending && <Loading />}
      {photos.data?.length === 0 && <p className="muted">No photos yet.</p>}
      {photos.data?.map((photo) => (
        <div key={photo.photo_id} className="photo">
          <Thumb photo={photo} />
          <div className="stack" style={{ gap: 6, minWidth: 0, flex: 1 }}>
            {editing === photo.photo_id ? (
              <PhotoMetaForm placeId={placeId} photo={photo} onDone={() => setEditing(null)} />
            ) : (
              <>
                <div className="inline">
                  <span className="list-title">{photo.caption || 'No caption'}</span>
                  {photo.is_cover && <Pill tone="info">Cover</Pill>}
                </div>
                <span className="small muted">
                  {photo.author} · {photo.license}
                  <br />
                  {photo.content_type} · {photo.width} × {photo.height} · {formatBytes(photo.size_bytes)}
                </span>
                <div className="inline">
                  <button type="button" className="btn btn-sm" onClick={() => setEditing(photo.photo_id)}>
                    Edit credit
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={remove.isPending}
                    onClick={() => {
                      if (window.confirm('Delete this photo? This cannot be undone.')) remove.mutate(photo)
                    }}
                  >
                    Delete
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ))}
      <UploadPhoto placeId={placeId} onUploaded={refresh} />
    </Card>
  )
}

function PhotoMetaForm({ placeId, photo, onDone }: { placeId: string; photo: Photo; onDone: () => void }) {
  const queryClient = useQueryClient()
  const [author, setAuthor] = useState(photo.author)
  const [license, setLicense] = useState(photo.license)
  const [caption, setCaption] = useState(photo.caption ?? '')
  const [makeCover, setMakeCover] = useState(false)
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PUT('/api/v1/admin/places/{place_id}/photos/{photo_id}', {
          params: { path: { place_id: placeId, photo_id: photo.photo_id } },
          body: { author: author.trim(), license: license.trim(), caption: caption.trim() || null, make_cover: makeCover },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['photos', placeId] })
      onDone()
    },
  })
  return (
    <div className="stack">
      <Field label="Author">
        <input className="input" maxLength={160} value={author} onChange={(e) => setAuthor(e.target.value)} />
      </Field>
      <Field label="License">
        <input className="input" maxLength={240} value={license} onChange={(e) => setLicense(e.target.value)} />
      </Field>
      <Field label="Caption" hint="optional">
        <input className="input" maxLength={500} value={caption} onChange={(e) => setCaption(e.target.value)} />
      </Field>
      {!photo.is_cover && (
        <label className="check">
          <input type="checkbox" checked={makeCover} onChange={(e) => setMakeCover(e.target.checked)} />
          Make this the cover
        </label>
      )}
      <ErrorNotice error={save.error} />
      <div className="inline">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={save.isPending || !author.trim() || !license.trim()}
          onClick={() => save.mutate()}
        >
          Save
        </button>
        <button type="button" className="btn btn-sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  )
}

function UploadPhoto({ placeId, onUploaded }: { placeId: string; onUploaded: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [author, setAuthor] = useState('')
  const [license, setLicense] = useState('')
  const [caption, setCaption] = useState('')
  const [makeCover, setMakeCover] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const upload = useMutation({
    mutationFn: (chosen: File) =>
      unwrap(
        api.POST('/api/v1/admin/places/{place_id}/photos', {
          params: {
            path: { place_id: placeId },
            query: {
              author: author.trim(),
              license: license.trim(),
              caption: caption.trim() || undefined,
              make_cover: makeCover,
            },
          },
          ...binaryBody(chosen),
        }),
      ),
    onSuccess: () => {
      setFile(null)
      setCaption('')
      setMakeCover(false)
      if (input.current) input.current.value = ''
      onUploaded()
    },
  })

  function choose(chosen: File | undefined) {
    setProblem(null)
    if (!chosen) return setFile(null)
    if (!IMAGE_TYPES.includes(chosen.type)) return setProblem('Choose a JPEG, PNG or WebP image.')
    if (chosen.size > MAX_BYTES) return setProblem('The image is larger than 16 MiB.')
    setFile(chosen)
  }

  return (
    <div className="dropzone">
      <span className="list-title">Add a photo</span>
      <Field label="Image file" hint="JPEG, PNG or WebP, up to 16 MiB">
        <input
          ref={input}
          className="input"
          type="file"
          accept={IMAGE_TYPES.join(',')}
          onChange={(e) => choose(e.target.files?.[0])}
          style={{ paddingTop: 10 }}
        />
      </Field>
      <Field label="Author" hint="required">
        <input className="input" maxLength={160} value={author} onChange={(e) => setAuthor(e.target.value)} />
      </Field>
      <Field label="License" hint="required, for example CC BY 4.0">
        <input className="input" maxLength={240} value={license} onChange={(e) => setLicense(e.target.value)} />
      </Field>
      <Field label="Caption" hint="optional">
        <input className="input" maxLength={500} value={caption} onChange={(e) => setCaption(e.target.value)} />
      </Field>
      <label className="check">
        <input type="checkbox" checked={makeCover} onChange={(e) => setMakeCover(e.target.checked)} />
        Make this the cover
      </label>
      {problem && <p className="notice notice-danger">{problem}</p>}
      <ErrorNotice error={upload.error} />
      <button
        type="button"
        className="btn btn-soft"
        disabled={!file || !author.trim() || !license.trim() || upload.isPending}
        onClick={() => file && upload.mutate(file)}
      >
        {upload.isPending ? 'Uploading…' : 'Upload photo'}
      </button>
      <span className="small muted">The first photo becomes the cover. Confirm you have the rights to publish it.</span>
    </div>
  )
}
