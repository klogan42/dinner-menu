import { describe, it, expect } from "vitest";
import { formatAmount, parseAmount, scaleAmount } from "@/lib/amounts";

describe("parseAmount", () => {
  it.each([
    ["2", 2],
    ["1.5", 1.5],
    ["1/2", 0.5],
    ["11/2", 5.5],
    ["1 1/2", 1.5],
    ["1½", 1.5],
    ["¼", 0.25],
  ])("reads %s", (text, value) => expect(parseAmount(text)).toBeCloseTo(value));

  it.each(["", "a pinch", "1/0", "1 1/0", "2 large"])("gives up on %j", (text) =>
    expect(parseAmount(text)).toBeNull()
  );
});

describe("scaleAmount", () => {
  it.each([
    ["1", 1.5, "1 1/2"],
    ["1/3", 2, "2/3"],
    ["1/3", 3, "1"],
    ["2-3", 2, "4–6"],
    ["1.1", 1, "1.1"],
    ["a pinch", 2, "a pinch"],
    ["", 2, ""],
  ])("scales %j by %d", (text, factor, expected) => expect(scaleAmount(text, factor)).toBe(expected));

  it("falls back to decimals", () => expect(formatAmount(1.2)).toBe("1.2"));
});
