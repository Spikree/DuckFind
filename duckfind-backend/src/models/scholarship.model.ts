import { model, Schema, type InferSchemaType } from "mongoose";

export const STUDY_LEVELS = ["bachelors", "masters", "phd"] as const;
export const FUNDING_TYPES = ["full", "partial"] as const;
// An empty subject list alone gives no guarantee about eligibility.
export const SUBJECT_AREAS = [
  "Agriculture & Environment",
  "Arts & Humanities",
  "Business & Economics",
  "Computer Science",
  "Education",
  "Engineering",
  "Law",
  "Mathematics",
  "Medicine & Health",
  "Natural Sciences",
  "Public Policy & Development",
  "Social Sciences",
] as const;

// MongoDB collection loaded from data/scholarships.json by `npm run seed:scholarships`
// (src/scripts/seedScholarships.ts). The seed script creates the indexes, so autoIndex is off.
const scholarshipSchema = new Schema(
  {
    slug: { type: String, required: true },
    name: { type: String, required: true },
    provider: { type: String, required: true },
    levels: [{ type: String, enum: STUDY_LEVELS }],
    // Where the scholar studies: a country, a region like "Europe", or "Anywhere"
    studyIn: [String],
    subjects: [{ type: String, enum: SUBJECT_AREAS }],
    anySubject: { type: Boolean, default: false },
    // Whether UK citizens can apply
    ukNationals: Boolean,
    funding: { type: String, enum: FUNDING_TYPES },
    amount: String,
    eligibility: String,
    // Plain text, since dates move every year: when it usually closes, and the latest date we know
    deadline: String,
    description: String,
    // The scholarship's official page
    url: String,
    tags: [String],
    updatedAt: Date,
  },
  { collection: "scholarships", autoIndex: false },
);

scholarshipSchema.index({ slug: 1 }, { unique: true });
// Backs the API's `keywords` search; the name counts most, then tags, provider and subjects
scholarshipSchema.index(
  {
    name: "text",
    tags: "text",
    provider: "text",
    subjects: "text",
    studyIn: "text",
    eligibility: "text",
    description: "text",
    amount: "text",
  },
  {
    name: "scholarships_text",
    weights: { name: 10, tags: 5, provider: 4, subjects: 4, studyIn: 3, eligibility: 2 },
    default_language: "english",
  },
);

export type Scholarship = InferSchemaType<typeof scholarshipSchema>;

export const ScholarshipModel = model("Scholarship", scholarshipSchema);
