import { describe, expect, it } from "vitest";
import { loadScholarships, scholarshipFileSchema } from "../src/lib/scholarshipData.js";

describe("data/scholarships.json", () => {
  it("passes the checks the seed script runs", async () => {
    const scholarships = await loadScholarships();
    expect(scholarships.length).toBeGreaterThan(0);
  });
});

describe("scholarshipFileSchema", () => {
  const scholarship = {
    slug: "example-scholarship",
    name: "Example Scholarship",
    provider: "Example Trust",
    levels: ["masters"],
    studyIn: ["United Kingdom"],
    subjects: [],
    ukNationals: true,
    funding: "full",
    amount: "Full tuition",
    eligibility: "Anyone",
    deadline: "January",
    description: "An example.",
    url: "https://example.org/scholarship",
    tags: [],
  };

  it("accepts a complete scholarship", () => {
    expect(scholarshipFileSchema.safeParse([scholarship]).success).toBe(true);
  });

  it("rejects empty imports before pruning the catalogue", () => {
    expect(scholarshipFileSchema.safeParse([]).success).toBe(false);
  });

  it("rejects two scholarships with the same slug", () => {
    const result = scholarshipFileSchema.safeParse([scholarship, { ...scholarship }]);
    expect(result.error?.issues[0]?.message).toBe('Duplicate slug "example-scholarship"');
  });

  it("rejects levels and subjects outside the fixed lists", () => {
    expect(scholarshipFileSchema.safeParse([{ ...scholarship, levels: ["mba"] }]).success).toBe(
      false,
    );
    expect(
      scholarshipFileSchema.safeParse([{ ...scholarship, subjects: ["Robotics"] }]).success,
    ).toBe(false);
  });
});
