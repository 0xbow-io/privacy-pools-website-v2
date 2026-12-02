// Numbers in the reader's own format: "12,368.19" in the US, "12.368,19" in
// Germany, "12 368,19" in France (Pat, 2026-12-02).
//
// Every formatter in services/ keeps producing ONE canonical text: en-US
// digits, ',' between thousands and '.' before the decimals. That text is also
// what the app parses back (stripAmountSeparators, Number), so it must not
// change with the browser. The reader's separators are put in only where a
// figure is DRAWN, by localizeFigures, once: FigureText
// (components/ui/share-figure.tsx) is that place for nearly every figure.
//
// Applying it twice is wrong in a decimal-comma locale ("12.368,19" would be
// read back as 12.368), so never run it over text that has been through it,
// and never feed its result into a parser.

type Separators = { group: string; decimal: string };

const CANONICAL: Separators = { group: ',', decimal: '.' };

let override: string | null | undefined;
let cached: { locale: string; separators: Separators } | null = null;

function browserLocale(): string | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const candidates = [...(navigator.languages ?? []), navigator.language].filter(Boolean);
  for (const candidate of candidates) {
    try {
      if (Intl.NumberFormat.supportedLocalesOf([candidate]).length > 0) return candidate;
    } catch {
      // A malformed tag throws a RangeError: try the next one.
    }
  }
  return undefined;
}

function separatorsOf(locale: string): Separators {
  try {
    const parts = new Intl.NumberFormat(locale, { useGrouping: true, minimumFractionDigits: 1 }).formatToParts(1234567.5);
    // A locale with its own digits (ar-EG, fa) would put its separators around
    // Latin digits ("1٬234٫5"): keep the canonical ones there.
    if (parts.some((p) => p.type === 'integer' && !/^[0-9]+$/.test(p.value))) return CANONICAL;
    const group = parts.find((p) => p.type === 'group')?.value;
    const decimal = parts.find((p) => p.type === 'decimal')?.value;
    // A locale that does not group keeps the canonical separators.
    if (!decimal || !group || group === decimal) return CANONICAL;
    return { group, decimal };
  } catch {
    return CANONICAL;
  }
}

/** The locale figures are drawn in: the browser's, else en-US (tests, native without Intl data). */
export function displayNumberLocale(): string {
  return currentNumberFormat().locale;
}

function currentNumberFormat(): { locale: string; separators: Separators } {
  if (cached) return cached;
  const locale = (override === undefined ? browserLocale() : override ?? undefined) ?? 'en-US';
  cached = { locale, separators: separatorsOf(locale) };
  return cached;
}

/** Tests only: draw figures as `locale` would (null = the browser's). */
export function setDisplayNumberLocaleForTests(locale: string | null | undefined): void {
  override = locale;
  cached = null;
}

// A canonical figure: grouped ("12,368.19", "1,000") or plain ("12368.19",
// "0.05", "2026"). It never starts after a letter, digit or separator (hex,
// "v1.8.0", an id, the tail of a shortened hash "…12345abc") and never stops
// inside a longer figure or a word. Only a scale letter may follow directly
// ("$10.82k", "$1.5M"), and a sign ("3.08%").
const FIGURE = /(?<![\dA-Za-z_.,…])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?!\d|[.,]\d|(?![kMBT]\b)[A-Za-z])/g;

/**
 * Canonical figures in display text, grouped and written with the reader's
 * separators. A plain integer of four digits or fewer is left as it is, so a
 * year ("2026") or a short count is not turned into "2,026"; every amount the
 * formatters produce has decimals or is already grouped, so none is missed.
 *
 * Display only, and once only: see the note at the top of this file.
 */
export function localizeFigures(text: string): string {
  const { separators } = currentNumberFormat();
  return text.replace(FIGURE, (match, whole: string, fraction: string | undefined) => {
    const digits = whole.replace(/,/g, '');
    const alreadyGrouped = digits !== whole;
    if (!fraction && !alreadyGrouped && digits.length <= 4) return match;
    const grouped = digits.length > 3 ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, '\u0000') : digits;
    return `${grouped.replace(/\u0000/g, separators.group)}${fraction ? `${separators.decimal}${fraction.slice(1)}` : ''}`;
  });
}
