"use client";

import { useId, useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { setSignupsOpen } from "@/lib/actions/admin";

export function SignupSettings({ open }: { open: boolean }) {
  const id = useId();
  const [optimisticOpen, setOptimisticOpen] = useOptimistic(open);
  const [pending, startTransition] = useTransition();

  function toggle(next: boolean) {
    startTransition(async () => {
      setOptimisticOpen(next);
      const result = await setSignupsOpen(next).catch(() => null);
      if (!result?.ok) toast.error(result?.error ?? "Couldn't save that. Please try again.");
      else toast.success(next ? "Anyone can create an account now." : "Sign-ups are closed. Only admins can add people.");
    });
  }

  return (
    <Card>
      <CardContent>
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor={`${id}-signups`}>Anyone can create an account</FieldLabel>
            <FieldDescription>
              {optimisticOpen
                ? "The sign-up page is open, and signing in with GitHub or Google creates an account."
                : "Only admins can add people. Everyone who already has an account signs in as usual."}
            </FieldDescription>
          </FieldContent>
          <Switch id={`${id}-signups`} checked={optimisticOpen} onCheckedChange={toggle} disabled={pending} />
        </Field>
      </CardContent>
    </Card>
  );
}
