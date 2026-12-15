import { focusLabels, sponsorshipLabels } from '@/lib/opportunities'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { seniorityLabels, workplaceLabels } from '@/lib/internship'

// Select can't use an empty value, so "any" stands for "no filter"
const ANY = 'any'
const SENIORITY = ['intern', 'graduate', 'junior', 'mid', 'senior', 'lead']
const WORKPLACE = ['remote', 'hybrid', 'onsite']
const POSTED = [
  ['1', 'In the last day'],
  ['7', 'In the last week'],
  ['30', 'In the last month'],
]

const byLabel = (a, b) => a[1].localeCompare(b[1])

// The filter controls are shared with the Scholarships page (ScholarshipFilters.jsx)
export function ToggleFilter({ id, label, hint, checked, onChange }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <Label htmlFor={id} className="font-bold">
          {label}
        </Label>
        {hint && (
          <p id={id + '-hint'} className="mt-1 text-sm text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        aria-describedby={hint ? id + '-hint' : undefined}
      />
    </div>
  )
}

export function CheckboxFilter({ legend, name, options, selected, onChange }) {
  function toggle(value, on) {
    onChange(on ? [...selected, value] : selected.filter((item) => item !== value))
  }

  return (
    <fieldset>
      <legend className="mb-3 font-bold">{legend}</legend>
      <div className="grid gap-3">
        {options.map(([value, label]) => (
          <div key={value} className="flex items-center gap-3">
            <Checkbox
              id={name + '-' + value}
              checked={selected.includes(value)}
              onCheckedChange={(on) => toggle(value, on === true)}
            />
            <Label htmlFor={name + '-' + value}>{label}</Label>
          </div>
        ))}
      </div>
    </fieldset>
  )
}

export function SelectFilter({ id, label, hint, anyLabel, value, options, onChange }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id} className="font-bold">
        {label}
      </Label>
      <Select value={value || ANY} onValueChange={(next) => onChange(next === ANY ? '' : next)}>
        <SelectTrigger id={id} className="w-full" aria-describedby={hint ? id + '-hint' : undefined}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" className="max-h-72">
          <SelectItem value={ANY}>{anyLabel}</SelectItem>
          {options.map(([optionValue, optionLabel]) => (
            <SelectItem key={optionValue} value={optionValue}>
              {optionLabel}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint && (
        <p id={id + '-hint'} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )
}

// All the filters for the Browse page. `options` comes from GET /api/jobs/filters.
// `onChange` gets only what changed, e.g. { sponsors: true }.
export default function JobFilters({ idPrefix = 'filter', options, values, onChange, onReset }) {
  const countries = (options?.countries || []).map((c) => [c.value, c.value]).sort(byLabel)
  const departments = (options?.departments || []).map((d) => [d.value, d.value]).sort(byLabel)
  const companies = (options?.companies || []).map((c) => [c.value, c.name]).sort(byLabel)

  return (
    <div className="grid gap-7">
      <SelectFilter
        id={idPrefix + '-field'}
        label="Field"
        anyLabel="All fields"
        value={values.field === 'any' ? '' : values.field}
        options={Object.entries(focusLabels)}
        onChange={(field) => onChange({ field: field || 'any', topic: '', sort: '', company: '', department: '', country: '' })}
      />
      {values.field !== 'computing' && Boolean(options?.topics?.length) && (
        <SelectFilter
          id={idPrefix + '-topic'}
          label="Life sciences topic"
          anyLabel="All topics"
          value={values.topic}
          options={options.topics.map(({ value, count }) => [value, value + ' (' + count + ')'])}
          onChange={(topic) => onChange({ topic })}
        />
      )}
      <ToggleFilter
        id={idPrefix + '-region'}
        label="UK and EU only"
        checked={values.region === 'uk-eu'}
        onChange={(enabled) => onChange({ region: enabled ? 'uk-eu' : 'world', country: '', company: '' })}
      />
      {values.kind === 'job' && (
        <>
          <ToggleFilter
            id={idPrefix + '-early'}
            label="Early career"
            hint="Includes assistant, technician, graduate and junior roles."
            checked={values.early}
            onChange={(early) => onChange({ early, seniority: [], country: '', topic: '', company: '', department: '' })}
          />
          <SelectFilter
            id={idPrefix + '-sponsorship'}
            label="Role sponsorship"
            anyLabel="Any status"
            value={values.sponsorship}
            options={Object.entries(sponsorshipLabels)}
            onChange={(sponsorship) => onChange({ sponsorship })}
          />
          <ToggleFilter
            id={idPrefix + '-sponsors'}
            label="UK register match"
            hint="UK employers matched by name. Check each role separately."
            checked={values.sponsors}
            onChange={(on) => onChange(on ? { sponsors: true, country: '' } : { sponsors: false })}
          />
        </>
      )}
      {values.kind === 'job' && (
      <CheckboxFilter
        legend="Experience level"
        name={idPrefix + '-seniority'}
        options={SENIORITY.map((value) => [value, seniorityLabels[value]])}
        selected={values.seniority}
        onChange={(seniority) => onChange({ seniority })}
      />
      )}
      <CheckboxFilter
        legend="Workplace"
        name={idPrefix + '-workplace'}
        options={WORKPLACE.map((value) => [value, workplaceLabels[value]])}
        selected={values.workplace}
        onChange={(workplace) => onChange({ workplace })}
      />

      <SelectFilter
        id={idPrefix + '-posted'}
        label="Posted"
        anyLabel="Any time"
        value={values.postedWithin}
        options={POSTED}
        onChange={(postedWithin) => onChange({ postedWithin })}
      />
      <SelectFilter
        id={idPrefix + '-country'}
        label="Country"
        anyLabel="Any country"
        value={values.country}
        options={countries}
        onChange={(country) => onChange(country && country !== 'United Kingdom' ? { country, sponsors: false } : { country })}
      />
      <SelectFilter
        id={idPrefix + '-company'}
        label="Organisation"
        anyLabel="Any organisation"
        value={values.company}
        options={companies}
        onChange={(company) => onChange({ company })}
      />
      <SelectFilter
        id={idPrefix + '-department'}
        label="Department"
        anyLabel="Any department"
        value={values.department}
        options={departments}
        onChange={(department) => onChange({ department })}
      />

      <Button variant="outline" onClick={onReset}>
        Clear all filters
      </Button>
    </div>
  )
}
