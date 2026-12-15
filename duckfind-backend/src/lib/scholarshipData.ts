import { readFile } from "node:fs/promises";
import { z } from "zod";
import { FUNDING_TYPES, STUDY_LEVELS, SUBJECT_AREAS } from "../models/scholarship.model.js";

// The scholarships, collected by hand from each one's official page. Edit this file, then run
// `npm run seed:scholarships` to load it into MongoDB.
export const SCHOLARSHIPS_FILE = new URL("../../data/scholarships.json", import.meta.url);

const words = z.string().trim().min(1);

const scholarshipEntrySchema = z.strictObject({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "slug must be lowercase words joined by -"),
  name: words,
  provider: words,
  levels: z.array(z.enum(STUDY_LEVELS)).min(1),
  studyIn: z.array(words).min(1),
  // Only set when the award explicitly covers all subjects.
  anySubject: z.boolean().default(false),
  subjects: z.array(z.enum(SUBJECT_AREAS)),
  ukNationals: z.boolean(),
  funding: z.enum(FUNDING_TYPES),
  amount: words,
  eligibility: words,
  deadline: words,
  description: words,
  url: z.url({ protocol: /^https$/, error: "url must be an https link" }),
  tags: z.array(words),
});

export const scholarshipFileSchema = z
  .array(scholarshipEntrySchema)
  .min(1)
  .superRefine((entries, ctx) => {
    const seen = new Set<string>();
    entries.forEach((entry, index) => {
      if (entry.anySubject && entry.subjects.length) {
        ctx.addIssue({
          code: "custom",
          message: "An unrestricted award cannot list specific subjects",
          path: [index, "subjects"],
        });
      }
      if (seen.has(entry.slug)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate slug "${entry.slug}"`,
          path: [index, "slug"],
        });
      }
      seen.add(entry.slug);
    });
  });

export async function loadScholarships(file: URL = SCHOLARSHIPS_FILE) {
  const parsed = scholarshipFileSchema.safeParse(JSON.parse(await readFile(file, "utf8")));
  if (!parsed.success) {
    throw new Error(`${file.pathname} is invalid:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
