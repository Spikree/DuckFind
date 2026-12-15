import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { getCollection, startCollection } from "../controllers/collection.controller.js";
import verifyToken from "../middleware/verifyToken.middleware.js";

export const collectionRouter = Router();

const startLimiter = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: true, legacyHeaders: false });

collectionRouter.get("/", verifyToken, getCollection);
collectionRouter.post("/", verifyToken, startLimiter, startCollection);
