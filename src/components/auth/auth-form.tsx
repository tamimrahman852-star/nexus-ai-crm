"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";

import { useI18n } from "@/components/i18n/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { safeNextPath } from "@/lib/auth/constants";
import { getBrowserClient } from "@/lib/supabase/client";

interface AuthFormProps {
  mode: "login" | "signup";
  configured: boolean;
}

const MIN_PASSWORD_LENGTH = 8;

function friendlyError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) return "That email and password do not match. Check them and try again.";
  if (lower.includes("email not confirmed")) return "Confirm your email first. Check your inbox for the link we sent.";
  if (lower.includes("rate limit") || lower.includes("too many")) return "Too many attempts. Wait a minute and try again.";
  if (lower.includes("already registered")) return "An account with that email already exists. Log in instead.";
  if (lower.includes("password")) return message;
  return message || "Something went wrong. Try again.";
}

export function AuthForm({ mode, configured }: AuthFormProps) {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"));
  const confirmationFailed = searchParams.get("error") === "confirmation";
  const isSignup = mode === "signup";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    confirmationFailed ? "That confirmation link is invalid or has expired. Log in, or sign up again to get a new one." : null,
  );
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const supabase = getBrowserClient();
    if (!supabase) {
      setError("Sign-in is not configured on this deployment. Use the guest demo instead.");
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Enter your email address.");
      return;
    }
    if (isSignup && password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use a password with at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }

    setLoading(true);
    try {
      if (isSignup) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
          },
        });
        if (signUpError) {
          setError(friendlyError(signUpError.message));
          return;
        }
        if (data.session) {
          window.location.assign(next);
          return;
        }
        setNotice("Account created. Check your inbox and select the confirmation link to finish signing up.");
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({ email: trimmedEmail, password });
      if (signInError) {
        setError(friendlyError(signInError.message));
        return;
      }
      // A full navigation lets the server read the fresh session cookie.
      window.location.assign(next);
    } catch {
      setError("The sign-in service could not be reached. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-xl border bg-card p-6 shadow-xs sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">{isSignup ? t("auth.create") : t("auth.welcome")}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {isSignup ? t("auth.createSub") : t("auth.loginSub")}
      </p>

      {!configured && (
        <p role="status" className="mt-5 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
          Accounts are not enabled on this deployment yet, because no Supabase keys are set. The guest demo works without them.
        </p>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        {isSignup && (
          <div>
            <label htmlFor="auth-name" className="mb-1.5 block text-sm font-medium">
              {t("auth.name")}
            </label>
            <Input id="auth-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" disabled={!configured || loading} />
          </div>
        )}

        <div>
          <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium">
            {t("auth.email")}
          </label>
          <Input
            id="auth-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            disabled={!configured || loading}
            required
          />
        </div>

        <div>
          <label htmlFor="auth-password" className="mb-1.5 block text-sm font-medium">
            {t("auth.password")}
          </label>
          <div className="relative">
            <Input
              id="auth-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={isSignup ? "new-password" : "current-password"}
              disabled={!configured || loading}
              className="pr-10"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
          {isSignup && <p className="mt-1 text-xs text-muted-foreground">At least {MIN_PASSWORD_LENGTH} characters.</p>}
        </div>

        {error && (
          <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">
            {notice}
          </p>
        )}

        <Button type="submit" disabled={!configured || loading} className="w-full bg-indigo-600 text-white hover:bg-indigo-500">
          {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {isSignup ? t("auth.signup") : t("auth.login")}
        </Button>
      </form>

      <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        {t("auth.or")}
        <span className="h-px flex-1 bg-border" />
      </div>

      <a href="/demo" className="inline-flex h-9 w-full items-center justify-center rounded-md border bg-background text-sm font-medium shadow-xs transition-colors hover:bg-accent">
        {t("auth.guest")}
      </a>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {isSignup ? t("auth.haveAccount") : t("auth.newHere")}{" "}
        <Link
          href={`${isSignup ? "/login" : "/signup"}${next !== "/dashboard" ? `?next=${encodeURIComponent(next)}` : ""}`}
          className="font-medium text-indigo-600 underline-offset-4 hover:underline dark:text-indigo-400"
        >
          {isSignup ? t("auth.login") : t("auth.createLink")}
        </Link>
      </p>
    </div>
  );
}
