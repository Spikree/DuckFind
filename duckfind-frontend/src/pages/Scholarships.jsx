import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { SlidersHorizontalIcon, XIcon } from 'lucide-react'
import Pager from '@/components/Pager'
import ScholarshipCard from '@/components/ScholarshipCard'
import ScholarshipFilters from '@/components/ScholarshipFilters'
import { EmptyState, ErrorState, JobListSkeleton } from '@/components/States'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { toQuery } from '@/lib/api'
import { fundingLabels, levelLabels } from '@/lib/scholarship'
import { useApi } from '@/lib/useApi'
import { usePageTitle } from '@/lib/usePageTitle'

const PAGE_SIZE = 20
const sortLabels = { relevance: 'Best match', name: 'Name A–Z' }

// The filters live in the address bar (?level=masters&uk=true), so a search can be shared or bookmarked
function readFilters(params) {
  return {
    keywords: params.get('keywords') || '',
    sort: params.get('sort') || '',
    uk: params.get('uk') === 'true',
    funding: params.get('funding') || '',
    level: (params.get('level') || '').split(',').filter(Boolean),
    country: params.get('country') || '',
    subject: params.get('subject') || '',
    page: Math.max(1, Number(params.get('page')) || 1),
  }
}

function withChanges(params, changes) {
  const next = new URLSearchParams(params)
  for (const [key, value] of Object.entries(changes)) {
    if (Array.isArray(value) ? value.length > 0 : Boolean(value)) {
      next.set(key, Array.isArray(value) ? value.join(',') : String(value))
    } else {
      next.delete(key)
    }
  }
  // Changing a filter starts again from page 1
  if (!('page' in changes)) next.delete('page')
  return next
}

function scholarshipsPath(filters) {
  return (
    '/scholarships?' +
    toQuery({
      keywords: filters.keywords,
      // "Best match" only works with a search
      sort: filters.sort === 'relevance' && !filters.keywords ? '' : filters.sort,
      uk: filters.uk ? 'true' : '',
      funding: filters.funding,
      level: filters.level.join(','),
      country: filters.country,
      subject: filters.subject,
      page: filters.page,
      limit: PAGE_SIZE,
    })
  )
}

// The filters that are switched on, each with what removing it changes
function activeFilters(filters) {
  const active = []
  if (filters.keywords) active.push(['“' + filters.keywords + '”', { keywords: '', sort: '' }])
  if (filters.uk) active.push(['Open to UK citizens', { uk: false }])
  if (filters.funding) active.push([fundingLabels[filters.funding] || filters.funding, { funding: '' }])
  for (const level of filters.level) {
    active.push([levelLabels[level] || level, { level: filters.level.filter((l) => l !== level) }])
  }
  if (filters.country) active.push(['Study in ' + filters.country, { country: '' }])
  if (filters.subject) active.push([filters.subject, { subject: '' }])
  return active
}

export default function Scholarships() {
  usePageTitle('Scholarships')
  const [params, setParams] = useSearchParams()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filters = readFilters(params)

  const options = useApi('/scholarships/filters')
  const results = useApi(scholarshipsPath(filters))
  const filterOptions = options.data?.filters

  // Back to the top when moving between pages of results
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [filters.page])

  function change(changes) {
    setParams(withChanges(params, changes))
  }

  function clearAll() {
    setParams(new URLSearchParams())
  }

  function search(event) {
    event.preventDefault()
    const keywords = new FormData(event.currentTarget).get('keywords').trim()
    change({ keywords, sort: '' })
  }

  const data = results.data
  const active = activeFilters(filters)
  const sortValue = filters.sort || (filters.keywords ? 'relevance' : 'name')

  let status = ''
  if (results.loading) status = 'Loading scholarships…'
  else if (data) status = data.total.toLocaleString() + (data.total === 1 ? ' scholarship' : ' scholarships')

  const filterPanel = (idPrefix) => (
    <ScholarshipFilters
      idPrefix={idPrefix}
      options={filterOptions}
      values={filters}
      onChange={change}
      onReset={clearAll}
    />
  )

  return (
    <div className="mx-auto max-w-6xl px-5 py-10 sm:py-14">
      <h1 className="text-4xl leading-none font-black tracking-tight font-wide sm:text-5xl">
        Scholarships
      </h1>
      <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
        {filterOptions ? filterOptions.total + ' scholarships' : 'Scholarships'} for bachelor's, master's
        and PhD study in the UK and around the world.
      </p>

      {/* key: the box refills with the current search when it changes elsewhere, e.g. a removed chip */}
      <form key={filters.keywords} role="search" onSubmit={search} className="mt-8 flex max-w-2xl gap-3">
        <Label htmlFor="scholarships-search" className="sr-only">
          Search scholarships
        </Label>
        <Input
          id="scholarships-search"
          name="keywords"
          defaultValue={filters.keywords}
          placeholder="Try “engineering”, “women in STEM” or “Germany”"
        />
        <Button type="submit">Search</Button>
      </form>
      <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
        Amounts and deadlines change every year, so check the official page before you apply.
      </p>

      <div className="mt-10 grid gap-10 lg:grid-cols-[280px_1fr]">
        <aside aria-labelledby="filters-heading" className="hidden lg:block">
          <h2 id="filters-heading" className="mb-6 text-xl font-black font-wide">
            Filters
          </h2>
          {filterPanel('filter')}
        </aside>

        <section aria-labelledby="results-heading" className="min-w-0">
          <h2 id="results-heading" className="sr-only">
            Results
          </h2>

          <div className="flex flex-wrap items-center gap-3">
            <p aria-live="polite" className="mr-auto text-lg font-black">
              {status}
            </p>

            <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" className="lg:hidden">
                  <SlidersHorizontalIcon aria-hidden="true" />
                  Filters{active.length ? ' (' + active.length + ')' : ''}
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[88%] overflow-y-auto">
                <SheetHeader>
                  <SheetTitle className="text-xl font-black font-wide">Filters</SheetTitle>
                  <SheetDescription>Results update as you change filters.</SheetDescription>
                </SheetHeader>
                <div className="px-4">{filterPanel('sheet-filter')}</div>
                <SheetFooter>
                  <Button onClick={() => setFiltersOpen(false)}>Show {status || 'scholarships'}</Button>
                </SheetFooter>
              </SheetContent>
            </Sheet>

            {/* Without a search the only order is by name, so the choice only appears with one */}
            {filters.keywords && (
              <div className="flex items-center gap-2">
                <Label htmlFor="scholarships-sort" className="font-bold">
                  Sort
                </Label>
                <Select value={sortValue} onValueChange={(sort) => change({ sort })}>
                  <SelectTrigger id="scholarships-sort" className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {Object.entries(sortLabels).map(([sort, label]) => (
                      <SelectItem key={sort} value={sort}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {active.length > 0 && (
            <ul aria-label="Active filters" className="mt-5 flex flex-wrap gap-2">
              {active.map(([label, changes]) => (
                <li key={label}>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => change(changes)}
                    aria-label={'Remove filter: ' + label}
                  >
                    {label}
                    <XIcon aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-6">
            {results.error ? (
              <ErrorState message={results.error.message} onRetry={results.retry} />
            ) : !data ? (
              <JobListSkeleton />
            ) : data.total === 0 ? (
              <EmptyState
                title="No scholarships match these filters"
                action={
                  <Button variant="outline" onClick={clearAll}>
                    Clear all filters
                  </Button>
                }
              >
                Try removing a filter or searching for something broader.
              </EmptyState>
            ) : (
              <ul
                aria-busy={results.loading}
                className={'grid gap-5 transition-opacity ' + (results.loading ? 'opacity-60' : '')}
              >
                {data.scholarships.map((scholarship) => (
                  <ScholarshipCard key={scholarship._id} scholarship={scholarship} />
                ))}
              </ul>
            )}
          </div>

          {data && (
            <Pager
              page={filters.page}
              totalPages={data.totalPages}
              linkTo={(page) => '?' + withChanges(params, { page }).toString()}
            />
          )}
        </section>
      </div>
    </div>
  )
}
