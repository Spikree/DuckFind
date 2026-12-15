import { useState } from 'react'
import { toast } from 'sonner'
import Section from '@/components/Section'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/auth'
import { api } from '@/lib/api'
import { focusLabels } from '@/lib/opportunities'

export default function SearchFocus({ onSelect }) {
  const { user, updateUser } = useAuth()
  const [busy, setBusy] = useState(false)
  async function choose(searchFocus) {
    setBusy(true)
    try {
      const saved = await api('/profile/search-focus', { method: 'PATCH', body: { searchFocus } })
      updateUser({ searchFocus: saved.searchFocus })
      onSelect?.()
      toast.success('Search focus saved')
    } catch {
      // The API displays the error and we keep the previous selection.
    } finally {
      setBusy(false)
    }
  }
  return (
    <Section id="focus-heading" title="Search focus" intro="Choose the field for your searches, PhDs and shortlist. This only changes your account.">
      <div className="flex flex-wrap gap-3">
        {Object.entries(focusLabels).map(([value, label]) => (
          <Button key={value} disabled={busy} aria-pressed={user.searchFocus === value}
            variant={user.searchFocus === value ? 'default' : 'outline'} onClick={() => choose(value)}>
            {label}
          </Button>
        ))}
      </div>
    </Section>
  )
}
