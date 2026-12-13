"use client";

import { CheckIcon, GlobeIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useSyncExternalStore, useTransition } from "react";
import { PasswordInput } from "@/components/auth/password-input";
import { useShake } from "@/components/motion/use-shake";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { canonicalTimeZone, DEFAULT_TIMEZONE } from "@/lib/dates";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/passwords";
import { welcomePath } from "@/lib/redirects";

const subscribeNoop = () => () => {};
const getBrowserTimeZone = () =>
  canonicalTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? DEFAULT_TIMEZONE;

export function RegisterForm() {
  const router = useRouter();
  const id = useId();
  const timeZone = useSyncExternalStore(subscribeNoop, getBrowserTimeZone, () => null);
  const [formRef, shake] = useShake<HTMLFormElement>();
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);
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
        shake();
        return;
      }
      setCreated(true);
      router.replace(welcomePath(null));
      router.refresh();
    });
  }

  return (
    <form ref={formRef} onSubmit={onSubmit}>
      <FieldGroup>
        <Field className="animate-enter [--stagger:3]">
          <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
          <Input id={`${id}-name`} name="name" autoComplete="name" placeholder="Ada Lovelace" required />
        </Field>
        <Field className="animate-enter [--stagger:4]">
          <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
          <Input id={`${id}-email`} name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
        </Field>
        <Field className="animate-enter [--stagger:5]">
          <FieldLabel htmlFor={`${id}-password`}>Password</FieldLabel>
          <PasswordInput
            id={`${id}-password`}
            name="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            maxLength={MAX_PASSWORD_LENGTH}
            required
          />
          <FieldDescription>At least {MIN_PASSWORD_LENGTH} characters.</FieldDescription>
        </Field>
        {timeZone && (
          <p className="-mt-2 flex items-center gap-1.5 text-xs text-muted-foreground motion-safe:animate-in fade-in">
            <GlobeIcon className="size-3.5" />
            Reminders will use your time zone: <span className="font-medium text-foreground">{timeZone}</span>
          </p>
        )}
        {error && <FieldError className="motion-safe:animate-in fade-in slide-in-from-top-1">{error}</FieldError>}
        <Button type="submit" size="lg" disabled={pending || created} className="animate-enter [--stagger:6]">
          {created ? <CheckIcon className="motion-safe:animate-in zoom-in-50 fade-in" /> : pending && <Spinner />}
          {created ? "Account created" : "Create account"}
        </Button>
      </FieldGroup>
    </form>
  );
}
