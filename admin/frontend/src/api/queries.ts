import { useQuery } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from './client'

export type Lang = 'en' | 'uz' | 'ru'
export const LANGS: { code: Lang; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'uz', label: 'Uzbek' },
  { code: 'ru', label: 'Russian' },
]

export function useOverview() {
  return useQuery({
    queryKey: ['overview'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/overview')),
    refetchInterval: 60_000,
  })
}

export function useDestinations() {
  return useQuery({
    queryKey: ['destinations'],
    queryFn: () => unwrap(api.GET('/api/v1/destinations', { params: { query: { limit: 100 } } })),
    staleTime: 10 * 60_000,
  })
}

export function useCategories() {
  return useQuery({
    queryKey: ['place-categories'],
    queryFn: () => unwrap(api.GET('/api/v1/place-categories')),
    staleTime: 10 * 60_000,
  })
}

export function destinationName(list: Schemas['Destination'][] | undefined, id: string | undefined) {
  const match = list?.find((d) => d.id === id)
  return match?.names.en ?? match?.slug ?? '—'
}

type ContentKind = 'places' | 'guides'

async function fetchAllContent(kind: ContentKind): Promise<Schemas['AdminContentItem'][]> {
  const items: Schemas['AdminContentItem'][] = []
  let cursor: string | null = null
  // The list has no search, so editor screens read every page (100 per page).
  for (let page = 0; page < 50; page++) {
    const query = { limit: 100, cursor: cursor ?? undefined }
    const data: Schemas['AdminContentPage'] =
      kind === 'places'
        ? await unwrap(api.GET('/api/v1/admin/places', { params: { query } }))
        : await unwrap(api.GET('/api/v1/admin/guides', { params: { query } }))
    items.push(...data.items)
    cursor = data.next_cursor ?? null
    if (!cursor) break
  }
  return items
}

/** Every place or guide as the admin list returns it: id, version, published, titles. */
export function useAllContent(kind: ContentKind) {
  return useQuery({ queryKey: [kind, 'all'], queryFn: () => fetchAllContent(kind) })
}

export function titleOf(item: { titles: Record<string, string> } | undefined): string {
  if (!item) return '—'
  return item.titles.en || item.titles.uz || item.titles.ru || Object.values(item.titles)[0] || 'Untitled'
}
