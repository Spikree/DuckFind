// Countries represented in the scholarship catalogue, grouped by study region.
const REGIONS: Record<string, string[]> = {
  Europe: [
    "United Kingdom",
    "Ireland",
    "Germany",
    "France",
    "Switzerland",
    "Sweden",
    "Netherlands",
    "Hungary",
    "Italy",
    "Belgium",
    "Türkiye",
    "Spain",
    "Portugal",
    "Austria",
    "Denmark",
    "Norway",
    "Finland",
    "Poland",
    "Czechia",
    "Greece",
  ],
  Americas: ["United States", "Canada", "Mexico", "Brazil", "Argentina", "Chile", "Colombia"],
  "Asia-Pacific": [
    "Japan",
    "China",
    "South Korea",
    "Singapore",
    "Hong Kong",
    "Australia",
    "New Zealand",
    "Taiwan",
    "India",
    "Malaysia",
    "Thailand",
    "Indonesia",
    "Philippines",
    "Vietnam",
  ],
  Africa: ["South Africa", "Nigeria", "Kenya", "Egypt", "Ghana", "Uganda", "Tanzania"],
};
const ALIASES = new Map([
  ["uk", "United Kingdom"],
  ["us", "United States"],
  ["usa", "United States"],
  ["turkey", "Türkiye"],
]);

export function studyLocations(place: string) {
  const name = ALIASES.get(place.replaceAll(".", "").toLowerCase()) ?? place;
  const matches = [name, "Anywhere"];
  const same = (other: string) => other.toLowerCase() === name.toLowerCase();
  for (const [region, countries] of Object.entries(REGIONS)) {
    if (same(region)) matches.push(...countries);
    if (countries.some(same)) matches.push(region);
  }
  return matches;
}
