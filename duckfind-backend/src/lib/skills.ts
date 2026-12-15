// The skills users can pick from. Edit freely: the DB stores plain text, so no migration is needed.
export const SKILLS = [
  "JavaScript",
  "TypeScript",
  "Python",
  "Java",
  "C",
  "C++",
  "C#",
  "Go",
  "Rust",
  "Kotlin",
  "Swift",
  "PHP",
  "HTML",
  "CSS",
  "React",
  "Angular",
  "Vue",
  "Next.js",
  "Node.js",
  "Express",
  "Django",
  "Flask",
  "Spring",
  "SQL",
  "PostgreSQL",
  "MongoDB",
  "Git",
  "Docker",
  "Kubernetes",
  "AWS",
  "Azure",
  "Google Cloud",
  "Linux",
  "Machine Learning",
  "Data Science",
  "UI/UX Design",
  "Figma",
  "Data Analysis",
  "Power BI",
  "Tableau",
  "Excel",
  "Data Engineering",
  "Bioinformatics",
  "Microbiology",
  "Oncology",
  "Cancer Biology",
  "Genomics",
  "Clinical Research",
  "Immunology",
  "Molecular Biology",
  "Biostatistics",
  "Clinical Trials",
  "Flow Cytometry",
  "Microscopy",
  "Precision Oncology",
  "Translational Research",
  "Drug Development",
  "Science Communication",
  "Biotechnology",
] as const;

const skillsByLowercase = new Map<string, (typeof SKILLS)[number]>(
  SKILLS.map((skill) => [skill.toLowerCase(), skill]),
);

// Case-insensitive lookup; returns the canonical spelling, or undefined if it isn't in the list
export const findSkill = (input: string) => skillsByLowercase.get(input.trim().toLowerCase());

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// "C++" or "Node.js" need their own word boundaries, so \b on its own won't do
const plainPattern = (skill: string) =>
  new RegExp(`(^|[^a-z0-9+#.])${escapeRegex(skill)}(?=$|[^a-z0-9+#])`, "i");

// Some skills are also everyday words ("go", "swift", "express") or show up in internship titles
// ("Spring 2027 Intern"). These only count when capitalised mid-sentence ("We use Go and Rust"),
// on their own in a list ("• Go"), or written in a way that can only mean the technology.
function capitalisedWord(word: string, notBefore = "") {
  // Keep these patterns usable in both JavaScript and MongoDB's regex engine.
  const midSentence = new RegExp(`(?:[^.!?:•*\\s][ \\t]+|[(,/])\\b${word}\\b(?![-'’]${notBefore})`);
  const listed = new RegExp(`(?:^|[•*])\\s*${word}\\s*(?:[,/(]|$)`, "m");
  const role = new RegExp(`^\\s*${word}\\s+(?:Developer|Engineer|Programmer)\\b`, "im");
  return [midSentence, listed, role];
}

const TRICKY_SKILLS: Partial<Record<(typeof SKILLS)[number], RegExp[]>> = {
  // Not "Series C", "Grade C", "C-suite", "C++" or "C#"
  C: [
    /(?<![\p{L}\p{N}+#.-]|Series |Class |Grade |Level |Tier |Type |Plan |Part |Section |Vitamin )C(?![\p{L}\p{N}+#-]|\.\w)/u,
  ],
  Go: [/\bgolang\b/i, ...capitalisedWord("Go", "|\\s+[Tt]o\\s+[Mm]arket")],
  Rust: capitalisedWord("Rust"),
  Swift: [/\bswiftui\b/i, ...capitalisedWord("Swift")],
  Express: [/\bexpress\.?js\b/i, ...capitalisedWord("Express", "| Entry| interest")],
  Spring: [
    /\bspring\s+(boot|framework|mvc|cloud|data|security)\b/i,
    ...capitalisedWord(
      "Spring",
      "|\\s+(20\\d\\d|term|week|internship|intern|insight|semester|cohort|programme|program|placement|start|intake|break)",
    ),
  ],
};

// The same aliases must enter the full-text candidate pool before skill checks.
export function skillAliases(skill: string): string[] {
  switch (skill) {
    case "Go":
      return ["golang"];
    case "Swift":
      return ["swiftui"];
    case "Express":
      return ["expressjs"];
    default:
      return [];
  }
}

export function ambiguousSkillPatterns(term: string) {
  const skill = findSkill(term);
  return skill ? TRICKY_SKILLS[skill] : undefined;
}

const skillMatchers = SKILLS.map((skill) => ({
  skill,
  patterns: TRICKY_SKILLS[skill] ?? [plainPattern(skill)],
}));

// The skills from the list that a piece of text mentions, e.g. a CV or a job description.
// Pass the text with its original capitals: some skills depend on them.
export const findSkillsIn = (text: string): string[] =>
  skillMatchers
    .filter(({ patterns }) => patterns.some((pattern) => pattern.test(text)))
    .map(({ skill }) => skill);
