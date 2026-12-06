import { AuthPage, type AuthSearchParams } from "@/components/auth-page";

export default function LoginPage({ searchParams }: { searchParams: AuthSearchParams }) {
  return <AuthPage searchParams={searchParams} />;
}
