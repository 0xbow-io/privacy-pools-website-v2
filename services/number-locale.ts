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

/** The reader's decimal mark ("." or ","). */
export function displayDecimalMark(): string {
  return currentNumberFormat().separators.decimal;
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
    return `${groupWhole(digits)}${fraction ? `${separators.decimal}${fraction.slice(1)}` : ''}`;
  });
}

/**
 * The integer digits grouped the way the reader's locale groups them: threes
 * in most places, "12,34,567" in en-IN, no group under 10,000 in es. Exact for
 * any length (BigInt, never a float). A locale whose digits are not Latin, or
 * an engine without BigInt formatting, groups in threes.
 */
function groupWhole(digits: string): string {
  if (digits.length <= 3) return digits;
  const { locale, separators } = currentNumberFormat();
  try {
    const parts = new Intl.NumberFormat(locale, { useGrouping: true }).formatToParts(BigInt(digits));
    if (parts.every((p) => p.type === 'group' || (p.type === 'integer' && /^[0-9]+$/.test(p.value)))) {
      return parts.map((p) => (p.type === 'group' ? separators.group : p.value)).join('');
    }
  } catch {
    // No BigInt support in Intl: fall through to threes.
  }
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, separators.group);
}

/**
 * What an amount the user TYPED or PASTED means, as a plain decimal ("1250.5").
 * The only place the reader's separators are read back; everything after it
 * (sanitizeAmountInput, parseUnits) sees canonical text.
 *
 * Where the decimal mark is '.', commas are thousands separators, as before.
 * Where it is ',' (de-DE, fr-FR, ...), the reader writes "12,50" for twelve
 * and a half, so:
 * - with both marks, the LAST one is the decimal ("1.250,50", or a pasted
 *   "1,250.50", both 1250.50);
 * - a lone comma is the decimal ("12,50" is 12.50), several are groups;
 * - dots alone stay decimals ("0.5", "12.50"), several are groups. A pasted
 *   English figure is then never read a thousand times larger.
 */
export function readTypedAmount(text: string): string {
  const { separators } = currentNumberFormat();
  if (separators.decimal === '.') return text.replace(/,/g, '');
  let t = text.replace(/[\s  '’]/g, '');
  // A mark typed last, after the other kind ("4526.5," while editing), is a
  // keystroke in progress, not a decimal: drop it rather than reread the figure.
  const last = t.at(-1);
  if ((last === ',' && t.slice(0, -1).includes('.')) || (last === '.' && t.slice(0, -1).includes(','))) t = t.slice(0, -1);
  const commas = (t.match(/,/g) ?? []).length;
  const dots = (t.match(/\./g) ?? []).length;
  if (commas > 0 && dots > 0) {
    const decimal = t.lastIndexOf(',') > t.lastIndexOf('.') ? ',' : '.';
    const group = decimal === ',' ? '.' : ',';
    return t.split(group).join('').replace(decimal, '.');
  }
  const mark = commas > 0 ? ',' : dots > 0 ? '.' : null;
  if (!mark) return t;
  // Several of one mark are thousands only when they really group in threes
  // ("1.000.000"); otherwise the first is the decimal and later ones are stray
  // keystrokes ("4526,5," stays 4526.5, never 45265).
  const groups = mark === ',' ? /^\d{1,3}(?:,\d{3})+$/ : /^\d{1,3}(?:\.\d{3})+$/;
  if (commas + dots > 1 && groups.test(t)) return t.split(mark).join('');
  const at = t.indexOf(mark);
  return `${t.slice(0, at)}.${t.slice(at + 1).split(mark).join('')}`;
}
