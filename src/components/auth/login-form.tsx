"use client";

import { CheckIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { PasswordInput } from "@/components/auth/password-input";
import { useShake } from "@/components/motion/use-shake";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { welcomePath } from "@/lib/redirects";

export function LoginForm() {
  const router = useRouter();
  const id = useId();
  const [formRef, shake] = useShake<HTMLFormElement>();
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);

    startTransition(async () => {
      const { error } = await authClient.signIn.email({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      if (error) {
        setError(error.message ?? "Could not sign in. Please try again.");
        shake();
        return;
      }
      setSignedIn(true);
      router.replace(welcomePath(new URLSearchParams(window.location.search).get("next")));
      router.refresh();
    });
  }

  return (
    <form ref={formRef} onSubmit={onSubmit}>
      <FieldGroup>
        <Field className="animate-enter [--stagger:3]">
          <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
          <Input id={`${id}-email`} name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
        </Field>
        <Field className="animate-enter [--stagger:4]">
          <FieldLabel htmlFor={`${id}-password`}>Password</FieldLabel>
          <PasswordInput id={`${id}-password`} name="password" autoComplete="current-password" required />
        </Field>
        {error && <FieldError className="motion-safe:animate-in fade-in slide-in-from-top-1">{error}</FieldError>}
        <Button type="submit" size="lg" disabled={pending || signedIn} className="animate-enter [--stagger:5]">
          {signedIn ? <CheckIcon className="motion-safe:animate-in zoom-in-50 fade-in" /> : pending && <Spinner />}
          {signedIn ? "Signed in" : "Sign in"}
        </Button>
      </FieldGroup>
    </form>
  );
}
