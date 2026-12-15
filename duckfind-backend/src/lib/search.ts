import type { PipelineStage } from "mongoose";
import { escapeRegex } from "./query.js";
import { ambiguousSkillPatterns } from "./skills.js";

// Ignore connecting words in free text, but keep them inside quoted phrases.
const CONNECTORS = new Set(["a", "an", "and", "at", "for", "in", "of", "on", "the", "to", "with"]);
const LEVELS = new Map([
  ["phd", "phd"],
  ["phds", "phd"],
  ["doctorate", "phd"],
  ["doctoral", "phd"],
  ["master", "masters"],
  ["masters", "masters"],
  ["bachelor", "bachelors"],
  ["bachelors", "bachelors"],
]);

export function parseKeywords(input: string, studyLevels = false) {
  const levels = new Set<string>();
  const terms: string[] = [];
  const tokens = input.match(/"[^"]+"|[\p{L}\p{N}+#.]+(?:['’][\p{L}]+)?/gu) ?? [];
  for (const token of tokens) {
    const value = token.replace(/^"|"$/g, "").trim().replace(/\s+/g, " ").replace(/\.+$/, "");
    if (!/[\p{L}\p{N}]/u.test(value)) continue;
    const key = value.toLowerCase().replace(/[.'’]/g, "");
    const level = studyLevels && LEVELS.get(key);
    if (level) levels.add(level);
    else if (token.startsWith('"') || !CONNECTORS.has(key)) terms.push(value);
  }
  return { levels: [...levels], terms };
}

// MongoDB tokenizes C++, C# and C identically. Check the original field too,
// keeping punctuation and requiring full words, including in quoted phrases.
function pattern(value: string) {
  const literal = escapeRegex(value).replaceAll(" ", "[\\s-]+");
  const plural = /^[a-z]{4,}$/i.test(value) && !/s$/i.test(value) ? "s?" : "";
  const word = "[\\p{L}\\p{N}+#]";
  return `(?<!${word})${literal}${plural}(?!${word})`;
}

// Match local-language titles without changing the original text
// so they can never become supporting evidence for an eligibility label.
const translations = new Map<string, RegExp>([
  ["microbiology", /microbiol[oó]g|mikrobiolog/i],
  ["oncology", /onkolog|oncolog|oncólog/i],
  ["cancer", /cancer(?:genom|forsk|biologi|behandling)|krebsforsch|tumou?r|oncolog|onkolog/i],
  ["genomics", /genomik|genomique|genómic/i],
  ["research", /forskning|forskare|forskarutbildning/i],
  ["software", /mjukvaru|programvaru/i],
  ["engineering", /ingenjör|varuteknik/i],
  ["engineer", /ingenjör/i],
  ["developer", /utvecklare|développeu|entwickler|desarrollador|programista/i],
  ["data", /dataanalytiker|datavetenskap/i],
  ["analyst", /analytiker/i],
  ["computer", /datavetenskap|datalogi/i],
  ["science", /vetenskap|datalogi/i],
  ["machine", /maskininlärning/i],
  ["learning", /maskininlärning/i],
  ["phd", /doktorand|doctorant|promovendus|dottorato|doctorando|doutoramento|doktorant/i],
]);

export function keywordFilter(terms: string[], fields: string[], jobs = false) {
  if (!terms.length) return {};
  // Let the weighted index narrow the candidates. Short terms such as IT may be
  // stop words, and punctuation-only distinctions require the literal check.
  const clauses = [...new Set(terms)].map((term) => ({
    term,
    patterns: jobs ? ambiguousSkillPatterns(term) : undefined,
    translation: jobs ? translations.get(term.toLowerCase()) : undefined,
  }));
  const indexed = clauses
    .filter(
      ({ term, patterns, translation }) =>
        !patterns && !translation && /^[a-z0-9]{3,}$/i.test(term),
    )
    .map(({ term }) => term);
  return {
    ...(indexed.length && { $text: { $search: indexed.join(" ") } }),
    $and: clauses.map(({ term, patterns, translation }) => ({
      $or: [
        ...fields.map((field) => ({
          [field]: patterns ? { $in: patterns } : { $regex: pattern(term), $options: "i" },
        })),
        ...(translation ? fields.map((field) => ({ [field]: translation })) : []),
      ],
    })),
  };
}

// Rank before slicing the page. Exact phrases in titles outrank phrases in
// descriptions, then the weighted index breaks ties within each group.
export function searchPage(
  filter: Record<string, unknown>,
  { page, limit }: { page: number; limit: number },
  sort: Record<string, 1 | -1> | undefined,
  terms: string[],
  title: string,
  description: string,
  exclude: Record<string, 0> = {},
): PipelineStage[] {
  const phrase = pattern(terms.join(" "));
  const contains = (field: string) => ({
    $regexMatch: { input: { $ifNull: [`$${field}`, ""] }, regex: phrase, options: "i" },
  });
  const pipeline: PipelineStage[] = [{ $match: filter }];
  if (!sort) {
    pipeline.push({
      $set: {
        phraseRank: { $cond: [contains(title), 2, { $cond: [contains(description), 1, 0] }] },
        score: filter.$text ? { $meta: "textScore" } : { $literal: 0 },
      },
    });
  }
  // Keep the sort small and derive the count from the same set of results.
  pipeline.push(
    { $project: { __v: 0, ...exclude } },
    {
      $facet: {
        items: [
          { $sort: sort ?? { phraseRank: -1, score: -1, _id: 1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $unset: ["phraseRank", "eligibilityRank", "careerRank", "deadlineRank"] },
        ],
        counts: [{ $count: "total" }],
      },
    },
    { $project: { items: 1, total: { $ifNull: [{ $first: "$counts.total" }, 0] } } },
  );
  return pipeline;
}
