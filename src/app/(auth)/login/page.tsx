import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthErrorNotice } from "@/components/auth/auth-error-notice";
import { NewcomerHint, RedirectIfSignedIn, SocialSignIn } from "@/components/auth/auth-server-parts";
import { LoginForm } from "@/components/auth/login-form";
import { SocialButtonsPlaceholder } from "@/components/auth/social-buttons";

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
        <Suspense fallback={<SocialButtonsPlaceholder />}>
          <SocialSignIn />
        </Suspense>
        <LoginForm />
      </AuthCard>
      <Suspense>
        <NewcomerHint />
      </Suspense>
    </>
  );
}
