import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

const recipe = vi.hoisted(() => ({
  countDocuments: vi.fn(),
  insertMany: vi.fn(),
  exists: vi.fn(),
  create: vi.fn(),
  findById: vi.fn(),
  find: vi.fn(),
  findOne: vi.fn(),
  findOneAndDelete: vi.fn(),
}));
const restaurant = vi.hoisted(() => ({ find: vi.fn(), findOneAndDelete: vi.fn(), exists: vi.fn(), create: vi.fn() }));
const mealHistory = vi.hoisted(() => ({
  find: vi.fn(),
  findOne: vi.fn(),
  bulkWrite: vi.fn(),
  deleteMany: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock("@/lib/mongodb", () => ({ connectDB: vi.fn() }));
vi.mock("@/lib/session", () => ({
  requirePlanId: async () => ({ userId: "someone", planId: "u1" }),
  planIdFor: async (id: string) => id,
  isValidId: (id: string) => id !== "bad",
}));
vi.mock("@/models/Recipe", () => ({ Recipe: recipe }));
vi.mock("@/models/Restaurant", () => ({ Restaurant: restaurant }));
vi.mock("@/models/MealHistory", () => ({ MealHistory: mealHistory }));

import { POST as seed } from "@/app/api/recipes/seed/route";
import { GET as currentWeek } from "@/app/api/planner/current-week/route";

import { DELETE as deleteRecipe } from "@/app/api/recipes/[id]/route";
import { DELETE as deleteRestaurant } from "@/app/api/restaurants/[id]/route";
import { POST as restoreRecipe } from "@/app/api/recipes/[id]/restore/route";
import { POST as restoreRestaurant } from "@/app/api/restaurants/[id]/restore/route";
import { GET as getMonth, PUT as setMeals } from "@/app/api/mealhistory/route";

const notSystem = { userId: "u1", isEatOut: { $ne: true }, isLeftovers: { $ne: true } };

beforeEach(() => vi.resetAllMocks());

describe("POST /api/recipes/seed", () => {
  it("seeds a new account that only has the system recipes", async () => {
    recipe.countDocuments.mockResolvedValue(0);
    const res = await seed();
    expect(res.status).toBe(200);
    expect(recipe.countDocuments).toHaveBeenCalledWith(notSystem);
    const recipes = recipe.insertMany.mock.calls[0][0];
    expect(recipes[0].ingredients).toContainEqual({ name: "ground beef", amount: "1", unit: "lb" });
  });

  it("refuses once the user has a recipe of their own", async () => {
    recipe.countDocuments.mockResolvedValue(1);
    expect((await seed()).status).toBe(400);
    expect(recipe.insertMany).not.toHaveBeenCalled();
  });
});

describe("GET /api/planner/current-week", () => {
  const request = (query: string) =>
    new NextRequest(`http://localhost/api/planner/current-week?userId=u1${query}`, {
      headers: { "x-api-key": "test-key" },
    });

  beforeEach(() => {
    vi.stubEnv("API_SECRET_KEY", "test-key");
    vi.useFakeTimers();
    // Sunday in UTC, still Saturday evening in Chicago
    vi.setSystemTime(new Date("2026-03-15T02:00:00Z"));
    mealHistory.find.mockReturnValue({
      lean: async () => [{ date: "2026-03-09", recipeId: "r1" }, { date: "2026-03-10", recipeId: "deleted" }],
    });
    recipe.find.mockResolvedValue([{ _id: "r1", toJSON: () => ({ title: "Chili" }) }]);
    restaurant.find.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("returns the week containing today in the caller's time zone", async () => {
    const week = await (await currentWeek(request("&tz=America/Chicago"))).json();
    expect(week[0].date).toBe("2026-03-08");
    expect(week[6].date).toBe("2026-03-14");
    expect(week.map((d: { recipe: { title: string } | null }) => d.recipe?.title)).toEqual([
      undefined, "Chili", undefined, undefined, undefined, undefined, undefined,
    ]);
  });

  it("rejects an unknown time zone", async () => {
    expect((await currentWeek(request("&tz=Nowhere"))).status).toBe(400);
  });
});

describe("deleting", () => {
  const request = new NextRequest("http://localhost/api", { method: "DELETE" });
  const params = (id: string) => ({ params: Promise.resolve({ id }) });

  it("removes a recipe's meals and leftovers links along with it", async () => {
    recipe.findOne.mockResolvedValue({ title: "Chili" });
    mealHistory.find
      .mockResolvedValueOnce([{ date: "2026-03-01", locked: true }])
      .mockResolvedValueOnce([{ date: "2026-03-02" }]);
    const res = await deleteRecipe(request, params("r1"));
    expect(await res.json()).toEqual({
      recipe: { title: "Chili" },
      meals: [{ date: "2026-03-01", locked: true }],
      leftoversDates: ["2026-03-02"],
    });
    expect(recipe.findOneAndDelete).toHaveBeenCalledWith({ _id: "r1", userId: "u1" });
    expect(mealHistory.deleteMany).toHaveBeenCalledWith({ recipeId: "r1", userId: "u1" });
    expect(mealHistory.updateMany).toHaveBeenCalledWith({ leftoversOfId: "r1", userId: "u1" }, { leftoversOfId: null });
  });

  it("refuses system recipes and unknown ids, leaving history alone", async () => {
    recipe.findOne.mockResolvedValue({ isEatOut: true });
    expect((await deleteRecipe(request, params("r1"))).status).toBe(400);
    recipe.findOne.mockResolvedValue(null);
    expect((await deleteRecipe(request, params("r1"))).status).toBe(404);
    expect((await deleteRecipe(request, params("bad"))).status).toBe(404);
    expect(mealHistory.deleteMany).not.toHaveBeenCalled();
  });

  it("keeps the meal when its restaurant is deleted", async () => {
    restaurant.findOneAndDelete.mockResolvedValue({ name: "Spot" });
    mealHistory.find.mockResolvedValue([{ date: "2026-03-01" }]);
    const res = await deleteRestaurant(request, params("s1"));
    expect(await res.json()).toEqual({ restaurant: { name: "Spot" }, visitDates: ["2026-03-01"] });
    expect(mealHistory.updateMany).toHaveBeenCalledWith({ restaurantId: "s1", userId: "u1" }, { restaurantId: null });
    expect(mealHistory.deleteMany).not.toHaveBeenCalled();
  });
});

describe("meal history", () => {
  const put = (changes: unknown) =>
    setMeals(new NextRequest("http://localhost/api", { method: "PUT", body: JSON.stringify({ changes }) }));

  it("reads one month, only for the signed-in user", async () => {
    mealHistory.find.mockResolvedValue([{ date: "2028-02-29", recipeId: "r1", restaurantId: null }]);
    const res = await getMonth(new NextRequest("http://localhost/api/mealhistory?year=2028&month=2"));
    expect(mealHistory.find).toHaveBeenCalledWith({ userId: "u1", date: { $gte: "2028-02-01", $lte: "2028-02-29" } });
    expect(await res.json()).toEqual({ "2028-02-29": { recipeId: "r1" } });
  });

  it("sets and clears several days at once", async () => {
    const res = await put([
      { date: "2026-03-01", recipeId: "r1" },
      { date: "2026-03-02", recipeId: "r2", locked: true },
      { date: "2026-03-03", recipeId: null },
    ]);
    expect(res.status).toBe(204);
    const set = (meal: object) => ({ $set: { restaurantId: null, leftoversOfId: null, ...meal } });
    expect(mealHistory.bulkWrite).toHaveBeenCalledWith([
      // An unmentioned lock is left as it was
      { updateOne: { filter: { date: "2026-03-01", userId: "u1" }, update: set({ recipeId: "r1" }), upsert: true } },
      { updateOne: { filter: { date: "2026-03-02", userId: "u1" }, update: set({ recipeId: "r2", locked: true }), upsert: true } },
      { deleteOne: { filter: { date: "2026-03-03", userId: "u1" } } },
    ]);
  });

  it("rejects bad changes", async () => {
    for (const changes of [[], [{ date: "March 1", recipeId: "r1" }], [{ date: "2026-03-01" }], undefined]) {
      expect((await put(changes)).status).toBe(400);
    }
    expect(mealHistory.bulkWrite).not.toHaveBeenCalled();
  });
});

describe("undoing a delete", () => {
  const params = { params: Promise.resolve({ id: "x1" }) };
  const post = (body: unknown) => new NextRequest("http://localhost/api", { method: "POST", body: JSON.stringify(body) });
  const createdAt = "2026-01-01T00:00:00.000Z";

  it("puts back a recipe with its id and meals, without replacing newer plans", async () => {
    recipe.exists.mockResolvedValue(null);
    recipe.findOne.mockResolvedValue({ _id: "left" });
    const body = {
      recipe: { title: "Chili", createdAt, userId: "someone-else" },
      meals: [{ date: "2026-03-01", locked: true }],
      leftoversDates: ["2026-03-02"],
    };
    expect((await restoreRecipe(post(body), params)).status).toBe(204);
    expect(recipe.create.mock.calls[0][0]).toMatchObject({ _id: "x1", title: "Chili", userId: "u1", createdAt: new Date(createdAt) });
    const { updateOne } = mealHistory.bulkWrite.mock.calls[0][0][0];
    expect(updateOne.filter).toEqual({ date: "2026-03-01", userId: "u1" });
    expect(updateOne.update).toEqual({
      $setOnInsert: { recipeId: "x1", restaurantId: null, leftoversOfId: null, locked: true },
    });
    expect(mealHistory.updateMany).toHaveBeenCalledWith(
      { userId: "u1", date: { $in: ["2026-03-02"] }, recipeId: "left", leftoversOfId: null },
      { leftoversOfId: "x1" }
    );
  });

  it("puts back a restaurant and its visits", async () => {
    restaurant.exists.mockResolvedValue(null);
    recipe.findOne.mockResolvedValue({ _id: "out" });
    const body = { restaurant: { name: "Spot", createdAt }, visitDates: ["2026-03-01"] };
    expect((await restoreRestaurant(post(body), params)).status).toBe(204);
    expect(mealHistory.updateMany).toHaveBeenCalledWith(
      { userId: "u1", date: { $in: ["2026-03-01"] }, recipeId: "out", restaurantId: null },
      { restaurantId: "x1" }
    );
  });

  it("refuses an id that is in use, and bad data", async () => {
    recipe.exists.mockResolvedValue({ _id: "x1" });
    const body = { recipe: { title: "Chili", createdAt }, meals: [], leftoversDates: [] };
    expect((await restoreRecipe(post(body), params)).status).toBe(409);
    expect((await restoreRecipe(post({}), params)).status).toBe(400);
    expect(recipe.create).not.toHaveBeenCalled();
  });
});
