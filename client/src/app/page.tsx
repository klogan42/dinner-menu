import { auth } from "@/lib/auth";
import { PlannerContent } from "@/components/planner/planner-content";
import { LandingPage } from "@/components/landing-page";

export default async function Page() {
  const session = await auth();
  if (!session) return <LandingPage />;
  return <PlannerContent />;
}
