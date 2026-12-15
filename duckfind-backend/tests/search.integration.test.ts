import { randomUUID } from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getJob, getJobFilters, listJobs, listMatches } from "../src/controllers/jobListing.controller.js";
import {
  getScholarshipFilters,
  listScholarships,
} from "../src/controllers/scholarship.controller.js";
import { loadScholarships } from "../src/lib/scholarshipData.js";
import { CompanyModel } from "../src/models/company.model.js";
import { JobModel } from "../src/models/job.model.js";
import { ScholarshipModel } from "../src/models/scholarship.model.js";

// Only the profile and hidden-id reads are stubbed. All search operations use MongoDB.
const hidden: { jobId: string }[] = [];
vi.mock("../src/lib/env.js", () => ({ env: {} }));
vi.mock("../src/lib/db.js", () => ({
  db: {
    select: (fields: { status?: unknown }) => ({
      from: () => ({
        where: () =>
          fields.status ? [{ status: "expected", graduationDate: "2027-06-01" }] : hidden,
      }),
    }),
  },
}));

const uri = process.env.TEST_MONGO_URI;
const dbName = "duckfind_test_" + randomUUID().replaceAll("-", "");
const app = express();
app.use((req, _res, next) => {
  Object.assign(req, { user: { id: "student", searchFocus: req.header("x-test-focus"), skills: ["Python"], resumeKeywords: ["Python"] } });
  next();
});
app.get("/jobs", listJobs);
app.get("/matches", listMatches);
app.get("/jobs/:id", getJob);
app.get("/job-filters", getJobFilters);
app.get("/scholarships", listScholarships);
app.get("/filters", getScholarshipFilters);

describe.skipIf(!uri)("MongoDB search endpoints", () => {
  beforeAll(async () => {
    await mongoose.connect(uri!, { dbName });
    await ScholarshipModel.createIndexes();
    await ScholarshipModel.insertMany(await loadScholarships());
    await JobModel.collection.createIndex(
      { title: "text", descriptionText: "text" },
      { weights: { title: 10, descriptionText: 1 } },
    );
    const company = await CompanyModel.create({ name: "Example", boardToken: "example" });
    const jobs = [
      { title: "Data Analyst", descriptionText: "C++" },
      { title: "Data Platform Analyst", descriptionText: "C#" },
      { title: "Designer", descriptionText: "Data analyst and C programming" },
      { title: "Data Engineer", descriptionText: "Series C company" },
      { title: "Analyst", descriptionText: "Research" },
      { title: "Go-to-Market Manager" },
      { title: "Golang Developer" },
      { title: "Expired Python", fields: ["computing"], closingDate: new Date(0), countries: ["Expired"] },
      { title: "Retired Python", fields: ["life"], stale: true, countries: ["Inactive"] },
      {
        kind: "phd",
        title: "Doktorand inom mikrobiologi",
        topics: ["Microbiology"],
        lifePriority: 0,
        fields: ["life"],
        source: "Arbetsförmedlingen",
        countries: ["Sweden"],
        sponsorship: "unknown",
      },
      {
        kind: "phd",
        title: "PhD in machine learning for cancer genomics",
        topics: ["Cancer & oncology"],
        fields: ["life", "computing"],
        countries: ["United Kingdom"],
        sponsorship: "conditional",
      },
      { kind: "phd", title: "PhD in biology", fields: ["life"], countries: ["Canada"] },
      {
        kind: "phd",
        title: "Duplicate",
        fields: ["life"],
        countries: ["Sweden"],
        duplicateOf: company._id,
      },
      { title: "Closing today", closingDate: new Date(new Date().setUTCHours(0, 0, 0, 0)) },
      ...Array.from({ length: 301 }, (_, i) => ({
        title: "Senior Python Developer " + i,
        seniority: "senior",
      })),
      { title: "Summer Intern", descriptionText: "We use Python", seniority: "intern", fields: ["life"] },
    ];
    await JobModel.insertMany(
      jobs.map((job, i) => ({ ...job, companyId: company._id, greenhouseId: i })),
    );
  });
  afterAll(async () => {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  async function search(path: string, query: Record<string, string>) {
    return (await request(app).get(path).query(query).expect(200)).body;
  }

  it("keeps jobs through their closing day and excludes past dates from filters and search", async () => {
    expect((await search("/jobs", { q: "Closing today" })).total).toBe(1);
    expect((await search("/jobs", { keywords: "Expired" })).total).toBe(0);
    expect((await search("/job-filters", {})).filters.countries).toEqual([]);
  });

  it("keeps archived records searchable and out of active counts and matches", async () => {
    const all = await search("/jobs", { view: "archive" });
    expect(all.total).toBe(2);
    expect(all.jobs.map((j: { title: string }) => j.title).sort()).toEqual(["Expired Python", "Retired Python"]);
    const stale = await search("/jobs", { view: "archive", field: "life", keywords: "Python" });
    expect(stale.total).toBe(1);
    expect(stale.jobs[0].stale).toBe(true);
    expect((await search("/jobs/" + stale.jobs[0]._id, {})).job.stale).toBe(true);
    expect((await search("/job-filters", { view: "archive" })).filters.countries).toHaveLength(2);
    expect((await search("/jobs", { view: "archive", q: "Closing today" })).total).toBe(0);
    await request(app).get("/jobs?view=everything").expect(400);
  });

  it("defaults lists, filters and skills/CV matches to the signed-in field", async () => {
    async function as(field: string, path: string) {
      return (await request(app).get(path).set("x-test-focus", field).expect(200)).body;
    }
    expect((await as("computing", "/jobs?kind=phd")).total).toBe(1);
    expect((await as("life", "/jobs?kind=phd")).total).toBe(3);
    expect((await as("computing", "/job-filters?kind=phd")).filters.countries).toEqual([
      { value: "United Kingdom", count: 1 },
    ]);
    expect((await as("life", "/jobs?view=archive")).jobs[0].title).toBe("Retired Python");
    expect((await as("computing", "/jobs?view=archive")).jobs[0].title).toBe("Expired Python");
    expect((await as("life", "/jobs?field=any&view=archive")).total).toBe(2);
    for (const from of ["skills", "cv"]) {
      expect((await as("life", "/matches?from=" + from)).total).toBe(1);
      expect((await as("computing", "/matches?from=" + from)).total).toBe(0);
    }
  });

  it("separates PhDs and jobs, supports overlapping fields and English searches of Swedish titles", async () => {
    const base = { region: "uk-eu", kind: "phd", field: "life" };
    const results = await search("/jobs", { ...base, sort: "shortlist" });
    expect(results.total).toBe(2);
    expect((await search("/jobs", { ...base, early: "true" })).total).toBe(2);
    expect(results.jobs[0].sponsorship).toBe("conditional");
    expect((await search("/jobs", { ...base, field: "computing" })).total).toBe(1);
    expect((await search("/jobs", { ...base, keywords: "microbiology" })).total).toBe(1);
    expect((await search("/jobs", { ...base, country: "Canada" })).total).toBe(0);
    expect((await search("/jobs", { ...base, sponsorship: "offered" })).total).toBe(0);
    expect((await search("/jobs", { keywords: "Doktorand" })).total).toBe(0);
    expect((await search("/job-filters", base)).filters.companies[0].count).toBe(2);
  });

  it("offers topics from active regional opportunities and matches a complete topic", async () => {
    const query = { field: "life", region: "uk-eu", kind: "phd" };
    const facets = await search("/job-filters", query);
    expect(facets.filters.topics).toEqual([
      { value: "Cancer & oncology", count: 1 },
      { value: "Microbiology", count: 1 },
    ]);
    const result = await search("/jobs", { ...query, topic: "Cancer & oncology" });
    expect(result.total).toBe(1);
    expect(result.jobs[0].topics).toEqual(["Cancer & oncology"]);
    expect((await search("/jobs", { ...query, topic: ".*" })).total).toBe(0);
  });

  it("requires every term, promotes phrases and handles explicit quotes", async () => {
    const data = await search("/jobs", { keywords: "data analyst", limit: "2" });
    expect(data.total).toBe(3);
    expect(data.totalPages).toBe(2);
    expect(data.jobs.map((job: { title: string }) => job.title)).toEqual([
      "Data Analyst",
      "Designer",
    ]);
    expect(data.jobs[0].company.name).toBe("Example");
    expect(data.jobs[0]).not.toHaveProperty("descriptionText");
    expect((await search("/jobs", { keywords: '"data analyst"' })).total).toBe(2);
    expect((await search("/jobs", { keywords: "cancer research", sort: "title" })).total).toBe(0);
  });

  it("distinguishes languages in the original text", async () => {
    for (const [keywords, title] of Object.entries({
      "C++": "Data Analyst",
      "C#": "Data Platform Analyst",
      C: "Designer",
      Go: "Golang Developer",
    })) {
      const data = await search("/jobs", { keywords });
      expect(data.total).toBe(1);
      expect(data.jobs[0].title).toBe(title);
    }
  });

  it("scores strong student matches beyond the first 300 candidates", async () => {
    for (const from of ["skills", "cv"]) {
      const results = await search("/matches", { from });
      expect(results.total).toBe(302);
      expect(results.jobs[0]).toMatchObject({
        title: "Summer Intern",
        match: { levelFit: true, matched: ["Python"] },
      });
    }
  });

  it("refills a page when a hidden job shifts the next result", async () => {
    for (const path of ["/jobs", "/matches"]) {
      const initial = await search(path, { limit: "22" });
      hidden.push({ jobId: initial.jobs[0]._id });
      try {
        const first = await search(path, {});
        const second = await search(path, { page: "2" });
        expect(first.total).toBe(initial.total - 1);
        expect(first.jobs[19]._id).toBe(initial.jobs[20]._id);
        expect(second.jobs[0]._id).toBe(initial.jobs[21]._id);
      } finally {
        hidden.length = 0;
      }
    }
  });

  it("matches study level independently of wording and keeps topic constraints", async () => {
    const a = await search("/scholarships", { keywords: "PhD", limit: "100" });
    const b = await search("/scholarships", { level: "phd", limit: "100" });
    expect(a.scholarships).toEqual(b.scholarships);
    expect(a.scholarships).toContainEqual(
      expect.objectContaining({ slug: "gates-cambridge-scholarship" }),
    );
    expect((await search("/scholarships", { keywords: "PhD", level: "masters" })).total).toBe(0);
    expect((await search("/scholarships", { keywords: "unlistedtopic PhD" })).total).toBe(0);
    expect(
      (await search("/scholarships", { keywords: "unlistedtopic research", level: "phd" })).total,
    ).toBe(0);
  });

  it("applies subject and region rules consistently to counts and results", async () => {
    const { filters } = await search("/filters", {});
    for (const [param, field] of [
      ["subject", "subjects"],
      ["country", "countries"],
    ] as const) {
      for (const { value, count } of filters[field]) {
        const result = await search("/scholarships", { [param]: value });
        expect(result.total).toBe(count);
      }
    }
    const medicine = await search("/scholarships", {
      level: "phd",
      subject: "Medicine & Health",
      limit: "100",
    });
    expect(medicine.total).toBeGreaterThan(0);
    for (const award of medicine.scholarships) {
      expect(award.subjects.includes("Medicine & Health") || award.anySubject).toBe(true);
    }
    for (const country of ["Germany", "Europe"]) {
      const data = await search("/scholarships", { level: "phd", country, limit: "100" });
      expect(data.scholarships.map((s: { slug: string }) => s.slug)).toEqual(
        expect.arrayContaining([
          "msca-doctoral-networks",
          "daad-doctoral-research-grants",
          "google-phd-fellowship",
        ]),
      );
    }
  });
});
