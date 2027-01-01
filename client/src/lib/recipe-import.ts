import { parseIngredient } from "./ingredients";
import type { Recipe } from "./types";

export type ImportedRecipe = Pick<
  Recipe,
  "title" | "description" | "ingredients" | "steps" | "prepTimeMinutes" | "cookTimeMinutes" | "servings" | "sourceUrl"
>;

type Json = Record<string, unknown>;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", frac12: "½", frac14: "¼", frac34: "¾", deg: "°", rsquo: "’", ndash: "–", mdash: "—" };

function cleanText(value: unknown): string {
  if (typeof value !== "string") return "";
  const decode = (text: string) =>
    text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
      const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : null;
      if (code !== null) return code <= 0x10ffff ? String.fromCodePoint(code) : "";
      return ENTITIES[name.toLowerCase()] ?? all;
    });
  // Decoded twice because many sites escape text that was already escaped
  // A tag can't hold another "<"; without that rule, a long run of them takes minutes to read
  return decode(decode(value)).replace(/<[^<>]*>/g, " ").replace(/\s+/g, " ").trim();
}

const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : value == null ? [] : [value]);
const isType = (node: Json, type: string) => asList(node["@type"]).includes(type);

function findRecipe(value: unknown, depth = 0): Json | null {
  if (depth > 6 || typeof value !== "object" || value === null) return null;
  if (!Array.isArray(value) && isType(value as Json, "Recipe")) return value as Json;
  for (const child of Array.isArray(value) ? value : Object.values(value)) {
    const found = findRecipe(child, depth + 1);
    if (found) return found;
  }
  return null;
}

/** Steps come as text, a list of text, HowToSteps, or HowToSections holding steps. */
function readSteps(value: unknown, depth = 0): string[] {
  if (depth > 6) return [];
  return asList(value).flatMap((item) => {
    if (typeof item === "string") return item.split(/\r?\n|<\/(?:p|li)>|<br\s*\/?>/i).map(cleanText);
    if (typeof item !== "object" || item === null) return [];
    const node = item as Json;
    return node.itemListElement ? readSteps(node.itemListElement, depth + 1) : [cleanText(node.text ?? node.name)];
  }).filter(Boolean);
}

/** Minutes in an ISO 8601 duration such as "PT1H30M". */
function readMinutes(value: unknown): number {
  const match = typeof value === "string" && value.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/i);
  if (!match) return 0;
  const [days, hours, minutes] = match.slice(1).map((part) => Number(part ?? 0));
  return Math.min(days * 1440 + hours * 60 + minutes, 10000);
}

/**
 * The contents of each JSON-LD script. The page can be anything a stranger sends, so this only ever moves
 * forward through it; one pattern for the whole element would rescan the page from every "<script".
 */
function* jsonLdScripts(html: string) {
  const open = /<script([^<>]*)>/gi;
  const close = /<\/script>/gi;
  for (let tag = open.exec(html); tag; tag = open.exec(html)) {
    if (!/application\/ld\+json/i.test(tag[1])) continue;
    close.lastIndex = open.lastIndex;
    const end = close.exec(html);
    if (!end) return;
    yield html.slice(open.lastIndex, end.index);
    open.lastIndex = close.lastIndex;
  }
}

/** Finds the recipe most cooking sites embed for search engines (schema.org JSON-LD). */
export function extractRecipe(html: string, sourceUrl: string): ImportedRecipe | null {
  for (const json of jsonLdScripts(html)) {
    let data: unknown;
    try {
      // Some sites leave raw line breaks inside strings, which JSON doesn't allow
      data = JSON.parse(json.replace(/[\u0000-\u001f]+/g, " "));
    } catch {
      continue;
    }
    const node = findRecipe(data);
    const title = cleanText(node?.name).slice(0, 255);
    if (!node || !title) continue;

    const prep = readMinutes(node.prepTime);
    const cook = readMinutes(node.cookTime);
    const servings = Number(asList(node.recipeYield).map((y) => String(y).match(/\d+/)?.[0]).find(Boolean) ?? 4);
    return {
      title,
      description: cleanText(node.description).slice(0, 2000),
      ingredients: asList(node.recipeIngredient).flatMap((line) => parseIngredient(cleanText(line).replace(/\(\s*,\s*/g, "(")) ?? []).slice(0, 100),
      steps: readSteps(node.recipeInstructions).map((step) => step.slice(0, 2000)).slice(0, 50),
      prepTimeMinutes: prep,
      cookTimeMinutes: cook || Math.max(readMinutes(node.totalTime) - prep, 0),
      servings: servings >= 1 && servings <= 100 ? servings : 4,
      sourceUrl,
    };
  }
  return null;
}
