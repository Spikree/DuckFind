import { ExternalLinkIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { fundingLabels, LEVELS, levelLabels, studyInLabel } from '@/lib/scholarship'

// One result on the Scholarships page. Takes a scholarship from GET /api/scholarships.
export default function ScholarshipCard({ scholarship }) {
  const levels = LEVELS.filter((level) => scholarship.levels.includes(level))
  const subjects = scholarship.subjects.length
    ? scholarship.subjects
    : [scholarship.anySubject ? 'Any subject' : 'Check subject eligibility']

  return (
    <li className="rounded-md border-2 border-ink bg-card p-5 shadow-brutal">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h2 className="text-lg leading-snug font-extrabold">{scholarship.name}</h2>
          <p className="mt-1 font-bold">{scholarship.provider}</p>
          <p className="text-muted-foreground">Study in: {studyInLabel(scholarship.studyIn)}</p>
        </div>
        <Badge
          variant={scholarship.funding === 'full' ? 'default' : 'secondary'}
          className="shrink-0 self-start text-sm sm:mt-1"
        >
          {fundingLabels[scholarship.funding]}
        </Badge>
      </div>

      <p className="mt-3">{scholarship.description}</p>

      <dl className="mt-4 grid gap-x-5 gap-y-2 border-t-2 border-dashed border-ink pt-4 text-sm sm:grid-cols-[9rem_1fr]">
        <dt className="font-bold">What it covers</dt>
        <dd className="mb-2 sm:mb-0">{scholarship.amount}</dd>
        <dt className="font-bold">Who can apply</dt>
        <dd className="mb-2 sm:mb-0">{scholarship.eligibility}</dd>
        <dt className="font-bold">Deadline</dt>
        <dd>{scholarship.deadline}</dd>
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {levels.map((level) => (
          <Badge key={level} variant="outline">
            {levelLabels[level]}
          </Badge>
        ))}
        {subjects.map((subject) => (
          <Badge key={subject} variant="secondary">
            {subject}
          </Badge>
        ))}
        <Button asChild variant="outline" size="sm" className="sm:ml-auto">
          <a href={scholarship.url} target="_blank" rel="noreferrer">
            Official page
            <ExternalLinkIcon aria-hidden="true" />
            <span className="sr-only"> for {scholarship.name} (opens in a new tab)</span>
          </a>
        </Button>
      </div>
    </li>
  )
}
