import Image from "next/image";
import Link from "next/link";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/ssr";
import { LoginForm } from "@/components/login-form";
import styles from "@/app/login/login.module.css";

export type AuthSearchParams = Promise<{ next?: string | string[]; github_error?: string | string[] }>;

export async function AuthPage({ searchParams, register = false }: {
  searchParams: AuthSearchParams;
  register?: boolean;
}) {
  const { next, github_error } = await searchParams;
  const destination = typeof next === "string" && !next.includes("\\") &&
    /^\/(?:$|\?|(?:dashboard|projects|simulator|settings)(?:\?|$))/.test(next) ? next : "/";
  return (
    <div className={styles.page}>
      <div className={styles.stack}>
        <div className={styles.brand}>
          <Image src="/astra-logo.svg" alt="" width={28} height={28} />
          Astra
        </div>
        <LoginForm register={register} destination={destination} githubError={typeof github_error === "string" ? github_error : undefined} />
        <Link className={styles.backToChat} href={destination.split("?")[0] === "/settings" ? "/" : destination}>
          <ArrowLeftIcon size={16} aria-hidden="true" /> Back to chat
        </Link>
      </div>
    </div>
  );
}
