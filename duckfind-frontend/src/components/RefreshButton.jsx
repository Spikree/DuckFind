import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCwIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

const POLL_MS = 15_000

function describe(collection) {
  if (!collection) return 'Fetch new jobs and PhDs'
  if (collection.running) return 'Fetching new jobs and PhDs…'
  if (!collection.lastFinishedAt) return 'Fetch new jobs and PhDs'
  const when = new Date(collection.lastFinishedAt).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  return `Fetch new jobs and PhDs (last updated ${when})`
}

// Starts a full scrape of every source on the backend and reports when it finishes.
// The scrape runs on the laptop hosting DuckFind; browsing keeps working meanwhile.
export default function RefreshButton() {
  const [collection, setCollection] = useState(null)
  const [starting, setStarting] = useState(false)
  const wasRunning = useRef(false)

  const check = useCallback(async () => {
    try {
      const { collection: next } = await api('/collection', { silent: true })
      if (wasRunning.current && !next.running) {
        const added = next.added ?? 0
        const failed = next.failed.length
        toast.success(
          `Refresh finished: ${added} new listing${added === 1 ? '' : 's'}` +
            (failed ? `. ${failed} source${failed === 1 ? '' : 's'} failed and will retry.` : ''),
          { duration: 15_000, action: { label: 'Show', onClick: () => window.location.reload() } },
        )
      }
      wasRunning.current = next.running
      setCollection(next)
    } catch {
      // Status is a nicety; the button still works without it
    }
  }, [])

  // Check once on load (a run may already be going), then poll only while one is running
  const running = Boolean(collection?.running)
  useEffect(() => {
    const first = setTimeout(check, 0)
    const timer = running ? setInterval(check, POLL_MS) : null
    return () => {
      clearTimeout(first)
      if (timer) clearInterval(timer)
    }
  }, [running, check])

  async function start() {
    setStarting(true)
    try {
      const { collection: next, status } = await api('/collection', { method: 'POST' })
      wasRunning.current = true
      setCollection(next)
      toast.info(
        status === 202
          ? 'Refresh started. It can take around 30 minutes; you can keep browsing.'
          : 'A refresh is already running.',
      )
    } catch {
      // api() already showed the error
    } finally {
      setStarting(false)
    }
  }

  const label = describe(collection)
  return (
    <Button
      variant="outline"
      size="icon"
      className="size-9 sm:size-11"
      onClick={start}
      disabled={running || starting}
      aria-label={running ? 'Refreshing listings' : 'Refresh listings'}
      title={label}
    >
      <RefreshCwIcon aria-hidden="true" className={cn(running && 'animate-spin')} />
    </Button>
  )
}
