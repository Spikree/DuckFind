import { CheckboxFilter, SelectFilter, ToggleFilter } from '@/components/JobFilters'
import { Button } from '@/components/ui/button'
import { ANYWHERE, LEVELS, levelLabels } from '@/lib/scholarship'

const byLabel = (a, b) => a[1].localeCompare(b[1])

// All the filters for the Scholarships page. `options` comes from GET /api/scholarships/filters.
// `onChange` gets only what changed, e.g. { uk: true }.
export default function ScholarshipFilters({ idPrefix = 'filter', options, values, onChange, onReset }) {
  const countries = (options?.countries || [])
    .filter((c) => c.value !== ANYWHERE)
    .map((c) => [c.value, c.value])
    .sort(byLabel)
  const subjects = (options?.subjects || []).map((s) => [s.value, s.value]).sort(byLabel)

  return (
    <div className="grid gap-7">
      <ToggleFilter
        id={idPrefix + '-funding'}
        label="Fully funded only"
        hint="Check the overseas tuition rate separately"
        checked={values.funding === 'full'}
        onChange={(on) => onChange({ funding: on ? 'full' : '' })}
      />

      <CheckboxFilter
        legend="Level"
        name={idPrefix + '-level'}
        options={LEVELS.map((value) => [value, levelLabels[value]])}
        selected={values.level}
        onChange={(level) => onChange({ level })}
      />

      <SelectFilter
        id={idPrefix + '-country'}
        label="Study in"
        hint="Includes regional and worldwide awards"
        anyLabel="Any country"
        value={values.country}
        options={countries}
        onChange={(country) => onChange({ country })}
      />
      <SelectFilter
        id={idPrefix + '-subject'}
        label="Subject"
        hint="Includes awards explicitly open to all subjects"
        anyLabel="Any subject"
        value={values.subject}
        options={subjects}
        onChange={(subject) => onChange({ subject })}
      />

      <Button variant="outline" onClick={onReset}>
        Clear all filters
      </Button>
    </div>
  )
}
