import { sponsorshipLabels } from '@/lib/opportunities'
import { Badge } from '@/components/ui/badge'

export function RoleBadge({ status }) {
  const color = status === 'offered' ? 'bg-duck text-duck-ink' : status === 'unavailable' ? 'border-stamp text-stamp' : ''
  return <Badge variant="outline" className={color}>{sponsorshipLabels[status] || sponsorshipLabels.unknown}</Badge>
}

const headings = {
  unavailable: 'Sponsorship restriction',
  conditional: 'Conditions',
  offered: 'Sponsorship wording',
  workRights: 'Right to work',
  welcome: 'International applicants welcome',
  restricted: 'Nationality or eligibility restriction',
  homeFees: 'Home fee wording',
  overseasFees: 'Overseas fee coverage stated',
  international: 'Residence or fee conditions',
  funding: 'Funding or salary',
}

export default function Eligibility({ job }) {
  const quotes = job.evidence || {}
  const phd = job.kind === 'phd'
  const shown = new Set()
  const excerpts = Object.entries(headings).filter(([key]) => {
    if (!quotes[key] || shown.has(quotes[key])) return false
    shown.add(quotes[key])
    return true
  })
  return (
    <section className="grid gap-3 rounded-md border-2 border-ink bg-card p-5 shadow-brutal">
      <h2 className="text-lg font-black">{phd ? 'Funding and eligibility' : 'Work eligibility'}</h2>
      {(!phd || job.sponsorship !== 'unknown') && <RoleBadge status={job.sponsorship} />}
      {excerpts.map(([key, label]) => (
        <div key={key}>
          <h3 className="font-bold">{label}</h3>
          <blockquote className="mt-1 border-l-4 border-duck pl-3 text-sm wrap-anywhere">{quotes[key]}</blockquote>
        </div>
      ))}
      {phd && !quotes.funding && <p>Funding details unconfirmed.</p>}
      {phd && !quotes.overseasFees && <p className="text-sm">Overseas fee coverage is unclear. Check with the institution.</p>}
      {!quotes.welcome && !quotes.restricted && <p className="text-sm">International eligibility unconfirmed.</p>}
      {!phd && job.isUk && (
        <p className="text-sm text-muted-foreground">
          {job.company?.sponsorsVisa
            ? 'UK register match for ' + (job.company.sponsorRegisterName || job.company.name) + '. This only confirms an employer match.'
            : 'No verified UK register match on file. Sponsorship may still be possible.'}
        </p>
      )}
      <a className="font-bold underline underline-offset-4" href={job.sourceUrl || job.url} target="_blank" rel="noreferrer">
        {job.source === 'Still Open' ? 'Open original listing via Still Open' : 'Check listing on ' + (job.source || 'Greenhouse')} ↗
      </a>
    </section>
  )
}
