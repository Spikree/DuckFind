import { z } from "zod";

// Query-string schemas shared by the list endpoints (jobs, scholarships)

export const booleanFlag = (name: string) =>
  z.enum(["true", "false"], { error: `${name} must be true or false` }).optional();

export const text = (name: string, max = 100) =>
  z
    .string({ error: `${name} must be text` })
    .trim()
    .min(1, `${name} can't be empty`)
    .max(max, `${name} must be at most ${max} characters`)
    .optional();

// "a,b,c" -> ["a", "b", "c"]
export const list = (name: string) =>
  z
    .string({ error: `${name} must be a comma-separated list` })
    .transform((value) =>
      value
        .split(",")
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    )
    .optional();

export const enumList = <T extends readonly [string, ...string[]]>(name: string, values: T) =>
  list(name).pipe(
    z.array(z.enum(values, { error: `${name} must be one of: ${values.join(", ")}` })).optional(),
  );

export const pagination = {
  page: z.coerce
    .number({ error: "page must be a number" })
    .int("page must be a whole number")
    .min(1, "page must be 1 or more")
    .default(1),
  limit: z.coerce
    .number({ error: "limit must be a number" })
    .int("limit must be a whole number")
    .min(1, "limit must be 1 or more")
    .max(100, "limit must be at most 100")
    .default(20),
};

export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Case-insensitive exact match, so "engineering" finds "Engineering"
export const exactly = (value: string) => new RegExp(`^${escapeRegex(value)}$`, "i");
