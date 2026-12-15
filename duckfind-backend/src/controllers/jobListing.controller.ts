import countries from "../lib/uk-eu.json" with { type: "json" };
import { eq } from "drizzle-orm";
import type { Request, Response } from "express";
import { isValidObjectId, Types } from "mongoose";
import { z } from "zod";
import { db } from "../lib/db.js";
import { COMPANY_FIELDS, findJobsByIds, hiddenJobIds, withCompany } from "../lib/jobs.js";
import { levelsFromEducation, scoreJob, type MatchProfile } from "../lib/matching.js";
import {
  booleanFlag,
  enumList,
  escapeRegex,
  exactly,
  list,
  pagination,
  text,
} from "../lib/query.js";
import { keywordFilter, parseKeywords, searchPage } from "../lib/search.js";
import { findSkill, skillAliases } from "../lib/skills.js";
import { sendError } from "../lib/utils.js";
import { CompanyModel } from "../models/company.model.js";
import { JobModel } from "../models/job.model.js";
import { userUniversities } from "../models/user.model.js";

export const SENIORITY_LEVELS = ["intern", "graduate", "junior", "mid", "senior", "lead"] as const;
export const WORKPLACE_TYPES = ["remote", "hybrid", "onsite"] as const;
const SPONSOR_ROUTES = {
  "skilled-worker": "Skilled Worker",
  "global-business-mobility": "Global Business Mobility",
  "scale-up": "Scale-up",
} as const;
const SORTS = ["newest", "oldest", "title", "relevance", "shortlist"] as const;
const UK_EU = Object.values(countries);
const catalogue = {
  kind: z.enum(["job", "phd", "all"]).default("job"),
  field: z.enum(["life", "computing", "both", "any"]).optional(),
  topic: text("topic", 80),
  early: booleanFlag("early"),
  region: z.enum(["uk-eu"]).optional(),
  sponsorship: z
    .enum(["offered", "conditional", "unavailable", "conflicting", "unknown"])
    .optional(),
};

const view = z.enum(["open", "archive"]).default("open");
const catalogueSchema = z.object({ ...catalogue, view });

function catalogueFilter(query: z.input<typeof catalogueSchema>) {
  return {
    ...listingWindow(query.view),
    ...(query.kind !== "all" && { kind: query.kind === "job" ? { $ne: "phd" } : "phd" }),
    ...(query.field && query.field !== "any" && {
      fields: query.field === "both" ? { $in: ["life", "computing"] } : query.field,
    }),
    ...(query.early === "true" && {
      $nor: [{ lifePriority: 4 }],
      $expr: {
        $or: [
          { $eq: ["$kind", "phd"] },
          { $eq: ["$earlyCareer", true] },
          { $in: ["$seniority", ["intern", "graduate", "junior"]] },
        ],
      },
    }),
    ...(query.topic && { topics: exactly(query.topic) }),
    ...(query.region && { countries: { $in: UK_EU } }),
    ...(query.sponsorship && { sponsorship: query.sponsorship }),
  };
}

const listJobsSchema = z.object({
  ...catalogue,
  view,
  sponsors: booleanFlag("sponsors"),
  uk: booleanFlag("uk"),
  q: text("q"),
  keywords: text("keywords", 200),
  location: text("location"),
  company: list("company"),
  // One department, not a list: some department names contain commas
  department: text("department", 200),
  country: list("country"),
  workplace: enumList("workplace", WORKPLACE_TYPES),
  seniority: enumList("seniority", SENIORITY_LEVELS),
  route: z
    .enum(Object.keys(SPONSOR_ROUTES) as [keyof typeof SPONSOR_ROUTES], {
      error: `route must be one of: ${Object.keys(SPONSOR_ROUTES).join(", ")}`,
    })
    .optional(),
  postedWithin: z.coerce
    .number({ error: "postedWithin must be a number of days" })
    .int("postedWithin must be a whole number of days")
    .min(1, "postedWithin must be at least 1 day")
    .max(365, "postedWithin must be at most 365 days")
    .optional(),
  sort: z.enum(SORTS, { error: `sort must be one of: ${SORTS.join(", ")}` }).optional(),
  ...pagination,
});

// Many employers publish only a calendar date. Include that entire UTC day.
function listingWindow(selected = "open") {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  if (selected === "archive") {
    return {
      duplicateOf: null,
      $or: [{ stale: true }, { closingDate: { $lt: today } }],
    };
  }
  return {
    duplicateOf: null,
    stale: { $ne: true },
    $or: [{ closingDate: null }, { closingDate: { $gte: today } }],
  };
}

export async function listJobs(req: Request, res: Response) {
  const parsed = listJobsSchema.safeParse(req.query);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message ?? "Invalid query");
  }

  const query = { ...parsed.data, field: parsed.data.field ?? req.user?.searchFocus };
  const { page, limit } = query;
  const { terms } = parseKeywords(query.keywords ?? "");
  if (query.keywords && !terms.length) return sendError(res, 400, "Enter a search term");
  const filter: Record<string, unknown> = {
    ...catalogueFilter(query),
    ...keywordFilter(terms, ["title", "descriptionText"], true),
  };

  if (query.sponsors) filter.sponsorsVisa = query.sponsors === "true";
  if (query.uk) filter.isUk = query.uk === "true";
  if (query.q) filter.title = { $regex: escapeRegex(query.q), $options: "i" };
  if (query.location) filter.location = { $regex: escapeRegex(query.location), $options: "i" };
  if (query.department) filter.departments = exactly(query.department);
  if (query.country?.length) {
    const allowed = query.country.filter(
      (name) => !query.region || UK_EU.some((c) => c.toLowerCase() === name),
    );
    filter.countries = { $in: allowed.map(exactly) };
  }
  if (query.workplace?.length) filter.workplace = { $in: query.workplace };
  if (query.seniority?.length) filter.seniority = { $in: query.seniority };
  if (query.postedWithin) {
    filter.firstPublishedAt = { $gte: new Date(Date.now() - query.postedWithin * 86_400_000) };
  }

  // Logged-in users don't see jobs they marked "Not interested"
  if (req.user?.id) {
    const hiddenIds = await hiddenJobIds(req.user.id);
    if (hiddenIds.length) filter._id = { $nin: hiddenIds.map((id) => new Types.ObjectId(id)) };
  }

  // Company and sponsor-route filters live on companies; both narrow the allowed companyIds
  if (query.company?.length || query.route) {
    const companyFilter: Record<string, unknown> = {};
    if (query.company?.length) companyFilter.boardToken = { $in: query.company };
    if (query.route) {
      companyFilter.sponsorRoutes = {
        $regex: `^${escapeRegex(SPONSOR_ROUTES[query.route])}`,
      };
    }
    const companies = await CompanyModel.find(companyFilter, { _id: 1 }).lean();
    if (query.company?.length && !companies.length && !query.route) {
      return sendError(res, 404, "Company not found");
    }
    filter.companyId = { $in: companies.map((company) => company._id as Types.ObjectId) };
  }

  // Relevance needs a keywords search to rank by
  const sortBy = query.sort ?? (query.keywords ? "relevance" : "newest");
  if (sortBy === "relevance" && !query.keywords) {
    return sendError(res, 400, "sort=relevance needs keywords");
  }
  const sorts = {
    newest: { firstPublishedAt: -1, _id: 1 },
    oldest: { firstPublishedAt: 1, _id: 1 },
    title: { title: 1, _id: 1 },
    relevance: undefined,
    shortlist: { eligibilityRank: 1, careerRank: 1, deadlineRank: 1, firstPublishedAt: -1, _id: 1 },
  } as const;
  const pipeline = searchPage(filter, query, sorts[sortBy], terms, "title", "descriptionText", {
    descriptionHash: 0,
    descriptionHtml: 0,
    descriptionText: 0,
    lastSeenAt: 0,
  });
  if (sortBy === "shortlist") {
    pipeline.splice(1, 0, {
      $set: {
        eligibilityRank: {
          $switch: {
            branches: [
              { case: { $ifNull: ["$evidence.restricted", false] }, then: 4 },
              { case: { $eq: ["$sponsorship", "offered"] }, then: 0 },
              { case: { $eq: ["$sponsorship", "conditional"] }, then: 1 },
              { case: { $eq: ["$sponsorship", "unavailable"] }, then: 3 },
            ],
            default: 2,
          },
        },
        careerRank:
          query.field === "life"
            ? { $ifNull: ["$lifePriority", 2] }
            : {
                $switch: {
                  branches: [
                    { case: { $eq: ["$kind", "phd"] }, then: 0 },
                    { case: { $in: ["$seniority", ["graduate", "junior", "intern"]] }, then: 0 },
                    { case: { $in: ["$seniority", ["lead", "senior"]] }, then: 2 },
                  ],
                  default: 1,
                },
              },
        deadlineRank: { $ifNull: ["$closingDate", new Date("9999-12-31")] },
      },
    });
  }
  const [{ items: jobs, total }] = await JobModel.aggregate(pipeline);
  await JobModel.populate(jobs, { path: "companyId", select: COMPANY_FIELDS });

  res.status(200).json({
    status: 200,
    message: "Jobs fetched",
    jobs: jobs.map(withCompany),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  });
}

const listMatchesSchema = z.object({
  ...catalogue,
  from: z.enum(["skills", "cv"], { error: "from must be skills or cv" }).default("skills"),
  sponsors: booleanFlag("sponsors"),
  uk: booleanFlag("uk"),
  seniority: enumList("seniority", SENIORITY_LEVELS),
  page: listJobsSchema.shape.page,
  limit: listJobsSchema.shape.limit,
});

// Jobs ranked by how well they fit the user's skills or CV and their education level (lib/matching.ts)
export async function listMatches(req: Request, res: Response) {
  const parsed = listMatchesSchema.safeParse(req.query);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message ?? "Invalid query");
  }
  const query = { ...parsed.data, field: parsed.data.field ?? req.user?.searchFocus };
  const { page, limit } = query;
  const user = req.user;

  // From the CV: its skills, plus the other words it uses a lot (used for job titles)
  const fromCv = query.from === "cv";
  const source = fromCv ? user.resumeKeywords : user.skills;
  if (!source.length) {
    return sendError(
      res,
      404,
      fromCv ? "You haven't uploaded a CV yet" : "Add some skills to your profile first",
    );
  }
  const skills = source.map(findSkill).filter((skill) => skill !== undefined);
  const words = fromCv ? source.filter((keyword) => !findSkill(keyword)) : [];

  const education = await db
    .select({ status: userUniversities.status, graduationDate: userUniversities.graduationDate })
    .from(userUniversities)
    .where(eq(userUniversities.userId, user.id));
  const profile: MatchProfile = { skills, words, levels: levelsFromEducation(education) };

  // Personalised matches can share any skill. Include spellings recognised by findSkillsIn.
  const aliases = skills.flatMap(skillAliases);
  const filter: Record<string, unknown> = {
    ...catalogueFilter(query),
    $text: { $search: [...source, ...aliases].join(" ") },
  };
  if (query.sponsors) filter.sponsorsVisa = query.sponsors === "true";
  if (query.uk) filter.isUk = query.uk === "true";
  if (query.seniority?.length) filter.seniority = { $in: query.seniority };
  const hiddenIds = await hiddenJobIds(user.id);
  if (hiddenIds.length) filter._id = { $nin: hiddenIds };

  // Score the full candidate set, keeping only ids and match summaries between batches.
  const candidates = JobModel.find(filter, {
    title: 1,
    descriptionText: 1,
    seniority: 1,
    score: { $meta: "textScore" },
  })
    .sort({ score: { $meta: "textScore" }, _id: 1 })
    .allowDiskUse(true)
    .lean<
      {
        _id: Types.ObjectId;
        title: string;
        descriptionText?: string;
        seniority?: string;
        score: number;
      }[]
    >()
    .cursor({ batchSize: 200 });

  let bestTextScore: number | undefined;
  const ranked = [];
  for await (const job of candidates) {
    bestTextScore ??= job.score;
    const match = scoreJob(job, profile, bestTextScore);
    if (match) ranked.push({ id: String(job._id), match });
  }
  ranked.sort((a, b) => b.match.score - a.match.score);
  const selected = ranked.slice((page - 1) * limit, page * limit);
  const details = await findJobsByIds(selected.map(({ id }) => id));
  const pageOfJobs = selected.flatMap(({ id, match }) => {
    const job = details.get(id);
    return job ? [{ ...job, match }] : [];
  });

  res.status(200).json({
    status: 200,
    message: "Matches fetched",
    jobs: pageOfJobs,
    page,
    limit,
    total: ranked.length,
    totalPages: Math.ceil(ranked.length / limit),
  });
}

// Values the frontend can offer in its filter dropdowns, with how many jobs each has
export async function getJobFilters(req: Request, res: Response) {
  const parsed = catalogueSchema.safeParse(req.query);
  if (!parsed.success) return sendError(res, 400, "Invalid catalogue filters");
  const count = (field: string, top?: number) => [
    { $unwind: `$${field}` },
    ...(field === "countries" && parsed.data.region
      ? [{ $match: { countries: { $in: UK_EU } } }]
      : []),
    { $group: { _id: `$${field}`, count: { $sum: 1 } } },
    { $sort: { count: -1 as const, _id: 1 as const } },
    ...(top ? [{ $limit: top }] : []),
    { $project: { _id: 0, value: "$_id", count: 1 } },
  ];

  const filter: Record<string, unknown> = catalogueFilter({
    ...parsed.data,
    field: parsed.data.field ?? req.user?.searchFocus,
  });
  if (req.user?.id) {
    const hidden = await hiddenJobIds(req.user.id);
    if (hidden.length) filter._id = { $nin: hidden.map((id) => new Types.ObjectId(id)) };
  }
  const [facets] = await JobModel.aggregate([
    { $match: filter },
    {
      $facet: {
        countries: count("countries"),
        topics: count("topics"),
        departments: count("departments", 100),
        workplace: count("workplace"),
        seniority: count("seniority"),
        companies: [
          { $group: { _id: "$companyId", count: { $sum: 1 } } },
          { $lookup: { from: "companies", localField: "_id", foreignField: "_id", as: "c" } },
          { $unwind: "$c" },
          {
            $project: {
              _id: 0,
              value: "$c.boardToken",
              name: "$c.name",
              sponsorsVisa: "$c.sponsorsVisa",
              count: 1,
            },
          },
          { $sort: { name: 1 } },
        ],
      },
    },
  ]);

  res.status(200).json({
    status: 200,
    message: "Filters fetched",
    filters: {
      ...facets,
      routes: Object.entries(SPONSOR_ROUTES).map(([value, name]) => ({ value, name })),
      sorts: SORTS,
    },
  });
}

export async function getJob(req: Request, res: Response) {
  const id = String(req.params.id);
  if (!isValidObjectId(id)) return sendError(res, 400, "Invalid job id");

  const job = await JobModel.findById(id)
    .select("-lastSeenAt -descriptionHash -__v")
    .populate("companyId", `${COMPANY_FIELDS} description sponsorRegisterName sponsorRoutes`)
    .lean();
  if (!job) return sendError(res, 404, "Job not found");

  res.status(200).json({ status: 200, message: "Job fetched", job: withCompany(job) });
}
