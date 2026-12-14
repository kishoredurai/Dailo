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
      else toast.success(next ? "Anyone can join with Google now." : "Sign-ups are closed. Only people you add can sign in.");
    });
  }

  return (
    <Card>
      <CardContent>
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor={`${id}-signups`}>Anyone can join with Google</FieldLabel>
            <FieldDescription>
              {optimisticOpen
                ? "Signing in with Google for the first time creates an account."
                : "Only people you add can sign in. Everyone who already has an account signs in as usual."}
            </FieldDescription>
          </FieldContent>
          <Switch id={`${id}-signups`} checked={optimisticOpen} onCheckedChange={toggle} disabled={pending} />
        </Field>
      </CardContent>
    </Card>
  );
}
