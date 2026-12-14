"use client";

import { useState } from "react";
import { toast } from "sonner";
import { GitHubIcon, GoogleIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { FieldSeparator } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { SOCIAL_PROVIDER_LABELS, type SocialProvider } from "@/lib/auth-providers";
import { welcomePath } from "@/lib/redirects";

const ICONS: Record<SocialProvider, typeof GitHubIcon> = { github: GitHubIcon, google: GoogleIcon };

const separator = <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">Admin sign-in</FieldSeparator>;

/** Everyone but the admin signs in this way, so it comes before the password form. */
export function SocialButtons({ providers }: { providers: SocialProvider[] }) {
  const [pending, setPending] = useState<SocialProvider | null>(null);

  async function signIn(provider: SocialProvider) {
    setPending(provider);
    const { error } = await authClient.signIn.social({
      provider,
      callbackURL: welcomePath(new URLSearchParams(window.location.search).get("next")),
      errorCallbackURL: "/login?error=oauth",
    });
    if (error) {
      toast.error(error.message ?? `Could not continue with ${SOCIAL_PROVIDER_LABELS[provider]}.`);
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex animate-enter flex-col gap-2 [--stagger:3]">
        {providers.map((provider) => {
          const Icon = ICONS[provider];
          return (
            <Button key={provider} variant="outline" size="lg" disabled={pending !== null} onClick={() => signIn(provider)}>
              {pending === provider ? <Spinner /> : <Icon />}
              Continue with {SOCIAL_PROVIDER_LABELS[provider]}
            </Button>
          );
        })}
      </div>
      <div className="animate-enter [--stagger:4]">{separator}</div>
    </div>
  );
}

/** Holds the space of one button while the server checks which providers are set up. */
export function SocialButtonsPlaceholder() {
  return (
    <div aria-hidden className="invisible flex flex-col gap-4">
      <Button variant="outline" size="lg" tabIndex={-1}>
        Google
      </Button>
      {separator}
    </div>
  );
}
