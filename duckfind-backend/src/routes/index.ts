import { Router } from "express";
import { authRouter } from "./auth.routes.js";
import { collectionRouter } from "./collection.routes.js";
import { jobListingRouter } from "./jobListing.routes.js";
import { profileRouter } from "./profile.routes.js";
import { scholarshipRouter } from "./scholarship.routes.js";
import { skillRouter } from "./skill.routes.js";

export const router = Router();

// Jobs from the scraped MongoDB dataset
router.use("/jobs", jobListingRouter);
// Scholarships from data/scholarships.json, loaded into MongoDB by `npm run seed:scholarships`
router.use("/scholarships", scholarshipRouter);
router.use("/auth", authRouter);
router.use("/skills", skillRouter);
router.use("/profile", profileRouter);
// Signed-in users can start a full refresh of every source and watch its progress
router.use("/collection", collectionRouter);
