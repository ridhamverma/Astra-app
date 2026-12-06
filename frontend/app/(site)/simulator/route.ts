import { redirect } from "next/navigation";

export function GET(request: Request) {
  const project = new URL(request.url).searchParams.get("project");
  const query = new URLSearchParams({ view: "projects" });
  if (project) query.set("project", project);
  redirect(`/dashboard?${query.toString()}`);
}
