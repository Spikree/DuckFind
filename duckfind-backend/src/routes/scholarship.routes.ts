import { Router } from "express";
import { getScholarshipFilters, listScholarships } from "../controllers/scholarship.controller.js";

export const scholarshipRouter = Router();

scholarshipRouter.get("/", listScholarships);
scholarshipRouter.get("/filters", getScholarshipFilters);
