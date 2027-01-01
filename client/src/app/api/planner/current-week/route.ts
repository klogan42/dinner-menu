import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { dateKeyInTimeZone, nextSevenDateKeys } from "@/lib/meals";
import { loadMeals } from "@/lib/plan";
import { planIdFor } from "@/lib/session";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// GET /api/planner/current-week?userId=…&tz=America/Chicago — requires x-api-key header
// Without tz, "today" is the server's date.
export async function GET(req: NextRequest) {
  const apiKey = req.headers.get("x-api-key");
  const secret = process.env.API_SECRET_KEY;

  const a = Buffer.from(apiKey ?? "");
  const b = Buffer.from(secret ?? "");
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) return fail("Unauthorized", 401);

  const userId = req.nextUrl.searchParams.get("userId");
  if (!userId) return fail("userId query parameter required", 400);

  let today = new Date();
  const timeZone = req.nextUrl.searchParams.get("tz");
  if (timeZone) {
    try {
      const [year, month, day] = dateKeyInTimeZone(timeZone).split("-").map(Number);
      today = new Date(year, month - 1, day);
    } catch {
      return fail("Unknown time zone", 400);
    }
  }

  return handle("GET /api/planner/current-week", async () => {
    await connectDB();

    const sunday = new Date(today);
    sunday.setDate(today.getDate() - today.getDay());
    const dates = nextSevenDateKeys(sunday);
    const meals = await loadMeals((await planIdFor(userId)) ?? userId, dates);

    const week = dates.map((date, i) => {
      const recipe = meals.get(date)?.recipe;
      return {
        day: DAY_NAMES[i],
        date,
        recipe: recipe
          ? {
              title: recipe.title,
              prepTimeMinutes: recipe.prepTimeMinutes,
              cookTimeMinutes: recipe.cookTimeMinutes,
              ingredients: recipe.ingredients,
            }
          : null,
      };
    });

    return NextResponse.json(week);
  });
}
