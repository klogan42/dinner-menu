import { NextResponse } from "next/server";

/** Runs a route's work, turning anything unexpected into a logged 500. */
export async function handle(name: string, work: () => Promise<NextResponse>) {
  try {
    return await work();
  } catch (err) {
    console.error(`${name} error:`, err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
