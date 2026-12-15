import { useEffect } from 'react'
import { useSearchParams } from 'react-router'
import { useMyJobs } from '@/context/myJobs'
import { useApi } from './useApi'

// Wait for hidden jobs to persist before reloading the page and showing Next.
// The server fills the vacated slot and recalculates the full result count.
export function useJobResults(path) {
  const [params, setParams] = useSearchParams()
  const { updatingVisibility, visibilityKey } = useMyJobs()
  const results = useApi(updatingVisibility ? null : path, visibilityKey)
  const loading = updatingVisibility || results.loading
  const { data, error } = results

  useEffect(() => {
    if (!path || loading || error || !data) return
    const last = Math.max(1, data.totalPages)
    if (data.page <= last) return
    const next = new URLSearchParams(params)
    if (last === 1) next.delete('page')
    else next.set('page', String(last))
    setParams(next, { replace: true })
  }, [path, loading, error, data, params, setParams])

  return { ...results, loading }
}
