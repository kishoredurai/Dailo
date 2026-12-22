"use client";

import { useId, useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import type { ActionResult } from "@/lib/action-result";
import { setGitHubSignIn, setOidcSignIn, setSignupsOpen } from "@/lib/actions/admin";

/** `configured` when the server has the provider's settings; without them its switch stays off. */
type ProviderSwitch = { configured: boolean; on: boolean };

type SignInSettingsProps = {
  signupsOpen: boolean;
  /** How people join, such as "Google or Keycloak". */
  joinWith: string;
  oidc: ProviderSwitch & { label: string };
  github: ProviderSwitch;
};

export function SignInSettings({ signupsOpen, joinWith, oidc, github }: SignInSettingsProps) {
  return (
    <Card>
      <CardContent>
        <FieldGroup>
          <SettingSwitch
            label={`Anyone can join with ${joinWith}`}
            checked={signupsOpen}
            save={setSignupsOpen}
            describe={(on) =>
              on
                ? `Signing in with ${joinWith} for the first time creates an account.`
                : "Only people you add can sign in. Everyone who already has an account signs in as usual."
            }
            saved={(on) => (on ? `Anyone can join with ${joinWith} now.` : "Sign-ups are closed. Only people you add can sign in.")}
          />
          <FieldSeparator />
          <SettingSwitch
            label={`Sign in with ${oidc.label}`}
            checked={oidc.configured && oidc.on}
            disabled={!oidc.configured}
            save={setOidcSignIn}
            describe={(on) =>
              !oidc.configured
                ? "For Keycloak or another OpenID Connect provider. Needs OIDC_ISSUER, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET on the server first."
                : on
                  ? `Works like Google: people sign in to the account with their ${oidc.label} email, or join with it.`
                  : `Nobody can sign in with ${oidc.label}. Accounts people connected stay connected.`
            }
            saved={(on) =>
              on ? `${oidc.label} sign-in is on. People can join and sign in with it.` : `${oidc.label} sign-in is off.`
            }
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
                  ? `People can connect GitHub on their Profile, then sign in with it. Accounts still start with ${joinWith}.`
                  : `Everyone signs in with ${joinWith}. GitHub accounts people connected stay connected but can't sign in.`
            }
            saved={(on) =>
              on
                ? "GitHub sign-in is on. People can connect it on their Profile."
                : `GitHub sign-in is off. Everyone continues with ${joinWith}.`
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
