# duckfind-backend

Express and TypeScript serve the stored catalogue from MongoDB. User accounts and tracking use Drizzle and PostgreSQL.

## Setup

```sh
npm install
cp .env.example .env
npm run db:up        # starts PostgreSQL and MongoDB
npm run db:migrate   # includes the per-account search focus
npm run scrape:setup # once for a new installation with Python 3.11+
npm run dev          # http://localhost:3000/
```

## Scripts

| Script                            | What it does                                       |
| --------------------------------- | -------------------------------------------------- |
| `npm run dev`                     | Run with reload on change (tsx)                    |
| `npm run build` / `npm start`     | Compile to `dist/` and run it                      |
| `npm test`                        | Vitest + supertest                                 |
| `npm run typecheck`               | Type-check everything, including tests             |
| `npm run lint` / `npm run format` | ESLint / Prettier                                  |
| `npm run db:up` / `db:down`       | Start / stop the local databases          |
| `npm run db:generate`             | Create a SQL migration in `drizzle/` from schema   |
| `npm run db:migrate`              | Apply pending migrations                           |
| `npm run db:push`                 | Sync schema straight to the DB (quick prototyping) |
| `npm run db:studio`               | Open Drizzle Studio                                |
| `npm run seed:scholarships`       | Load `data/scholarships.json` into MongoDB         |
| `npm run check:scholarships`      | Check the official links and save a local report  |

## Layout

```
src/
  index.ts       Express app entry
  routes/
  controllers/
  models/        Drizzle table definitions (drizzle-kit reads this folder)
  middleware/
  types/
  lib/
```

## Automatic collection

Starting the backend starts the local collection check. It repeats every ten minutes while
the backend is running, so a sleeping Mac catches up after waking. Each successful source
is due again after `SCRAPE_INTERVAL_HOURS` (default 24). Failures retry after an hour or
the configured interval if shorter. Browsing only reads stored listings. Signed-in users
also have a refresh button in the header, which starts a full run of every source
(`POST /api/collection`). Only one run happens at a time. Set `COLLECTION_ENABLED=false`
to disable automatic checks and the button.

The collector uses a local macOS or Linux file lock across backend restarts. Per-source
timestamps and regional counts are recorded atomically in `scraper/data/last-collection.json`.
Keep that directory private. The following commands are optional maintenance tools.

```sh
npm run collect -- --due                # check the same schedule as the backend
npm run collect -- --source academic    # force one source
npm run collect -- --source greenhouse --discover
npm run assess                          # recompute labels offline
npm run refresh:locations               # recompute Greenhouse countries offline
```

- The scraper and API use the same 28-country list in `src/lib/uk-eu.json`.
  [SmartRecruiters](https://developers.smartrecruiters.com/reference/v1listpostings) checks
  Eurofins, AbbVie, PSI CRO, Ergomed, Devoteam, Playtech and Evolution per country. It checks
  titles on every page, then retrieves up to twelve uncached matching descriptions per board
  and country per pass. Listings without evidence keep sponsorship unknown. A failed country
  cannot retire stored listings. Two complete passes must miss a vacancy to retire it.
- [Still Open](https://stillopen.org/dataset-positions) provides academic metadata filtered
  by region, status and deadline. The adapted data are shared under
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) for noncommercial use.
  Coverage varies by discipline and country. Vacancy links lead to the original adverts.
- Leeds, Surrey and LSHTM supply UK vacancy feeds. Surrey also has a studentship feed.
- Greenhouse checks every job and the expected total before writing. A missing listing is
  retired after two complete snapshots. A board closure requires two matching API errors.
  The UK employer register is a separate signal. A failed register download preserves stored flags.
- [Southampton](https://jobs.soton.ac.uk/RSS/) and [Nottingham](https://jobs.nottingham.ac.uk/RSS/)
  supply general vacancy and studentship feeds. [Arbetsförmedlingen JobSearch](https://data.jobtechdev.se/dataservice/jobsearch/)
  supplies selected Swedish search results, capped at 200 per query. These feeds are partial.
  Absence alone cannot close an opportunity. Known closing dates are respected at query time.
  A missing date may require manual verification on the original site.
- Source IDs preserve tracker links. Repeated university references are merged on import.
  The collector also groups repeated application links and reposts with the same employer,
  title, location and type when their descriptions are at least 80% alike, or when one has
  no description yet. Same-title openings with different descriptions (different teams)
  stay distinct. Hidden copies keep their IDs, so saved items still open.
  A title naming a laboratory is a life-science role. Only technical analyst titles
  (business, systems, data, BI, security and similar) count as computing; finance, risk
  and operations analysts stay out of both feeds. Closed listings are retained. Each search checks the closing date in UTC
  and the source withdrawal flag, so no scheduled cleanup or deletion is necessary.

Each account can select its own field at sign-up or in Profile. Home, Jobs, PhDs, filters,
and the three shortlist views respect that choice. Jobs and PhDs each have an Archive view.
Tracked items remain available after closing, and a reopened opportunity keeps its ID.

**Adding companies:** add `{ "token": "<board token>" }` to `scraper/seeds.json`; the token is the
last part of `https://job-boards.greenhouse.io/<token>`. New boards are also discovered from Common
Crawl when its index is reachable. For an employer with broken custom links, confirm its
Greenhouse application form works, then set `"useGreenhouseForm": true` in the seed entry.

**Sponsor matching:** names are compared after dropping case, punctuation and suffixes like
"Ltd"/"Limited"/"UK". When the register uses a different legal name (e.g. Deliveroo is
"Roofoods Ltd"), add it as `"sponsorAliases": ["Roofoods Ltd t/a Deliveroo"]`. Each run logs how
many companies weren't found on the register.

## Scholarships

`data/scholarships.json` holds ~100 bachelor's, master's and PhD scholarships (UK and major
international ones), collected by hand from each scholarship's official page. To add or fix one,
edit the file and run:

```sh
npm run check:scholarships  # needs the scraper environment
npm run seed:scholarships   # validates the file, then loads it into MongoDB's `scholarships`
```

Inspect `scraper/data/scholarship-links.json` for redirects and results. Missing pages fail
the check. A timeout or a bot challenge needs manual review. Add `-- --strict` to fail on
these too. The check never changes the data. Confirm deadlines and eligibility with the provider.

The seed script rejects empty imports and removes entries no longer in the file. Set `anySubject: true` only
when the award explicitly accepts every subject. Leave `subjects` empty and omit `anySubject`
when restrictions are unclear. Such awards appear in general searches and are left out when a
subject is selected. `studyIn: ["Anywhere"]` matches every country. Update the region mapping
in `src/lib/studyLocations.ts` when adding new study destinations.

## Search checks

Run `npm run seed:scholarships` and `npm run refresh:locations` after upgrading an existing
database to apply the subject metadata and recompute location flags. The latter needs the
scraper environment installed by `npm run scrape:setup`.

```sh
npm test
TEST_MONGO_URI=mongodb://127.0.0.1:27017 scraper/.venv/bin/python -m unittest discover -s scraper
TEST_MONGO_URI=mongodb://127.0.0.1:27017 npm test
```

The last command includes the API integration tests. They create and remove a randomly named
database on the supplied test server and stub the SQL profile and hidden-job lookups.
