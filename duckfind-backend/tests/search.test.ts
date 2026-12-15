import { describe, expect, it } from "vitest";
import { scoreJob } from "../src/lib/matching.js";
import { loadScholarships } from "../src/lib/scholarshipData.js";
import { parseKeywords } from "../src/lib/search.js";
import { studyLocations } from "../src/lib/studyLocations.js";

describe("search terms", () => {
  it("keeps meaningful terms, skill punctuation and quoted phrases", () => {
    expect(parseKeywords('C++ and C# with Node.js for "data science"').terms).toEqual([
      "C++",
      "C#",
      "Node.js",
      "data science",
    ]);
    expect(parseKeywords("women in STEM").terms).toEqual(["women", "STEM"]);
    expect(parseKeywords("PhD engineer").terms).toEqual(["PhD", "engineer"]);
  });

  it("extracts study levels without losing other terms", () => {
    for (const level of ["phd", "Ph.D.", "doctoral", "Doctorate"]) {
      expect(parseKeywords(level + " in microbiology", true)).toEqual({
        levels: ["phd"],
        terms: ["microbiology"],
      });
    }
    expect(parseKeywords("Bachelor’s and Master's", true).levels).toEqual(["bachelors", "masters"]);
  });

  it("uses the same skill boundaries in titles and descriptions", () => {
    for (const [skill, title] of [
      ["C", "C++ Engineer"],
      ["C", "C# Developer"],
      ["Spring", "Spring 2027 Intern"],
      ["Go", "Go-to-Market Manager"],
    ] as const) {
      expect(scoreJob({ title }, { skills: [skill], words: [], levels: [] }, 1)).toBeNull();
    }
    expect(
      scoreJob({ title: "Go Developer" }, { skills: ["Go"], words: [], levels: [] }, 1)?.matched,
    ).toEqual(["Go"]);
  });
});

describe("scholarship eligibility", () => {
  it("includes regional awards in country searches and country awards in regions", () => {
    expect(studyLocations("GERMANY")).toContain("Europe");
    expect(studyLocations("europe")).toEqual(
      expect.arrayContaining(["Germany", "United Kingdom", "Anywhere"]),
    );
    expect(studyLocations("Germany")).not.toContain("France");
    expect(studyLocations("U.K.")).toEqual(studyLocations("United Kingdom"));
    expect(studyLocations("Canada")).toContain("Americas");
    expect(studyLocations("Australia")).toContain("Asia-Pacific");
  });

  it("distinguishes unknown or restricted eligibility from explicitly open awards", async () => {
    const awards = await loadScholarships();
    const bySlug = (slug: string) => awards.find((s) => s.slug === slug);
    expect(bySlug("konrad-adenauer-stiftung-scholarships")?.anySubject).toBe(false);
    expect(bySlug("reach-oxford-scholarship")?.anySubject).toBe(false);
    expect(bySlug("edinburgh-doctoral-college-scholarships")?.anySubject).toBe(true);
  });
});
