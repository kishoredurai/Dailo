import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { IfSignupsOpen, RedirectIfSignedIn, SocialSignIn } from "@/components/auth/auth-server-parts";
import { RegisterForm } from "@/components/auth/register-form";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Create account" };

function SignupsClosed() {
  return (
    <AuthCard title="Sign-ups are closed" description="Ask an admin to add you. They'll give you a password you can change later.">
      <Button size="lg" asChild className="animate-enter [--stagger:3]">
        <Link href="/login">Go to sign in</Link>
      </Button>
    </AuthCard>
  );
}

export default function RegisterPage() {
  return (
    <>
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
      {/* Holds the card's place so the logo doesn't jump while the server checks whether sign-ups are open. */}
      <Suspense fallback={<div className="min-h-114 w-full" />}>
        <IfSignupsOpen otherwise={<SignupsClosed />}>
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
        </IfSignupsOpen>
      </Suspense>
    </>
  );
}
