import { describe, it, expect } from "vitest";
import { fetchPage, isPublicAddress } from "@/lib/fetch-page";
import { parseIngredient, parseIngredients } from "@/lib/ingredients";
import { extractRecipe } from "@/lib/recipe-import";
import { recipeSchema } from "@/lib/validations";

describe("parseIngredient", () => {
  it.each([
    ["1 1/2 cups rice", "1 1/2", "cups", "rice"],
    ["2 large eggs", "2", "", "large eggs"],
    ["- salt", "", "", "salt"],
    ["1½ tsp. vanilla extract", "1½", "tsp", "vanilla extract"],
    ["2-3 cloves of garlic", "2-3", "cloves", "garlic"],
    ["2 to 3 carrots", "2-3", "", "carrots"],
    ["1 (14 oz) can tomatoes", "1", "", "(14 oz) can tomatoes"],
    ["½ onion, diced", "½", "", "onion, diced"],
    ["8 taco shells", "8", "", "taco shells"],
  ])("reads %s", (line, amount, unit, name) => expect(parseIngredient(line)).toEqual({ amount, unit, name }));

  it("splits lines, or commas when there's only one line", () => {
    expect(parseIngredients("2 cups rice\n\n1 onion, diced").map((i) => i.name)).toEqual(["rice", "onion, diced"]);
    expect(parseIngredients("2 cups rice, 1 onion").map((i) => i.name)).toEqual(["rice", "onion"]);
    expect(parseIngredients("1 onion, diced").map((i) => i.name)).toEqual(["onion, diced"]);
  });
});

describe("extractRecipe", () => {
  const page = (data: unknown) => `<html><script type="application/ld+json">${JSON.stringify(data)}</script></html>`;

  it("reads a typical recipe page into something that can be saved", () => {
    const recipe = extractRecipe(
      `<script type="application/ld+json">{ broken</script>` +
        page({
          "@graph": [
            { "@type": "WebPage" },
            {
              "@type": ["Recipe"],
              name: "Mom&#39;s Chili",
              description: "<p>Warm &amp;amp; hearty</p>",
              prepTime: "PT15M",
              totalTime: "PT1H45M",
              recipeYield: ["6", "6 servings"],
              recipeIngredient: ["1 lb ground beef", "2 cups&nbsp;beans"],
              recipeInstructions: [
                { "@type": "HowToSection", itemListElement: [{ "@type": "HowToStep", text: "Brown the beef." }] },
                "Simmer.",
              ],
            },
          ],
        }),
      "https://example.com/chili"
    )!;
    expect(recipe).toEqual({
      title: "Mom's Chili",
      description: "Warm & hearty",
      ingredients: [
        { name: "ground beef", amount: "1", unit: "lb" },
        { name: "beans", amount: "2", unit: "cups" },
      ],
      steps: ["Brown the beef.", "Simmer."],
      prepTimeMinutes: 15,
      cookTimeMinutes: 90,
      servings: 6,
      sourceUrl: "https://example.com/chili",
    });
    expect(recipeSchema.safeParse(recipe).success).toBe(true);
  });

  it("returns null when there's no recipe", () => {
    expect(extractRecipe(page({ "@type": "Article" }), "https://example.com")).toBeNull();
  });

  it("skips other scripts, whatever the case of the tags", () => {
    const html = `<script>let a = 1 < 2;</script><SCRIPT id="x" TYPE='application/ld+json'>{"@type":"Recipe","name":"Soup"}</SCRIPT>`;
    expect(extractRecipe(html, "https://example.com")?.title).toBe("Soup");
  });

  // Each of these once took from seconds to minutes at this size
  const size = 200_000;
  const nested = `${'{"itemListElement":['.repeat(2000)}${'"a",'.repeat(size / 4)}"a"${"]}".repeat(2000)}`;
  it.each([
    ["script tags that never end", "<script".repeat(size / 7)],
    ["scripts that are never closed", '<script type="application/ld+json">'.repeat(size / 35)],
    ["a name full of <", page({ "@type": "Recipe", name: "<".repeat(size) })],
    ["steps nested thousands deep", `<script type="application/ld+json">{"@type":"Recipe","name":"x","recipeInstructions":${nested}}</script>`],
  ])("isn't slowed down by %s", (_, html) => {
    const start = performance.now();
    extractRecipe(html, "https://example.com");
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

it("recipes can't link to anything but a web page", () => {
  expect(recipeSchema.safeParse({ title: "x", sourceUrl: "javascript:alert(1)" }).success).toBe(false);
  expect(recipeSchema.safeParse({ title: "x" }).success).toBe(true);
});

describe("fetchPage", () => {
  it.each(["127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.1.1", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "2002:7f00:1::"])(
    "treats %s as private", (address) => expect(isPublicAddress(address)).toBe(false)
  );
  it.each(["8.8.8.8", "2606:4700::1111"])("treats %s as public", (address) => expect(isPublicAddress(address)).toBe(true));

  it.each([
    "http://127.0.0.1/", "http://localhost/", "http://2130706433/", "http://[::1]/", "https://example.com:8443/",
    "https://user:pass@example.com/", "file:///etc/passwd",
  ])("refuses %s", (url) => expect(fetchPage(url)).rejects.toThrow("Address not allowed"));
});
