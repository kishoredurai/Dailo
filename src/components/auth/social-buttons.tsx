"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PROVIDER_ICONS } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import type { SocialProvider } from "@/lib/auth-providers";
import { welcomePath } from "@/lib/redirects";

/** A way into Dailo, with the name the server gives it. */
export type SignInOption = { provider: SocialProvider; label: string };

/** The only way into Dailo, the admin's too. */
export function SocialButtons({ options }: { options: SignInOption[] }) {
  const [pending, setPending] = useState<SocialProvider | null>(null);

  async function signIn({ provider, label }: SignInOption) {
    setPending(provider);
    const { error } = await authClient.signIn.social({
      provider,
      callbackURL: welcomePath(new URLSearchParams(window.location.search).get("next")),
      errorCallbackURL: "/login?error=oauth",
    });
    if (error) {
      toast.error(error.message ?? `Could not continue with ${label}.`);
      setPending(null);
    }
  }

  return (
    <div className="flex animate-enter flex-col gap-2 [--stagger:3]">
      {options.map((option) => {
        const Icon = PROVIDER_ICONS[option.provider];
        return (
          <Button
            key={option.provider}
            variant="outline"
            size="lg"
            disabled={pending !== null}
            onClick={() => signIn(option)}
          >
            {pending === option.provider ? <Spinner /> : <Icon />}
            Continue with {option.label}
          </Button>
        );
      })}
    </div>
  );
}

/** Holds the space of one button while the server checks which providers are set up. */
export function SocialButtonsPlaceholder() {
  return (
    <div aria-hidden className="invisible flex flex-col">
      <Button variant="outline" size="lg" tabIndex={-1}>
        Google
      </Button>
    </div>
  );
}
