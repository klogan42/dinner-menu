import { z } from "zod";

export const ingredientSchema = z.object({
  name: z.string().min(1).max(200),
  amount: z.string().max(50).default(""),
  unit: z.string().max(50).default(""),
});

export const recipeSchema = z.object({
  title: z.string().min(1).max(255),
  description: z.string().max(2000).default(""),
  tags: z.array(z.string().max(50)).max(20).default([]),
  ingredients: z.array(ingredientSchema).max(100).default([]),
  steps: z.array(z.string().max(2000)).max(50).default([]),
  prepTimeMinutes: z.number().int().nonnegative().max(10000).default(0),
  cookTimeMinutes: z.number().int().nonnegative().max(10000).default(0),
  servings: z.number().int().positive().max(100).default(4),
  // Shown as a link, so only web addresses are allowed
  sourceUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(2000)]).default(""),
  isFavorite: z.boolean().default(false),
});

export const restaurantSchema = z.object({
  name: z.string().min(1).max(255),
  cuisine: z.string().max(100).default(""),
  rating: z.number().min(0).max(5).default(0),
  notes: z.string().max(2000).default(""),
  isFavorite: z.boolean().default(false),
});

export const dateParamSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

const idSchema = z.string().min(1).max(100);

export const mealChangeSchema = z.object({
  date: dateParamSchema,
  recipeId: idSchema.nullable(),
  restaurantId: idSchema.nullable().optional(),
  leftoversOfId: idSchema.nullable().optional(),
  locked: z.boolean().optional(),
});

export const mealChangesSchema = z.object({
  changes: z.array(mealChangeSchema).min(1).max(31),
});

const deletedDatesSchema = z.array(dateParamSchema).max(10000);

export const deletedRecipeSchema = z.object({
  recipe: recipeSchema.extend({ createdAt: z.coerce.date() }),
  meals: z.array(z.object({ date: dateParamSchema, locked: z.boolean() })).max(10000),
  leftoversDates: deletedDatesSchema,
});

export const deletedRestaurantSchema = z.object({
  restaurant: restaurantSchema.extend({ createdAt: z.coerce.date() }),
  visitDates: deletedDatesSchema,
});

export const shoppingActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("check"), key: z.string().min(1).max(500), checked: z.boolean() }),
  z.object({ type: z.literal("add"), id: idSchema, name: z.string().trim().min(1).max(200) }),
  z.object({ type: z.literal("remove"), id: idSchema }),
  z.object({ type: z.literal("reset") }),
]);

export const mealHistoryQuerySchema = z.object({
  year: z.coerce.number().int().min(1900).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});

const userNameSchema = z.string("Name required").trim().max(100, "Name must be 100 characters or fewer");

export const accountSchema = z.object({
  name: userNameSchema.min(1, "Name required"),
});

export const registerSchema = z.object({
  email: z
    .string("Email and password required")
    .trim()
    .toLowerCase()
    .max(254, "Enter a valid email address")
    .pipe(z.email("Enter a valid email address")),
  // bcrypt ignores everything past 72 bytes
  password: z
    .string("Email and password required")
    .min(8, "Password must be at least 8 characters")
    .refine((p) => new TextEncoder().encode(p).length <= 72, "Password must be 72 characters or fewer"),
  name: userNameSchema.optional(),
}, "Email and password required");
