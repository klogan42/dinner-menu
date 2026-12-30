import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Recipe } from "@/models/Recipe";
import { MealHistory } from "@/models/MealHistory";
import { toDateKey } from "@/lib/utils";
import { dateKeyInTimeZone } from "@/lib/meals";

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

    const todayDow = today.getDay(); // 0 = Sunday
    const sunday = new Date(today);
    sunday.setDate(today.getDate() - todayDow);

    const week: { day: string; date: string; recipe: unknown }[] = [];

    for (let i = 0; i < 7; i++) {
      const date = new Date(sunday);
      date.setDate(sunday.getDate() + i);
      const dateKey = toDateKey(date);

      const entry = await MealHistory.findOne({ date: dateKey, userId });
      let recipe = null;

      if (entry) {
        const r = await Recipe.findById(entry.recipeId);
        if (r) {
          recipe = {
            title: r.title,
            prepTimeMinutes: r.prepTimeMinutes,
            cookTimeMinutes: r.cookTimeMinutes,
            ingredients: r.ingredients,
          };
        }
      }

      week.push({ day: DAY_NAMES[i], date: dateKey, recipe });
    }

    return NextResponse.json(week);
  } catch (err) {
    console.error("GET /api/planner/current-week error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
