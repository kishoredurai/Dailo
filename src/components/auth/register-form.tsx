"use client";

import { GlobeIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useSyncExternalStore, useTransition } from "react";
import { PasswordInput } from "@/components/auth/password-input";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { canonicalTimeZone, DEFAULT_TIMEZONE } from "@/lib/dates";

const subscribeNoop = () => () => {};
const getBrowserTimeZone = () =>
  canonicalTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? DEFAULT_TIMEZONE;

export function RegisterForm() {
  const router = useRouter();
  const id = useId();
  const timeZone = useSyncExternalStore(subscribeNoop, getBrowserTimeZone, () => null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);

    startTransition(async () => {
      const { error } = await authClient.signUp.email({
        name: String(form.get("name")).trim(),
        email: String(form.get("email")),
        password: String(form.get("password")),
        timezone: getBrowserTimeZone(),
      });
      if (error) {
        setError(error.message ?? "Could not create your account. Please try again.");
        return;
      }
      router.replace("/");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
          <Input id={`${id}-name`} name="name" autoComplete="name" placeholder="Ada Lovelace" required />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
          <Input id={`${id}-email`} name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-password`}>Password</FieldLabel>
          <PasswordInput id={`${id}-password`} name="password" autoComplete="new-password" minLength={8} required />
          <FieldDescription>At least 8 characters.</FieldDescription>
        </Field>
        {timeZone && (
          <p className="-mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
            <GlobeIcon className="size-3.5" />
            Reminders will use your time zone: <span className="font-medium text-foreground">{timeZone}</span>
          </p>
        )}
        {error && <FieldError>{error}</FieldError>}
        <Button type="submit" size="lg" disabled={pending}>
          {pending && <Spinner />}
          Create account
        </Button>
      </FieldGroup>
    </form>
  );
}
