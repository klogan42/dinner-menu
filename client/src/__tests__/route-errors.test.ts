import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

const model = vi.hoisted(() => () => ({
  find: vi.fn(),
  exists: vi.fn(),
  create: vi.fn(),
  findOneAndUpdate: vi.fn(),
  bulkWrite: vi.fn(),
  updateOne: vi.fn(),
}));
const recipe = vi.hoisted(() => model());
const restaurant = vi.hoisted(() => model());
const mealHistory = vi.hoisted(() => model());
const shoppingList = vi.hoisted(() => model());

vi.mock("@/lib/mongodb", () => ({ connectDB: vi.fn() }));
vi.mock("@/lib/session", () => ({
  requirePlanId: async () => ({ userId: "someone", planId: "u1" }),
  isValidId: (id: string) => id !== "bad",
}));
vi.mock("@/models/Recipe", () => ({ Recipe: recipe }));
vi.mock("@/models/Restaurant", () => ({ Restaurant: restaurant }));
vi.mock("@/models/MealHistory", () => ({ MealHistory: mealHistory }));
vi.mock("@/models/ShoppingList", () => ({ ShoppingList: shoppingList }));

import { GET as getRecipes, POST as createRecipe } from "@/app/api/recipes/route";
import { PUT as updateRecipe } from "@/app/api/recipes/[id]/route";
import { POST as restoreRecipe } from "@/app/api/recipes/[id]/restore/route";
import { POST as createRestaurant } from "@/app/api/restaurants/route";
import { PUT as updateRestaurant } from "@/app/api/restaurants/[id]/route";
import { POST as restoreRestaurant } from "@/app/api/restaurants/[id]/restore/route";
import { PUT as setMeals } from "@/app/api/mealhistory/route";
import { PATCH as updateShoppingList } from "@/app/api/shopping-list/route";

const request = (body: string) => new NextRequest("http://localhost/api", { method: "POST", body });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

const RECIPE = "Something in this recipe is missing, too long or not valid.";
const RESTAURANT = "Something in this restaurant is missing, too long or not valid.";

beforeEach(() => vi.clearAllMocks());

describe("a body the server can't accept", () => {
  describe.each([
    ["POST /api/recipes", (body: string) => createRecipe(request(body)), RECIPE],
    ["PUT /api/recipes/[id]", (body: string) => updateRecipe(request(body), params("r1")), RECIPE],
    ["POST /api/recipes/[id]/restore", (body: string) => restoreRecipe(request(body), params("r1")), "This recipe couldn't be restored."],
    ["POST /api/restaurants", (body: string) => createRestaurant(request(body)), RESTAURANT],
    ["PUT /api/restaurants/[id]", (body: string) => updateRestaurant(request(body), params("s1")), RESTAURANT],
    ["POST /api/restaurants/[id]/restore", (body: string) => restoreRestaurant(request(body), params("s1")), "This restaurant couldn't be restored."],
    ["PUT /api/mealhistory", (body: string) => setMeals(request(body)), "These meal changes aren't valid."],
    ["PATCH /api/shopping-list", (body: string) => updateShoppingList(request(body)), "This shopping list change isn't valid."],
  ])("%s", (_name, send, error) => {
    // The iPhone app can only read `error` as text
    it.each([["with invalid fields", "{}"], ["that isn't JSON", "not json"]])("explains one %s", async (_case, body) => {
      const res = await send(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error });
      for (const { create, findOneAndUpdate, bulkWrite, updateOne } of [recipe, restaurant, mealHistory, shoppingList]) {
        for (const write of [create, findOneAndUpdate, bulkWrite, updateOne]) expect(write).not.toHaveBeenCalled();
      }
    });
  });

  it("is still a 404 when the id is bad too", async () => {
    for (const send of [updateRecipe, restoreRecipe, updateRestaurant, restoreRestaurant]) {
      const res = await send(request("{}"), params("bad"));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "Not found" });
    }
  });
});

describe("an unexpected failure", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is logged with the route's name, and kept from the caller", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new Error("database password is hunter2");
    recipe.find.mockImplementation(() => {
      throw err;
    });
    const res = await getRecipes();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Internal server error" });
    expect(log).toHaveBeenCalledWith("GET /api/recipes error:", err);
  });
});
