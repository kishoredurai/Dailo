"use client";

import { UserPlusIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { PasswordInput } from "@/components/auth/password-input";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogFooter,
} from "@/components/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import type { FieldErrors } from "@/lib/action-result";
import { addAccount } from "@/lib/actions/admin";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/passwords";

export function AddUserButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlusIcon />
        Add user
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title="Add user"
        description="Share the email and password with them. They can sign in right away and change the password on their Profile page."
      >
        <AddUserForm onAdded={() => setOpen(false)} />
      </ResponsiveDialog>
    </>
  );
}

function AddUserForm({ onAdded }: { onAdded: () => void }) {
  const id = useId();
  const [admin, setAdmin] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, startTransition] = useTransition();

  const clear = (field: string) => setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
  const error = (field: string) => errors[field]?.[0];

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = {
      name: String(data.get("name")),
      email: String(data.get("email")),
      password: String(data.get("password")),
      admin,
    };

    startTransition(async () => {
      try {
        const result = await addAccount(input);
        if (!result.ok) {
          setErrors(result.fieldErrors ?? {});
          if (!result.fieldErrors) toast.error(result.error);
          return;
        }
        toast.success(`Added ${input.name.trim()}`, { description: `They can sign in with ${input.email.trim().toLowerCase()}.` });
        onAdded();
      } catch {
        toast.error("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <ResponsiveDialogBody>
        <FieldGroup>
          <Field data-invalid={error("name") ? true : undefined}>
            <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
            <Input
              id={`${id}-name`}
              name="name"
              placeholder="Ada Lovelace"
              autoComplete="off"
              maxLength={100}
              required
              autoFocus
              aria-invalid={error("name") ? true : undefined}
              onChange={() => clear("name")}
            />
            {error("name") && <FieldError>{error("name")}</FieldError>}
          </Field>
          <Field data-invalid={error("email") ? true : undefined}>
            <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
            <Input
              id={`${id}-email`}
              name="email"
              type="email"
              placeholder="ada@example.com"
              autoComplete="off"
              required
              aria-invalid={error("email") ? true : undefined}
              onChange={() => clear("email")}
            />
            {error("email") && <FieldError>{error("email")}</FieldError>}
          </Field>
          <Field data-invalid={error("password") ? true : undefined}>
            <FieldLabel htmlFor={`${id}-password`}>Password</FieldLabel>
            <PasswordInput
              id={`${id}-password`}
              name="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              required
              aria-invalid={error("password") ? true : undefined}
              onChange={() => clear("password")}
            />
            {error("password") ? (
              <FieldError>{error("password")}</FieldError>
            ) : (
              <FieldDescription>At least {MIN_PASSWORD_LENGTH} characters.</FieldDescription>
            )}
          </Field>
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor={`${id}-admin`}>Admin</FieldLabel>
              <FieldDescription>Admins can add, disable and remove people here. They never see anyone&apos;s entries.</FieldDescription>
            </FieldContent>
            <Switch id={`${id}-admin`} checked={admin} onCheckedChange={setAdmin} />
          </Field>
        </FieldGroup>
      </ResponsiveDialogBody>
      <ResponsiveDialogFooter>
        <ResponsiveDialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </ResponsiveDialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner />}
          Add user
        </Button>
      </ResponsiveDialogFooter>
    </form>
  );
}
