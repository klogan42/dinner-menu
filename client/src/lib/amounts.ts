const FRACTIONS: Record<string, number> = {
  "½": 1 / 2, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 1 / 4, "¾": 3 / 4, "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8,
};

/** Reads "2", "1.5", "1/2", "1 1/2" or "1½". Returns null for anything else. */
export function parseAmount(text: string): number | null {
  const match = text.trim().match(/^(\d+(?:\.\d+)?)?\s*(?:(\d+)\/(\d+)|([½⅓⅔¼¾⅛⅜⅝⅞]))?$/);
  if (!match || match[0] === "") {
    return null;
  }
  const [, whole, top, bottom, symbol] = match;
  // "11/2" is eleven halves, not one and a half
  if (whole && top && !/\s/.test(text.trim())) return Number(bottom) ? Number(whole + top) / Number(bottom) : null;
  if (bottom && Number(bottom) === 0) return null;
  const fraction = symbol ? FRACTIONS[symbol] : top ? Number(top) / Number(bottom) : 0;
  return Number(whole ?? 0) + fraction;
}

/** Writes a number the way a recipe would, e.g. 1.5 as "1 1/2". */
export function formatAmount(value: number): string {
  const whole = Math.floor(value + 0.01);
  const rest = value - whole;
  if (Math.abs(rest) <= 0.01) return String(whole);
  for (const [top, bottom] of [[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [1, 8], [3, 8], [5, 8], [7, 8]]) {
    if (Math.abs(rest - top / bottom) <= 0.01) return `${whole ? `${whole} ` : ""}${top}/${bottom}`;
  }
  return String(Number(value.toFixed(2)));
}

/** Scales an amount or a range like "2-3". Text such as "a pinch" is returned unchanged. */
export function scaleAmount(text: string, factor: number): string {
  if (factor === 1) return text;
  const parts = text.split(/\s*[-–]\s*/).map(parseAmount);
  if (parts.length > 2 || parts.some((p) => p === null)) return text;
  return parts.map((p) => formatAmount(p! * factor)).join("–");
}
