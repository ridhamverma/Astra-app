"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { GithubLogoIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/password-input";
import { adoptGuestConversation } from "@/components/agent/conversations";
import { authApi } from "@/services/auth";
import { ApiRequestError } from "@/services/api";
import styles from "@/app/login/login.module.css";

const githubErrors = new Map([
  ["unavailable", "GitHub sign-in is unavailable. Continue with email."],
  ["expired", "Your GitHub sign-in expired. Try again."],
  ["cancelled", "GitHub sign-in was cancelled."],
  ["failed", "GitHub sign-in could not be completed. Try again or continue with email."],
  ["existing", "This email already has an Astra account. Sign in with your password."],
  ["email", "Verify your primary email on GitHub, then try again."],
]);

export function LoginForm({ register, destination, githubError }: {
  register: boolean;
  destination: string;
  githubError?: string;
}) {
  const [error, setError] = useState("");
  const [confirmationError, setConfirmationError] = useState("");
  const [busy, setBusy] = useState<"email" | "github" | null>(null);
  const submitting = useRef(false);
  const confirmInput = useRef<HTMLInputElement>(null);
  const suffix = `?next=${encodeURIComponent(destination)}`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    const name = String(form.get("name") ?? "").trim();
    if (register && !name) {
      setError("Enter your name.");
      event.currentTarget.querySelector<HTMLInputElement>("#auth-name")?.focus();
      return;
    }
    if (register && password !== form.get("confirmPassword")) {
      setConfirmationError("Passwords don’t match.");
      confirmInput.current?.focus();
      return;
    }

    submitting.current = true;
    setBusy("email");
    setError("");
    try {
      const user = register ? await authApi.register(email, password, name) : await authApi.login(email, password);
      try {
        adoptGuestConversation(user.id, new URL(destination, window.location.origin).searchParams.get("chat"));
      } catch { /* Browser storage is optional for authentication. */ }
      window.location.replace(destination);
    } catch (cause) {
      const message = cause instanceof ApiRequestError && cause.status === 400
        ? cause.issues[0]?.message
        : cause instanceof Error ? cause.message : undefined;
      setError(message ?? "Could not continue. Try again.");
      setBusy(null);
      submitting.current = false;
    }
  }

  function startGithub() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy("github");
    window.location.assign(authApi.githubStart(destination, register));
  }

  return (
    <Card className={styles.card}>
      <CardHeader className={styles.header}>
        <CardTitle className={styles.title}><h1>{register ? "Create your account" : "Welcome back"}</h1></CardTitle>
      </CardHeader>
      <CardContent className={styles.content}>
        <form onSubmit={submit} aria-busy={busy !== null} onChange={() => { if (error) setError(""); }}>
          <FieldGroup className={styles.fields}>
            <Field>
              <Button type="button" variant="outline" className={styles.github} onClick={startGithub} disabled={busy !== null}>
                <GithubLogoIcon weight="fill" size={20} aria-hidden="true" />
                {busy === "github" ? "Opening GitHub…" : "Continue with GitHub"}
              </Button>
              {githubError && <FieldError>{githubErrors.get(githubError)}</FieldError>}
            </Field>
            <FieldSeparator className={styles.divider}>or continue with email</FieldSeparator>
            {register && <Field>
              <FieldLabel htmlFor="auth-name">Name</FieldLabel>
              <Input className={styles.input} id="auth-name" name="name" autoComplete="name" required maxLength={200} disabled={busy !== null} />
            </Field>}
            <Field>
              <FieldLabel htmlFor="auth-email">Email</FieldLabel>
              <Input className={styles.input} id="auth-email" name="email" type="email" autoComplete="email"
                autoCapitalize="none" spellCheck={false} placeholder="you@example.com" required maxLength={320} disabled={busy !== null} />
            </Field>
            <Field>
              <FieldLabel htmlFor="auth-password">Password</FieldLabel>
              <PasswordInput className={styles.input} id="auth-password" name="password" required minLength={12} maxLength={128}
                autoComplete={register ? "new-password" : "current-password"} disabled={busy !== null}
                aria-describedby={register ? "auth-password-help" : undefined}
                onChange={() => setConfirmationError("")} />
              {register && <FieldDescription id="auth-password-help">Use at least 12 characters.</FieldDescription>}
            </Field>
            {register && <Field data-invalid={!!confirmationError}>
              <FieldLabel htmlFor="auth-confirm-password">Confirm password</FieldLabel>
              <PasswordInput ref={confirmInput} className={styles.input} id="auth-confirm-password" name="confirmPassword"
                required maxLength={128} autoComplete="new-password" disabled={busy !== null}
                aria-invalid={!!confirmationError} aria-describedby={confirmationError ? "auth-confirm-error" : undefined}
                onChange={() => setConfirmationError("")} />
              <FieldError id="auth-confirm-error">{confirmationError}</FieldError>
            </Field>}
            <Field>
              <Button className={styles.submit} type="submit" disabled={busy !== null}>
                {busy === "email" ? (register ? "Creating account…" : "Signing in…") : (register ? "Create account" : "Sign in")}
              </Button>
              <FieldError>{error}</FieldError>
              <FieldDescription className={styles.account}>{register ? "Already have an account? " : "New to Astra? "}
                <Link href={`${register ? "/login" : "/register"}${suffix}`}>{register ? "Sign in" : "Sign up"}</Link>
              </FieldDescription>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
