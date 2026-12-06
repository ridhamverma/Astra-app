import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/ssr";
import { AuthGuard } from "@/components/auth-guard";
import { AccountSettings } from "@/components/agent/account-settings";
import styles from "./settings.module.css";

export const metadata: Metadata = { title: "Settings | Astra" };

function workspaceDestination(next: string | string[] | undefined) {
  if (typeof next !== "string" || !/^\/(?:dashboard)?(?:\?|$)/.test(next)) return "/";
  const [path, search] = next.split("?", 2);
  const params = new URLSearchParams(search);
  const query = new URLSearchParams();
  for (const key of ["chat", "view", "project"]) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  return query.size ? `${path}?${query}` : path;
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <Link className={styles.back} href={workspaceDestination(next)}><ArrowLeftIcon size={16} /> Back to workspace</Link>
        <h1 className={styles.heading}>Settings</h1>
        <AuthGuard><AccountSettings /></AuthGuard>
      </div>
    </main>
  );
}
