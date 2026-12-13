import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { RedirectIfSignedIn, SocialSignIn } from "@/components/auth/auth-server-parts";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <>
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
      <AuthCard title="Create your account" description="Track project work and general tasks in seconds.">
        <RegisterForm />
        <Suspense>
          <SocialSignIn />
        </Suspense>
      </AuthCard>
      <p className="animate-enter text-sm text-muted-foreground [--stagger:8]">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
