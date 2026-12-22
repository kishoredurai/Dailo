"use client";

import { useId, useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import type { ActionResult } from "@/lib/action-result";
import { setGitHubSignIn, setSignupsOpen } from "@/lib/actions/admin";

type SignInSettingsProps = {
  signupsOpen: boolean;
  /** `configured` when the server has GitHub's keys; without them the switch stays off. */
  github: { configured: boolean; on: boolean };
};

export function SignInSettings({ signupsOpen, github }: SignInSettingsProps) {
  return (
    <Card>
      <CardContent>
        <FieldGroup>
          <SettingSwitch
            label="Anyone can join with Google"
            checked={signupsOpen}
            save={setSignupsOpen}
            describe={(on) =>
              on
                ? "Signing in with Google for the first time creates an account."
                : "Only people you add can sign in. Everyone who already has an account signs in as usual."
            }
            saved={(on) => (on ? "Anyone can join with Google now." : "Sign-ups are closed. Only people you add can sign in.")}
          />
          <FieldSeparator />
          <SettingSwitch
            label="Sign in with GitHub"
            checked={github.configured && github.on}
            disabled={!github.configured}
            save={setGitHubSignIn}
            describe={(on) =>
              !github.configured
                ? "Needs GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET on the server first."
                : on
                  ? "People can connect GitHub on their Profile, then sign in with it. Accounts still start with Google."
                  : "Everyone signs in with Google. GitHub accounts people connected stay connected but can't sign in."
            }
            saved={(on) =>
              on ? "GitHub sign-in is on. People can connect it on their Profile." : "GitHub sign-in is off. Everyone continues with Google."
            }
          />
        </FieldGroup>
      </CardContent>
    </Card>
  );
}

type SettingSwitchProps = {
  label: string;
  checked: boolean;
  disabled?: boolean;
  save: (on: boolean) => Promise<ActionResult>;
  describe: (on: boolean) => string;
  saved: (on: boolean) => string;
};

function SettingSwitch({ label, checked, disabled = false, save, describe, saved }: SettingSwitchProps) {
  const id = useId();
  const [optimisticChecked, setOptimisticChecked] = useOptimistic(checked);
  const [pending, startTransition] = useTransition();

  function toggle(next: boolean) {
    startTransition(async () => {
      setOptimisticChecked(next);
      const result = await save(next).catch(() => null);
      if (!result?.ok) toast.error(result?.error ?? "Couldn't save that. Please try again.");
      else toast.success(saved(next));
    });
  }

  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <FieldDescription>{describe(optimisticChecked)}</FieldDescription>
      </FieldContent>
      <Switch id={id} checked={optimisticChecked} onCheckedChange={toggle} disabled={disabled || pending} />
    </Field>
  );
}
