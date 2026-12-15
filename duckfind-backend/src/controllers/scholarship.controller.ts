import type { Request, Response } from "express";
import { z } from "zod";
import { booleanFlag, enumList, exactly, pagination, text } from "../lib/query.js";
import { keywordFilter, parseKeywords, searchPage } from "../lib/search.js";
import { studyLocations } from "../lib/studyLocations.js";
import { sendError } from "../lib/utils.js";
import {
  FUNDING_TYPES,
  ScholarshipModel,
  STUDY_LEVELS,
  SUBJECT_AREAS,
} from "../models/scholarship.model.js";

const SORTS = ["name", "relevance"] as const;

const listScholarshipsSchema = z.object({
  keywords: text("keywords", 200),
  level: enumList("level", STUDY_LEVELS),
  // One country or region, e.g. "united kingdom" or "europe"
  country: text("country"),
  subject: z
    .enum(SUBJECT_AREAS, { error: `subject must be one of: ${SUBJECT_AREAS.join(", ")}` })
    .optional(),
  funding: z
    .enum(FUNDING_TYPES, { error: `funding must be one of: ${FUNDING_TYPES.join(", ")}` })
    .optional(),
  // Only ones UK citizens can (true) or can't (false) apply for
  uk: booleanFlag("uk"),
  sort: z.enum(SORTS, { error: `sort must be one of: ${SORTS.join(", ")}` }).optional(),
  ...pagination,
});

export async function listScholarships(req: Request, res: Response) {
  const parsed = listScholarshipsSchema.safeParse(req.query);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message ?? "Invalid query");
  }

  const query = parsed.data;
  const { page, limit } = query;
  const { terms, levels } = parseKeywords(query.keywords ?? "", true);
  if (query.keywords && !terms.length && !levels.length)
    return sendError(res, 400, "Enter a search term");
  const filter: Record<string, unknown> = keywordFilter(terms, [
    "name",
    "tags",
    "provider",
    "subjects",
    "studyIn",
    "eligibility",
    "description",
    "amount",
  ]);
  // A typed level narrows the selected levels. Disjoint selections have no matches.
  const selected = query.level ?? [];
  if (selected.length && levels.length) {
    filter.levels = { $in: selected.filter((level) => levels.includes(level)) };
  } else if (selected.length || levels.length) {
    filter.levels = { $in: selected.length ? selected : levels };
  }
  if (query.country) filter.studyIn = { $in: studyLocations(query.country).map(exactly) };
  if (query.subject) filter.$or = [{ subjects: query.subject }, { anySubject: true }];
  if (query.funding) filter.funding = query.funding;
  if (query.uk) filter.ukNationals = query.uk === "true";

  // Relevance needs a keywords search to rank by
  const sortBy = query.sort ?? (query.keywords ? "relevance" : "name");
  if (sortBy === "relevance" && !query.keywords) {
    return sendError(res, 400, "sort=relevance needs keywords");
  }
  const byRelevance = sortBy === "relevance" && terms.length > 0;
  const find = ScholarshipModel.aggregate(
    searchPage(
      filter,
      query,
      byRelevance ? undefined : { name: 1, _id: 1 },
      terms,
      "name",
      "description",
    ),
  );
  if (!filter.$text) find.collation({ locale: "en" });
  const [{ items: scholarships, total }] = await find;

  res.status(200).json({
    status: 200,
    message: "Scholarships fetched",
    scholarships,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  });
}

// Values the frontend can offer in its filters, with how many scholarships each has
export async function getScholarshipFilters(_req: Request, res: Response) {
  const count = (field: string) => [
    { $unwind: `$${field}` },
    { $group: { _id: `$${field}`, count: { $sum: 1 } } },
    { $sort: { count: -1 as const, _id: 1 as const } },
    { $project: { _id: 0, value: "$_id", count: 1 } },
  ];

  const [facets] = await ScholarshipModel.aggregate([
    {
      $facet: {
        total: [{ $count: "count" }],
        levels: count("levels"),
        locations: [{ $project: { _id: 0, studyIn: 1 } }],
        subjects: count("subjects"),
        unrestricted: [{ $match: { anySubject: true } }, { $count: "count" }],
        funding: count("funding"),
        ukNationals: [{ $match: { ukNationals: true } }, { $count: "count" }],
      },
    },
  ]);

  // Count each award once even when it lists both a region and a country in it.
  const locations: string[][] = facets.locations.map((row: { studyIn: string[] }) => row.studyIn);
  const countries = [...new Set(locations.flat())].map((value) => {
    const places = new Set(studyLocations(value));
    return {
      value,
      count: locations.filter((row) => row.some((place) => places.has(place))).length,
    };
  });
  const subjects = SUBJECT_AREAS.map((value) => ({
    value,
    count:
      (facets.subjects.find((s: { value: string }) => s.value === value)?.count ?? 0) +
      (facets.unrestricted[0]?.count ?? 0),
  }));
  res.status(200).json({
    status: 200,
    message: "Filters fetched",
    filters: {
      total: facets.total[0]?.count ?? 0,
      levels: facets.levels,
      countries,
      subjects,
      funding: facets.funding,
      ukNationals: facets.ukNationals[0]?.count ?? 0,
      sorts: SORTS,
    },
  });
}
