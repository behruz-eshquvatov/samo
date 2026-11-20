import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '../api/client'
import { Chips, ErrorNotice, Loading, PageHeader, PublishedPill, shortId } from '../components/ui'

type Filter = 'all' | 'published' | 'draft'
type Kind = 'places' | 'guides'

/** Shared list for places and guides: both use AdminContentPage. */
export function ContentList({ kind }: { kind: Kind }) {
  const [filter, setFilter] = useState<Filter>('all')
  const queryClient = useQueryClient()
  const published = filter === 'all' ? undefined : filter === 'published'
  const list = useInfiniteQuery({
    queryKey: [kind, 'list', filter],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const query = { limit: 50, published, cursor: pageParam }
      return kind === 'places'
        ? unwrap(api.GET('/api/v1/admin/places', { params: { query } }))
        : unwrap(api.GET('/api/v1/admin/guides', { params: { query } }))
    },
    getNextPageParam: (last: Schemas['AdminContentPage']) => last.next_cursor ?? undefined,
  })

  const toggle = useMutation({
    mutationFn: (item: Schemas['AdminContentItem']): Promise<unknown> => {
      const body = { expected_version: item.version, published: !item.published }
      return kind === 'places'
        ? unwrap(api.PATCH('/api/v1/admin/places/{place_id}', { params: { path: { place_id: item.id } }, body }))
        : unwrap(api.PATCH('/api/v1/admin/guides/{guide_id}', { params: { path: { guide_id: item.id } }, body }))
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [kind] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
    },
  })

  const items = list.data?.pages.flatMap((page) => page.items) ?? []
  const noun = kind === 'places' ? 'place' : 'guide'
  const base = kind === 'places' ? '/places' : '/guides'

  return (
    <>
      <PageHeader
        title={kind === 'places' ? 'Places' : 'Guides & audio'}
        endpoint={`GET /admin/${kind}?published=&cursor=&limit=`}
        actions={
          <>
            {kind === 'places' && (
              <Link className="btn" to="/imports">
                Import JSON
              </Link>
            )}
            <Link className="btn btn-primary" to={`${base}/new`}>
              New {noun}
            </Link>
          </>
        }
      />
      <div className="inline">
        <Chips
          label="Filter by publication"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'published', label: 'Published' },
            { value: 'draft', label: 'Drafts' },
          ]}
        />
        <span className="small muted" style={{ marginLeft: 'auto' }}>
          The list returns titles, version and status. Open a {noun} for the rest.
        </span>
      </div>
      <ErrorNotice error={list.error ?? toggle.error} />
      <div className="table-wrap">
        {list.isPending ? (
          <Loading />
        ) : items.length === 0 ? (
          <p className="empty">No {noun}s match this filter.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Titles · en, uz, ru</th>
                <th>ID</th>
                <th>Version</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="list-title">{item.titles.en ?? '—'}</div>
                    <div className="small muted">
                      {[item.titles.uz, item.titles.ru].filter(Boolean).join(' · ')}
                    </div>
                  </td>
                  <td className="mono muted">{shortId(item.id)}</td>
                  <td>v{item.version}</td>
                  <td>
                    <PublishedPill published={item.published} />
                  </td>
                  <td>
                    <div className="inline" style={{ flexWrap: 'nowrap' }}>
                      <Link className="btn btn-soft btn-sm" to={`${base}/${item.id}`}>
                        Edit
                      </Link>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={toggle.isPending && toggle.variables?.id === item.id}
                        onClick={() => toggle.mutate(item)}
                      >
                        {item.published ? 'Unpublish' : 'Publish'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {items.length > 0 && (
          <div className="list-foot inline small muted">
            {list.hasNextPage ? (
              <button
                type="button"
                className="btn"
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {list.isFetchingNextPage ? 'Loading…' : 'Load more'}
              </button>
            ) : (
              <span>All {items.length} loaded</span>
            )}
            <span style={{ marginLeft: 'auto' }}>Publish and Unpublish send the row’s version, so a stale row gets 409</span>
          </div>
        )}
      </div>
    </>
  )
}

export function Places() {
  return <ContentList kind="places" />
}
