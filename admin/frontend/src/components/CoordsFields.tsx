import { Field } from './ui'

export type CoordsDraft = { lat: string; lon: string }

export const emptyCoords = (): CoordsDraft => ({ lat: '', lon: '' })

export function coordsFrom(point: { lat: number; lon: number } | null | undefined): CoordsDraft {
  return point ? { lat: String(point.lat), lon: String(point.lon) } : emptyCoords()
}

export function isBlank(c: CoordsDraft) {
  return c.lat.trim() === '' && c.lon.trim() === ''
}

export function coordsProblems(label: string, c: CoordsDraft): string[] {
  const lat = Number(c.lat)
  const lon = Number(c.lon)
  const problems: string[] = []
  if (c.lat.trim() === '' || Number.isNaN(lat) || lat < -90 || lat > 90)
    problems.push(`${label}: latitude must be between -90 and 90.`)
  if (c.lon.trim() === '' || Number.isNaN(lon) || lon < -180 || lon > 180)
    problems.push(`${label}: longitude must be between -180 and 180.`)
  return problems
}

export function toPoint(c: CoordsDraft) {
  return { lat: Number(c.lat), lon: Number(c.lon) }
}

export function CoordsFields(props: { value: CoordsDraft; onChange: (value: CoordsDraft) => void; placeholder?: string }) {
  return (
    <div className="grid-2">
      <Field label="Latitude">
        <input
          className="input"
          inputMode="decimal"
          placeholder={props.placeholder}
          value={props.value.lat}
          onChange={(e) => props.onChange({ ...props.value, lat: e.target.value })}
        />
      </Field>
      <Field label="Longitude">
        <input
          className="input"
          inputMode="decimal"
          placeholder={props.placeholder}
          value={props.value.lon}
          onChange={(e) => props.onChange({ ...props.value, lon: e.target.value })}
        />
      </Field>
    </div>
  )
}
