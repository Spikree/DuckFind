// Loads data/scholarships.json into MongoDB: `npm run seed:scholarships`.
// The file is the source of truth, so scholarships taken out of it are deleted.
import mongoose from "mongoose";
import { connectMongo } from "../lib/mongo.js";
import { loadScholarships } from "../lib/scholarshipData.js";
import { ScholarshipModel } from "../models/scholarship.model.js";

const scholarships = await loadScholarships();
await connectMongo();

try {
  await ScholarshipModel.createIndexes();

  const now = new Date();
  await ScholarshipModel.bulkWrite(
    scholarships.map((scholarship) => ({
      updateOne: {
        filter: { slug: scholarship.slug },
        update: { $set: { ...scholarship, updatedAt: now } },
        upsert: true,
      },
    })),
  );
  const removed = await ScholarshipModel.deleteMany({
    slug: { $nin: scholarships.map((scholarship) => scholarship.slug) },
  });

  console.log(
    `Saved ${scholarships.length} scholarships` +
      (removed.deletedCount ? `, removed ${removed.deletedCount} no longer in the file` : ""),
  );
} finally {
  await mongoose.disconnect();
}
