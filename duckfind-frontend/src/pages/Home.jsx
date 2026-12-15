import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/context/auth'
import SearchFocus from '@/components/SearchFocus'
import { Duck, Waves } from '@/components/Duck'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toQuery } from '@/lib/api'
import { usePageTitle } from '@/lib/usePageTitle'

// Shortcuts into Browse with a filter already set
const shortcuts = [
  ['Computing & data jobs', '/jobs?field=computing'],
  ['Life sciences jobs', '/jobs?field=life'],
  ['Life sciences PhDs', '/phds?field=life'],
  ['Computing PhDs', '/phds?field=computing'],
]

export default function Home() {
  usePageTitle(null)
  const navigate = useNavigate()
  const { user, loading } = useAuth()
  const [kind, setKind] = useState('jobs')
  const focus = user?.searchFocus
  const personal = focus === 'life' || focus === 'computing'
  const placeholder = focus === 'life'
    ? (kind === 'jobs' ? 'Try research assistant or clinical trials' : 'Try cancer or microbiology')
    : focus === 'computing'
      ? (kind === 'jobs' ? 'Try software engineer or data analyst' : 'Try machine learning or computer science')
      : (kind === 'jobs' ? 'Try data analyst or research assistant' : 'Try cancer or computer science')

  function search(event) {
    event.preventDefault()
    const keywords = new FormData(event.currentTarget).get('keywords').trim()
    navigate('/' + kind + '?' + toQuery({ keywords }))
  }

  return (
    <div className="mx-auto max-w-4xl px-5 py-16 text-center sm:py-24">
      {/* The duck bobs on the pond a few times when the page opens */}
      <div aria-hidden="true" className="mx-auto mb-8 w-36">
        <Duck className="relative z-10 mx-auto w-20 animate-duck-bob-once" />
        <Waves count={5} className="-mt-3 block h-3 w-full text-water" />
      </div>


      <h1 className="mt-5 text-[clamp(2.5rem,7vw,4.5rem)] leading-[0.95] font-black tracking-tight text-balance font-wide">
        Find your next job or PhD.
      </h1>

      <p className="mx-auto mt-6 max-w-[650px] text-lg leading-relaxed text-muted-foreground sm:text-[19px]">
        {focus === 'life' ? 'Explore life sciences across the UK and EU.'
          : focus === 'computing' ? 'Explore computing and data roles across the UK and EU.'
            : 'Explore computing, data and life sciences across the UK and EU.'}{' '}
        Check sponsorship and funding as you search.
      </p>

      <Button asChild size="lg" className="mt-9 px-7 text-[17px] shadow-brutal">
        <Link to="/matches">My shortlist →</Link>
      </Button>

      <form role="search" onSubmit={search} className="mx-auto mt-10 flex max-w-2xl flex-wrap gap-3 text-left">
        <div className="flex w-full justify-center gap-2">
          {['jobs', 'phds'].map((value) => (
            <Button type="button" key={value} variant={kind === value ? 'default' : 'outline'}
              aria-pressed={kind === value} onClick={() => setKind(value)}>
              {value === 'jobs' ? 'Jobs' : 'PhDs'}
            </Button>
          ))}
        </div>
        <Label htmlFor="home-search" className="sr-only">
          Search opportunities
        </Label>
        <Input id="home-search" name="keywords" className="min-w-32 flex-1" placeholder={placeholder} />
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>

      <nav aria-label="Popular searches" className="mt-5 flex flex-wrap justify-center gap-3">
        {!loading && shortcuts.filter(([, to]) => !personal || to.endsWith('=' + focus)).map(([label, to]) => (
          <Button key={to} asChild variant="secondary" size="sm">
            <Link to={personal ? to.split('?')[0] : to}>{label}</Link>
          </Button>
        ))}
      </nav>
      {focus === 'both' && <div className="mx-auto mt-8 max-w-xl text-left"><SearchFocus /></div>}
    </div>
  )
}
