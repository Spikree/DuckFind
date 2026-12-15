# DuckFind for two people

Implementation plan · 15 December 2026 · Automatic backend refresh on the Mac

**First release goal** — Let the backend collect due sources automatically while it runs on the owner’s Mac. Browser refresh only reads stored data. Each person gets a private shortlist of UK and EU jobs and PhDs, with a direct application link, a reason for the match and evidence for eligibility and funding. Repeat the run safely with AI switched off.

## Implementation steps

1. Remove the live Greenhouse HTTP route. Run the collector as a separate child process on the backend timer.
2. Save a search focus per account. Separate role-level sponsorship evidence from the UK register.
3. Collect across the United Kingdom and all 27 EU countries using employer boards and academic feeds. Protect against concurrent runs and failed feeds.
4. Connect Jobs, PhDs and the personalised shortlist to the shared catalogue. Keep the existing tracker.
5. Verify against real feeds, isolated accounts and a simulated failure. Document how to run from the laptop.
6. Evaluate optional review batches and additional sources after both users have reviewed the results.

## First release status

The backend checks for due sources at startup and every ten minutes. The default interval
is 24 hours per source. Each employer board on SmartRecruiters is checked across 28 countries.
The academic dataset is filtered for the same region. Coverage depends on published vacancies.
The life sciences view prioritises early-career and doctoral opportunities in cancer research,
microbiology and immunology. Topic filters include clinical research, precision medicine,
biotechnology, laboratory work and science communication. These are shared search rules.
The original CVs stay outside the catalogue.

Each account selects a search focus at registration or in Profile. Home, CV and skills
searches use the saved choice. Jobs and PhDs each have an Archive view for expired and
withdrawn listings. Refreshes reuse source identifiers, hide duplicate links and exact
reposts, and retain saved items and application history when a vacancy closes.

Select **Profile → Search focus** separately in each
account. The personal shortlist and Jobs and PhDs views use that choice. The tracker
supports jobs and PhDs, while Funding remains a separate catalogue.

The remaining sections describe the wider roadmap. Future work includes additional EU
and UK institutes, saved alert imports, per-country personal work rights, individual
funding bookmarks, manual corrections and optional Claude review. No AI or external
notifications run in the current pipeline.

## 1. Make the app useful to both people

Keep the existing accounts. Give each person an editable starting profile and let either person follow additional topics. Collect a shared catalogue once. Rank it independently and keep saved items, dismissals, notes and applications private to each account.

| Starting profile | Jobs | PhDs |
| --- | --- | --- |
| Life sciences | Research assistant, lab or research technician, microbiologist, clinical trials assistant, research associate, biotech and diagnostic roles. Include bioinformatics and clinical data roles when relevant. | Cancer biology, oncology, tumour biology, immunotherapy, cancer genomics, microbiology, infection and microbiome research. Include salaried doctoral posts and funded studentships. |
| Computing and data | Software engineering, development, data engineering, analytics engineering, data, BI, business and systems analysis. Prioritise junior and graduate roles by default. Keep stack and seniority editable. | Computer science, software engineering, systems, databases, data engineering, data science and machine learning. |

Use **My shortlist · Jobs · PhDs · Funding · Tracker**. Keep Funding for the existing scholarships and grants. A general award can help finance a PhD without being an open doctoral project. In My shortlist, show new matches, approaching deadlines, items needing review and explicit conflicts. Explain why each result appears. Add personal bookmarks and tracking to all three opportunity types.

Start with the UK and all 27 EU countries. Offer Switzerland and Norway separately. Track where remote applicants must live. Capture language and qualification requirements, including professional registration. Allow either user to specify qualifications, experience, languages and work rights by country, including any expiry date. Leave missing answers unknown. Both users have Indian citizenship. Neither person's residence, work permission or fee status follows automatically from that fact.

## 2. Fix the two largest gaps first

On 14 December the local snapshot contained 1,994 open jobs tagged UK or EU. No title mentioned cancer, oncology or microbiology. Six listings with the employer sponsor flag explicitly ruled out sponsorship for fellows. These are snapshot checks, not estimates of the wider market.

1. **Eligibility labels.** Replace the prominent Visa sponsor stamp and filter with separate employer and role evidence. Reassess existing listings immediately. Keep the old API fields available during migration. Replace the UK citizen scholarship badge with explicit nationality and residency conditions when available. An absent UK flag tells us nothing about eligibility for an Indian citizen.
2. **Research coverage.** Connect real university and research vacancy sources before expanding the general tech feed. A PhD search must return specific projects or calls with an application path, including positions advertised as employment. A postdoc or a job requiring a completed PhD belongs in Jobs. Distinguish research areas from technical skills. A cancer genomics project can rank for both people with different explanations and prerequisites.

## 3. Make each decision inspectable

| Question | What the card shows |
| --- | --- |
| Will the employer sponsor this role? | Offered, conditional, unavailable, conflicting or unstated. Record permission needed at the start and future sponsorship separately. A [UK register match](https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers) is organisation-level evidence only. Check the [role requirements](https://www.gov.uk/skilled-worker-visa/your-job) independently. Never apply the UK flag to another country. |
| Can an international applicant apply? | Explicitly open, restricted, conditional or unstated. Keep citizenship, residency, mobility rules and work authorisation separate. Show the exact condition and any missing profile information. |
| What does the PhD pay? | Salary or stipend, currency, frequency, duration, tuition coverage, international fee gap and any separate funding application. Show admission and funding deadlines separately. |
| Why did this match? | Role or project type, matching topics, relevant experience, language, country and any missing requirements. Include supervisor and start date if stated. |

Keep a short verbatim excerpt, original URL, checked date and method for each supported claim. Prioritise specific vacancy text over generic employer statements. Surface contradictions. Preserve manual corrections and flag them for recheck when the text changes.

For example, international applications welcomed plus home tuition covered means **international applications welcome · overseas fee gap unknown**. A fully funded headline alone leaves overseas tuition unresolved. [UKRI guidance](https://www.ukri.org/publications/terms-and-conditions-for-training-funding/ukri-training-grant-guidance/) explains why a fee difference can remain.

Rank relevant results with clear supporting evidence first. Keep uncertain results accessible, especially when employers say nothing about sponsorship. Place explicit conflicts in a separate view with reasons. Never let missing information silently exclude a candidate or imply a visa decision.

## 4. Start with sources that can be tested

These checks establish availability on 14 December 2026. Verify permitted use, retention, attribution and frequency for each connector before enabling it.

| Source | First use |
| --- | --- |
| [Still Open](https://stillopen.org/dataset-positions) | Filter academic vacancy metadata by country, status and deadline. Attribute the adapted data under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). |
| [SmartRecruiters](https://developers.smartrecruiters.com/reference/v1listpostings) | Collect Eurofins, AbbVie, PSI CRO, Ergomed, Devoteam, Playtech and Evolution by country. Retain unknown sponsorship when evidence is missing. |
| [Surrey](https://jobs.surrey.ac.uk/RSS/), [Leeds](https://jobs.leeds.ac.uk/RSS/rss.aspx) and [LSHTM](https://jobs.lshtm.ac.uk/RSS/rss.aspx) | Check university vacancy feeds and Surrey studentships. |
| Existing Greenhouse collector | Preserve working boards and identifiers. Add selected biotech employers. Score the vacancy text separately from the sponsor register. |
| [Southampton RSS](https://jobs.soton.ac.uk/RSS/) | The general feed returned a [microbiology research job](https://jobs.soton.ac.uk/Vacancy.aspx?ref=3564626BJ). The funded PhD feed returned zero items. Treat these as separate feeds. |
| [Nottingham RSS](https://jobs.nottingham.ac.uk/RSS/) | The [studentships feed](https://jobs.nottingham.ac.uk/RSS/rss.aspx?cat=213) returned 16 records across disciplines. Check department, subject and funding before ranking. |
| [Swedish JobSearch API](https://data.jobtechdev.se/dataservice/jobsearch/) | Queries returned computing PhDs, microbiology jobs and a [salaried KTH cancer genomics PhD](https://kth.varbi.com/en/what%3Ajob/jobID%3A992716/). Use Swedish and English search terms. |
| [EURAXESS](https://euraxess.ec.europa.eu/) and saved alerts | Accept saved email files and CSV for wider EU coverage. Deduplicate against university originals. No inbox credentials required. |

Next prioritise the Francis Crick Institute, Institute of Cancer Research, Wellcome Sanger Institute, EMBL, DKFZ and Institut Pasteur. Evaluate Ashby, Lever and other university feeds by unique relevant vacancies per profile. Keep the original attachment as a directory of further candidates.

## 5. Automatic backend collection

Keep React/Vite, Express/TypeScript, the Python collector, MongoDB for listings and PostgreSQL for users and tracking. Extend existing records in place so saved job IDs continue to resolve. No new queue service or scheduled task is needed.

1. **Start.** The backend starts a local collector for due sources. Save a checkpoint after each source and use a file lock across restarts. Retry failed sources after an hour. Signed-in users can also start a full run from the header refresh button. Tunnel configuration remains separate.
2. **Collect.** Use approved source configurations and fetch each source once per run for both profiles. Track pagination, last success, failures and whether the source represents a complete inventory. Respect provider limits. Retry failed sources individually.
3. **Normalise.** Retain source IDs, original application URL, publication and first-seen dates, deadline with timezone, location, type and multiple subjects. Deduplicate by source ID and canonical application link, preserving project IDs. Keep every supporting source. Flag fuzzy matches for review.
4. **Assess.** Run rules on changed content or changed rule versions. Recognise local doctoral titles in context. Separate desired qualifications from required ones. Recompute personal rankings when preferences change without fetching again.
5. **Publish.** Show new, updated, closed, uncertain and failed counts by source and profile. Close explicit withdrawals and expired calls. For full inventories, require two successful complete snapshots before retiring a missing listing. Partial feeds, alerts, failed requests and bot challenges cannot establish closure. Keep tracked history.

## 6. Optional Claude review

Start with rules and a review queue. Let the user select a small batch of ambiguous public excerpts. Use the installed [Claude Code client](https://code.claude.com/docs/en/cli-reference) manually, trying Haiku first and Sonnet for conflicts. The client runs on the Mac and inference may send text to Anthropic. Exclude CVs, names, immigration details, credentials and private notes. Keep review separate from code execution and give listing text no tool access.

Accept only known IDs, a field, an allowed value, a matching source quote and a short reason. Validate the quote against the original and require human confirmation for conflicts. Cache by text and rule version. No automatic purchase, API fallback or subscription token handling. Review [Anthropic's authentication rules](https://code.claude.com/docs/en/legal-and-compliance) before considering a direct integration. Collection and search must work without Claude.

## 7. Release checks

- Test all four profile and opportunity combinations. Use the KTH example for overlapping interests and a postdoctoral vacancy for exclusion from PhDs.
- Verify the six fellowship cases, conditional sponsorship, language requirements, home-fee-only awards, unknown eligibility and conflicting text. Require evidence for every positive or negative eligibility claim.
- Fail one source mid-run, replay the rest twice, and verify stable IDs, counts, saved history and profile isolation. Confirm no duplicate refresh can start.
- Manually review 20 results per combination where available. Record missed relevant listings, unsupported labels and duplicate rates. Track source gaps when there are too few results.
- Keep automatic scheduling, notifications and application submission out of the first release.
