"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { PasswordInput } from "@/components/auth/password-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { setPassword } from "@/lib/actions/account";
import { authClient } from "@/lib/auth-client";
import { SOCIAL_PROVIDER_LABELS, type SocialProvider } from "@/lib/auth-providers";
import {
  checkNewPassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  type PasswordErrors,
  type PasswordFieldName,
} from "@/lib/passwords";

const FIELD_ORDER: PasswordFieldName[] = ["currentPassword", "newPassword", "confirmPassword"];
const orList = new Intl.ListFormat("en", { type: "disjunction" });

type PasswordSettingsProps = { email: string; hasPassword: boolean; providers: SocialProvider[] };

export function PasswordSettings({ email, hasPassword, providers }: PasswordSettingsProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const linked = providers.length > 0 ? orList.format(providers.map((provider) => SOCIAL_PROVIDER_LABELS[provider])) : null;
  const address = <span className="font-medium text-foreground">{email}</span>;

  useEffect(() => {
    // The card streams in after Next.js has handled the URL hash, so links to #password scroll here themselves.
    if (window.location.hash === "#password") cardRef.current?.scrollIntoView({ block: "start" });
  }, []);

  return (
    <Card ref={cardRef} id="password" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>Password</CardTitle>
        <CardDescription>
          {hasPassword ? (
            <>
              You sign in with {address} and your password{linked && `, or with ${linked}`}.
            </>
          ) : (
            <>
              You sign in with {linked ?? "a linked account"}. Set a password to also sign in with {address}.
            </>
          )}
        </CardDescription>
      </CardHeader>
      {hasPassword ? <ChangePasswordForm email={email} /> : <SetPasswordForm email={email} />}
    </Card>
  );
}

function useFieldErrors() {
  const [errors, setErrors] = useState<PasswordErrors>({});
  const clear = (field: PasswordFieldName) =>
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));

  /** Shows the errors and focuses the first field with one. Returns whether there were any. */
  function report(form: HTMLFormElement, next: PasswordErrors) {
    setErrors(next);
    const first = FIELD_ORDER.find((field) => next[field]);
    if (first) (form.elements.namedItem(first) as HTMLInputElement | null)?.focus();
    return first !== undefined;
  }

  return { errors, clear, report };
}

function ChangePasswordForm({ email }: { email: string }) {
  const id = useId();
  const { errors, clear, report } = useFieldErrors();
  const [signOutOthers, setSignOutOthers] = useState(false);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("currentPassword"));
    const newPassword = String(data.get("newPassword"));
    const confirmPassword = String(data.get("confirmPassword"));
    if (report(form, checkNewPassword({ currentPassword, newPassword, confirmPassword }))) return;

    startTransition(async () => {
      const { error } = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: signOutOthers,
      });
      if (error) {
        if (error.code === "INVALID_PASSWORD") report(form, { currentPassword: "That isn't your current password." });
        else if (error.status === 429) toast.error("Too many attempts. Wait a minute and try again.");
        else toast.error(error.message ?? "Couldn't change your password. Please try again.");
        return;
      }
      form.reset();
      setSignOutOthers(false);
      toast.success(signOutOthers ? "Password changed. Your other devices are signed out." : "Password changed.");
    });
  }

  return (
    <form onSubmit={onSubmit} className="contents">
      <CardContent>
        <UsernameHint email={email} />
        <FieldGroup>
          <PasswordField
            name="currentPassword"
            label="Current password"
            autoComplete="current-password"
            error={errors.currentPassword}
            onEdit={clear}
          />
          <NewPasswordFields errors={errors} onEdit={clear} />
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor={`${id}-sign-out`}>Sign out other devices</FieldLabel>
              <FieldDescription>Anywhere else you&apos;re signed in, like your phone, will ask for the new password.</FieldDescription>
            </FieldContent>
            <Switch id={`${id}-sign-out`} checked={signOutOthers} onCheckedChange={setSignOutOthers} />
          </Field>
        </FieldGroup>
      </CardContent>
      <CardFooter className="justify-end">
        <Button type="submit" disabled={pending}>
          {pending && <Spinner />}
          Change password
        </Button>
      </CardFooter>
    </form>
  );
}

function SetPasswordForm({ email }: { email: string }) {
  const { errors, clear, report } = useFieldErrors();
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const newPassword = String(data.get("newPassword"));
    if (report(form, checkNewPassword({ newPassword, confirmPassword: String(data.get("confirmPassword")) }))) return;

    startTransition(async () => {
      const result = await setPassword(newPassword);
      if (result.ok) toast.success(`Password set. You can now sign in with ${email} too.`);
      else toast.error(result.error);
    });
  }

  return (
    <form onSubmit={onSubmit} className="contents">
      <CardContent>
        <UsernameHint email={email} />
        <NewPasswordFields errors={errors} onEdit={clear} />
      </CardContent>
      <CardFooter className="justify-end">
        <Button type="submit" disabled={pending}>
          {pending && <Spinner />}
          Set password
        </Button>
      </CardFooter>
    </form>
  );
}

/** Tells password managers which saved login the new password belongs to. */
function UsernameHint({ email }: { email: string }) {
  return <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />;
}

function NewPasswordFields({
  errors,
  onEdit,
}: {
  errors: PasswordErrors;
  onEdit: (field: PasswordFieldName) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <PasswordField
        name="newPassword"
        label="New password"
        autoComplete="new-password"
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
        error={errors.newPassword}
        onEdit={onEdit}
      />
      <PasswordField
        name="confirmPassword"
        label="Confirm new password"
        autoComplete="new-password"
        error={errors.confirmPassword}
        onEdit={onEdit}
      />
    </div>
  );
}

function PasswordField({
  name,
  label,
  autoComplete,
  hint,
  error,
  onEdit,
}: {
  name: PasswordFieldName;
  label: string;
  autoComplete: "current-password" | "new-password";
  hint?: string;
  error?: string;
  onEdit: (field: PasswordFieldName) => void;
}) {
  const id = useId();
  const message = error ?? hint;

  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <PasswordInput
        id={id}
        name={name}
        autoComplete={autoComplete}
        required
        minLength={name === "newPassword" ? MIN_PASSWORD_LENGTH : undefined}
        maxLength={MAX_PASSWORD_LENGTH}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? `${id}-message` : undefined}
        onChange={() => onEdit(name)}
      />
      {error ? <FieldError id={`${id}-message`}>{error}</FieldError> : hint && <FieldDescription id={`${id}-message`}>{hint}</FieldDescription>}
    </Field>
  );
}
