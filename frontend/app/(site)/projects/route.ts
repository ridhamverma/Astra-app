import { redirect } from "next/navigation";

export function GET() {
  redirect("/dashboard?view=projects");
}
