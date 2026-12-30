import { isKnownUnit } from "./shopping";
import type { Ingredient } from "./types";

const NUMBER = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d*\s?[½⅓⅔¼¾⅛⅜⅝⅞]|\d+(?:\.\d+)?)`;
const AMOUNT = new RegExp(String.raw`^(${NUMBER}(?:\s*(?:-|–|to)\s*${NUMBER})?)\s*`);

/** Reads a line such as "1 1/2 cups rice", "2 large eggs" or "- salt". Returns null for a blank line. */
export function parseIngredient(line: string): Ingredient | null {
  let rest = line.replace(/^\s*(?:[-*•▢□]|\d+[.)]\s)\s*/, "").replace(/\s+/g, " ").trim();
  if (!rest) return null;

  const amount = rest.match(AMOUNT)?.[1] ?? "";
  if (amount) rest = rest.replace(AMOUNT, "");

  let unit = "";
  const word = rest.match(/^([A-Za-z]+)\.?(?=\s|$)/);
  if (amount && word && isKnownUnit(word[1])) {
    unit = word[1];
    rest = rest.slice(word[0].length).replace(/^\s*of\s+/i, "").trim();
  }
  // "2 cups" on its own: better a named ingredient than none
  const name = rest || unit;
  if (!name) return { name: amount, amount: "", unit: "" };
  return {
    name: name.slice(0, 200),
    amount: amount.replace(/\s*(?:–|to)\s*/, "-").slice(0, 50),
    unit: rest ? unit.slice(0, 50) : "",
  };
}

/** Reads one ingredient per line. A single line is split at its commas instead. */
export function parseIngredients(text: string): Ingredient[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  // A comma followed by a number starts a new item; "1 onion, diced" stays whole
  const items = lines.length === 1 && /,\s*\d/.test(lines[0]) ? lines[0].split(/,\s*/) : lines;
  return items.flatMap((item) => parseIngredient(item) ?? []);
}
