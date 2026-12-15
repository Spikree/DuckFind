import type { RequestHandler } from "express";
import { collectionStatus, startManualCollection } from "../lib/collector.js";
import { env } from "../lib/env.js";
import { sendError } from "../lib/utils.js";

export const getCollection: RequestHandler = async (_req, res) => {
  res.status(200).json({ status: 200, message: "Collection status", collection: await collectionStatus() });
};

// Any signed-in account can start a full refresh of every source on this laptop.
export const startCollection: RequestHandler = async (_req, res) => {
  if (env.NODE_ENV === "test" || !env.COLLECTION_ENABLED) {
    return sendError(res, 503, "Collection is switched off on this server");
  }
  const started = startManualCollection();
  res.status(started ? 202 : 200).json({
    status: started ? 202 : 200,
    message: started ? "Refresh started" : "A refresh is already running",
    collection: await collectionStatus(),
  });
};
