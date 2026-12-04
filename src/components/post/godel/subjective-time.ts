// Shared by SubjectiveTime.astro's server render (initial state, no-JS
// fallback) and its client script (slider updates), so both agree exactly.

const HOURS_PER_DAY = 24;
const HOURS_PER_YEAR = 8766; // 365.25 days
const HOURS_PER_MONTH = HOURS_PER_YEAR / 12;

/** Axis runs from 10^0 to 10^AXIS_MAX hours of subjective time. */
export const AXIS_MAX = 9.5;

export const landmarks = [
  // `short` labels the axis tick; `label` is used in the readout and tooltip.
  { short: "1 hour", label: "1 hour", hours: 1 },
  { short: "1 day", label: "1 day", hours: HOURS_PER_DAY },
  { short: "1 year", label: "1 year", hours: HOURS_PER_YEAR },
  { short: "lifetime", label: "a human lifetime (~80 yrs)", hours: 80 * HOURS_PER_YEAR },
  { short: "recorded history", label: "recorded history (~5,000 yrs)", hours: 5_000 * HOURS_PER_YEAR },
  { short: "Homo sapiens", label: "all of Homo sapiens (~300,000 yrs)", hours: 300_000 * HOURS_PER_YEAR }
].map((l) => ({ ...l, position: Math.log10(l.hours) / AXIS_MAX }));

export const presets = [
  { label: "1×", exponent: 0 },
  { label: "100×", exponent: 2 },
  { label: "10,000×", exponent: 4 },
  { label: "1,000,000×", exponent: 6 }
];

function twoSigFigs(n: number): string {
  if (n < 10) return (Math.round(n * 10) / 10).toLocaleString("en-US");
  const magnitude = 10 ** (Math.floor(Math.log10(n)) - 1);
  return (Math.round(n / magnitude) * magnitude).toLocaleString("en-US");
}

const plural = (value: string, unit: string) => `${value} ${unit}${value === "1" ? "" : "s"}`;

export function formatSpeedup(exponent: number): string {
  return `${twoSigFigs(10 ** exponent)}×`;
}

export function formatDuration(hours: number): string {
  if (hours < 48) return plural(twoSigFigs(hours), "hour");
  if (hours < 60 * HOURS_PER_DAY) return plural(twoSigFigs(hours / HOURS_PER_DAY), "day");
  const years = hours / HOURS_PER_YEAR;
  if (years < 2) return plural(twoSigFigs(hours / HOURS_PER_MONTH), "month");
  if (years < 1e6) return plural(twoSigFigs(years), "year");
  return `${twoSigFigs(years / 1e6)} million years`;
}

/** The largest landmark the given duration meets or exceeds, if any beyond "1 hour". */
export function surpassedLandmark(hours: number): string | null {
  const passed = landmarks.filter((l) => hours >= l.hours * 0.999 && l.hours > 1);
  return passed.length ? passed[passed.length - 1].label : null;
}

export function describe(exponent: number) {
  const hours = 10 ** exponent;
  const landmark = surpassedLandmark(hours);
  return {
    speedup: formatSpeedup(exponent),
    duration: formatDuration(hours),
    comparison: landmark ? `That's more than ${landmark}.` : "Same as yours.",
    fill: Math.min(1, exponent / AXIS_MAX)
  };
}
