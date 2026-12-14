import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthErrorNotice } from "@/components/auth/auth-error-notice";
import { IfSignupsOpen, RedirectIfSignedIn, SocialSignIn } from "@/components/auth/auth-server-parts";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <>
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
      <AuthCard title="Welcome back" description="Sign in to log today's work.">
        <Suspense>
          <AuthErrorNotice />
        </Suspense>
        <LoginForm />
        <Suspense>
          <SocialSignIn />
        </Suspense>
      </AuthCard>
      <Suspense>
        <IfSignupsOpen>
          <p className="animate-enter text-sm text-muted-foreground [--stagger:7]">
            New to Dailo?{" "}
            <Link href="/register" className="font-medium text-foreground underline-offset-4 hover:underline">
              Create an account
            </Link>
          </p>
        </IfSignupsOpen>
      </Suspense>
    </>
  );
}
