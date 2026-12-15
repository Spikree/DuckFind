import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { JobModel } from "../models/job.model.js";
import { env } from "./env.js";

// Independent of HTTP requests. Python owns the per-source checkpoints and file lock.
const cwd = fileURLToPath(new URL("../../scraper/", import.meta.url));
const stateFile = new URL("../../scraper/data/last-collection.json", import.meta.url);

let running: { manual: boolean; startedAt: Date } | null = null;
let lastManual: { startedAt: Date; finishedAt: Date; ok: boolean } | null = null;

// Due runs refresh only stale sources; a manual run refreshes every source.
function launch(manual: boolean) {
  if (running) return false;
  const startedAt = new Date();
  running = { manual, startedAt };
  const child = spawn(".venv/bin/python", manual ? ["collect.py"] : ["collect.py", "--due"], {
    cwd,
    stdio: "inherit",
    detached: true,
  });
  let finished = false;
  const finish = (ok: boolean) => {
    if (finished) return;
    finished = true;
    running = null;
    if (manual) lastManual = { startedAt, finishedAt: new Date(), ok };
    if (!ok) console.warn("Collection incomplete. Will check again automatically.");
    else console.log(manual ? "Manual collection complete." : "Local collection check complete.");
  };
  child.on("error", (error) => {
    console.error("Cannot start the local collector", error);
    finish(false);
  });
  child.on("close", (code) => finish(code === 0));
  child.unref();
  return true;
}

export function startCollector() {
  if (env.NODE_ENV === "test" || !env.COLLECTION_ENABLED) return;
  launch(false);
  setInterval(() => launch(false), 10 * 60_000).unref();
}

// Starts a full refresh of every source. Returns false when a run is already going.
export function startManualCollection() {
  return launch(true);
}

interface SourceSummary {
  status?: string;
  finishedAt?: string;
}

export async function collectionStatus() {
  let sources: Record<string, SourceSummary> = {};
  let finishedAt: string | null = null;
  try {
    const state = JSON.parse(await readFile(stateFile, "utf8")) as {
      finishedAt?: string;
      sources?: Record<string, SourceSummary>;
    };
    sources = state.sources ?? {};
    finishedAt = state.finishedAt ?? null;
  } catch {
    // No collection has finished yet
  }
  const failed = Object.entries(sources)
    .filter(([, summary]) => summary.status !== "ok")
    .map(([name]) => name);
  // New listings since the current or most recent manual run began
  const since = running?.startedAt ?? lastManual?.startedAt;
  const added = since
    ? await JobModel.collection.countDocuments({ createdAt: { $gte: since } })
    : null;
  return {
    running: Boolean(running),
    manual: running?.manual ?? false,
    startedAt: running?.startedAt ?? null,
    lastFinishedAt: finishedAt,
    lastManual,
    added,
    sources: Object.keys(sources).length,
    failed,
  };
}
