import { useQuery } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from './client'

const PAGE = 100

/** Station and experience lists page by "last ID seen" whenever a page comes back full. */
async function readAll<T extends { [key: string]: unknown }>(
  idKey: keyof T,
  fetchPage: (cursor: string | undefined) => Promise<T[]>,
): Promise<T[]> {
  const items: T[] = []
  let cursor: string | undefined
  for (let page = 0; page < 50; page++) {
    const batch = await fetchPage(cursor)
    items.push(...batch)
    if (batch.length < PAGE) break
    cursor = String(batch[batch.length - 1][idKey])
  }
  return items
}

export function useStations() {
  return useQuery({
    queryKey: ['stations'],
    queryFn: () =>
      readAll<Schemas['StationEditorView']>('station_id', (cursor) =>
        unwrap(api.GET('/api/v1/admin/transport/stations', { params: { query: { limit: PAGE, cursor } } })),
      ),
  })
}

export function useExperiences() {
  return useQuery({
    queryKey: ['experiences'],
    queryFn: () =>
      readAll<Schemas['ExperienceEditorView']>('experience_id', (cursor) =>
        unwrap(api.GET('/api/v1/admin/experiences', { params: { query: { limit: PAGE, cursor } } })),
      ),
  })
}
