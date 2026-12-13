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
    <div className="flex animate-enter flex-col gap-4 [--stagger:6]">
      <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">or continue with</FieldSeparator>
      <div className="grid auto-cols-fr grid-flow-col gap-2">
        {providers.map((provider) => {
          const Icon = ICONS[provider];
          return (
            <Button key={provider} variant="outline" disabled={pending !== null} onClick={() => signIn(provider)}>
              {pending === provider ? <Spinner /> : <Icon />}
              {SOCIAL_PROVIDER_LABELS[provider]}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
