import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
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
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = req.nextUrl.searchParams.get("userId");
  if (!userId) {
    return NextResponse.json({ error: "userId query parameter required" }, { status: 400 });
  }

  let today = new Date();
  const timeZone = req.nextUrl.searchParams.get("tz");
  if (timeZone) {
    try {
      const [year, month, day] = dateKeyInTimeZone(timeZone).split("-").map(Number);
      today = new Date(year, month - 1, day);
    } catch {
      return NextResponse.json({ error: "Unknown time zone" }, { status: 400 });
    }
  }

  try {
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
  } catch (err) {
    console.error("GET /api/planner/current-week error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
