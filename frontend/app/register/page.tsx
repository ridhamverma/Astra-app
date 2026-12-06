import { AuthPage, type AuthSearchParams } from "@/components/auth-page";

export default function RegisterPage({ searchParams }: { searchParams: AuthSearchParams }) {
  return <AuthPage searchParams={searchParams} register />;
}
