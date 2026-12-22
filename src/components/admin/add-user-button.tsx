"use client";

import { UserPlusIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogFooter,
} from "@/components/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { FieldErrors } from "@/lib/action-result";
import { addAccount } from "@/lib/actions/admin";
import { MAX_NAME_LENGTH } from "@/lib/profile";

/** `joinWith` is how people get in, such as "Google or Keycloak". */
export function AddUserButton({ joinWith }: { joinWith: string }) {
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
        description={`They sign in with ${joinWith} using this email, even while sign-ups are closed.`}
      >
        <AddUserForm joinWith={joinWith} onAdded={() => setOpen(false)} />
      </ResponsiveDialog>
    </>
  );
}

function AddUserForm({ joinWith, onAdded }: { joinWith: string; onAdded: () => void }) {
  const id = useId();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, startTransition] = useTransition();

  const clear = (field: string) => setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
  const error = (field: string) => errors[field]?.[0];

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = { name: String(data.get("name")), email: String(data.get("email")) };

    startTransition(async () => {
      try {
        const result = await addAccount(input);
        if (!result.ok) {
          setErrors(result.fieldErrors ?? {});
          if (!result.fieldErrors) toast.error(result.error);
          return;
        }
        toast.success(`Added ${input.name.trim()}`, {
          description: `They can sign in with ${joinWith} as ${input.email.trim().toLowerCase()}.`,
        });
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
              maxLength={MAX_NAME_LENGTH}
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
              placeholder="ada@gmail.com"
              autoComplete="off"
              required
              aria-invalid={error("email") ? true : undefined}
              onChange={() => clear("email")}
            />
            {error("email") ? (
              <FieldError>{error("email")}</FieldError>
            ) : (
              <FieldDescription>The email of the {joinWith} account they&apos;ll sign in with.</FieldDescription>
            )}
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
