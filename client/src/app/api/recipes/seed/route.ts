import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Recipe } from "@/models/Recipe";
import { parseIngredients } from "@/lib/ingredients";
import { requirePlanId } from "@/lib/session";

const STARTER_RECIPES = [
  {
    title: "Tacos", tags: ["quick"], prepTimeMinutes: 10, cookTimeMinutes: 15,
    ingredients: "1 lb ground beef\n1 package taco seasoning\n8 taco shells\n1 cup shredded cheese\n1/2 head lettuce\n2 tomatoes\n1 cup salsa",
    steps: ["Brown the beef and drain it.", "Stir in the seasoning with a splash of water and simmer for 5 minutes.", "Fill the shells and add the toppings."],
  },
  {
    title: "Spaghetti and Meatballs", tags: ["pasta"], prepTimeMinutes: 15, cookTimeMinutes: 30,
    ingredients: "1 lb spaghetti\n1 lb ground beef\n1 egg\n1/2 cup breadcrumbs\n1/2 cup parmesan\n2 cloves garlic\n24 oz pasta sauce",
    steps: ["Mix the beef, egg, breadcrumbs, parmesan and minced garlic, and roll into balls.", "Brown the meatballs, add the sauce and simmer for 20 minutes, until cooked through.", "Boil the spaghetti and serve with the sauce."],
  },
  {
    title: "Grilled Chicken", tags: ["grill"], prepTimeMinutes: 10, cookTimeMinutes: 20,
    ingredients: "4 chicken breasts\n2 tbsp olive oil\n1 lemon\n2 cloves garlic\n1 tsp salt\n1 lb broccoli",
    steps: ["Coat the chicken in the oil, lemon juice, minced garlic and salt.", "Grill until it reaches 165°F inside, about 6 to 8 minutes a side.", "Steam the broccoli and serve alongside."],
  },
  {
    title: "Stir Fry", tags: ["quick"], prepTimeMinutes: 10, cookTimeMinutes: 15,
    ingredients: "1 lb chicken thighs\n2 bell peppers\n1 head broccoli\n3 cloves garlic\n1/4 cup soy sauce\n2 tbsp oil\n2 cups rice",
    steps: ["Start the rice.", "Cook the sliced chicken in hot oil until no longer pink, then set it aside.", "Cook the vegetables and garlic, then return the chicken, add the soy sauce and toss."],
  },
  {
    title: "Pizza Night", tags: ["quick"], prepTimeMinutes: 5, cookTimeMinutes: 20,
    ingredients: "1 pizza dough\n1 cup pizza sauce\n2 cups shredded mozzarella\n1 package pepperoni",
    steps: ["Heat the oven to 450°F.", "Stretch the dough and add the sauce, cheese and toppings.", "Bake until the crust is golden, 12 to 15 minutes."],
  },
  {
    title: "Burgers", tags: ["grill"], prepTimeMinutes: 10, cookTimeMinutes: 15,
    ingredients: "1 1/2 lb ground beef\n4 burger buns\n4 slices cheddar\n1/2 head lettuce\n1 tomato\n1 onion",
    steps: ["Shape the beef into 4 patties and season them.", "Grill until they reach 160°F inside, adding the cheese for the last minute.", "Serve on the buns with the toppings."],
  },
];

// POST /api/recipes/seed — add starter recipes for new users
export async function POST() {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;

  try {
    await connectDB();

    // Only seed if the user has nothing beyond the built-in Eat Out and Leftovers
    const count = await Recipe.countDocuments({
      userId: auth.planId,
      isEatOut: { $ne: true },
      isLeftovers: { $ne: true },
    });
    if (count > 0) {
      return NextResponse.json({ error: "You already have recipes" }, { status: 400 });
    }

    const docs = STARTER_RECIPES.map((r) => ({
      userId: auth.planId,
      description: "",
      servings: 4,
      isFavorite: false,
      isEatOut: false,
      ...r,
      ingredients: parseIngredients(r.ingredients),
    }));

    await Recipe.insertMany(docs);
    return NextResponse.json({ added: docs.length });
  } catch (err) {
    console.error("POST /api/recipes/seed error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
