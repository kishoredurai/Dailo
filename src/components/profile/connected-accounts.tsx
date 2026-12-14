"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { GitHubIcon, GoogleIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { disconnectAccount } from "@/lib/actions/account";
import { authClient } from "@/lib/auth-client";
import { isSocialProvider, SOCIAL_PROVIDER_LABELS, type SocialProvider } from "@/lib/auth-providers";
import { formatDateKey, todayKey } from "@/lib/dates";
import type { LinkedAccount } from "@/lib/queries/account";
import { cn } from "@/lib/utils";

const ICONS: Record<SocialProvider, typeof GitHubIcon> = { github: GitHubIcon, google: GoogleIcon };

const ENV_PREFIXES: Record<SocialProvider, string> = { github: "GITHUB", google: "GOOGLE" };

// Better Auth's codes on the way back from GitHub or Google. The URL's error_description isn't shown, since anyone can write it.
const LINK_ERRORS: Record<string, (label: string) => string> = {
  account_already_linked_to_different_user: (label) => `That ${label} account is already connected to another Dailo account.`,
  access_denied: (label) => `Connecting ${label} was cancelled.`,
};

export type ProviderStatus = { provider: SocialProvider; configured: boolean; accounts: LinkedAccount[] };

type ConnectedAccountsProps = {
  providers: ProviderStatus[];
  hasPassword: boolean;
  isAdmin: boolean;
  timezone: string;
};

export function ConnectedAccounts({ providers, hasPassword, isAdmin, timezone }: ConnectedAccountsProps) {
  useLinkResult();
  const linkedCount = providers.reduce((count, status) => count + status.accounts.length, 0);
  const canDisconnect = hasPassword || linkedCount > 1;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Connected accounts</CardTitle>
        <CardDescription>Sign in with GitHub or Google instead of typing your password.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {providers.flatMap(({ provider, configured, accounts }) =>
          accounts.length > 0
            ? accounts.map((account) => (
                <LinkedRow key={account.id} account={account} canDisconnect={canDisconnect} timezone={timezone} />
              ))
            : [<UnlinkedRow key={provider} provider={provider} configured={configured} isAdmin={isAdmin} />],
        )}
      </CardContent>
    </Card>
  );
}

/** Tells the person how connecting went once GitHub or Google sends them back here, then tidies the URL. */
function useLinkResult() {
  const params = useSearchParams();
  const router = useRouter();
  const connected = params.get("connected");
  const provider = params.get("provider");
  const error = params.get("error");

  useEffect(() => {
    if (!connected && !error) return;
    if (error) {
      const message =
        provider && isSocialProvider(provider)
          ? (LINK_ERRORS[error]?.(SOCIAL_PROVIDER_LABELS[provider]) ??
            `Couldn't connect ${SOCIAL_PROVIDER_LABELS[provider]}. Please try again.`)
          : "That account couldn't be connected. Please try again.";
      toast.error(message, { id: "link-result", duration: 10_000 });
    } else if (connected && isSocialProvider(connected)) {
      toast.success(`${SOCIAL_PROVIDER_LABELS[connected]} connected. You can sign in with it now.`, { id: "link-result" });
    }
    router.replace("/profile", { scroll: false });
  }, [connected, provider, error, router]);
}

function ProviderRow({
  provider,
  muted = false,
  detail,
  children,
}: {
  provider: SocialProvider;
  muted?: boolean;
  detail: React.ReactNode;
  children?: React.ReactNode;
}) {
  const Icon = ICONS[provider];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-muted", muted && "opacity-50")}>
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="font-medium">{SOCIAL_PROVIDER_LABELS[provider]}</p>
          <p className="text-xs text-muted-foreground">{detail}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function LinkedRow({ account, canDisconnect, timezone }: { account: LinkedAccount; canDisconnect: boolean; timezone: string }) {
  const [pending, startTransition] = useTransition();
  const label = SOCIAL_PROVIDER_LABELS[account.provider];
  const linkedOn = formatDateKey(todayKey(timezone, new Date(account.linkedAt)), { month: "short", day: "numeric", year: "numeric" });

  function disconnect() {
    startTransition(async () => {
      const result = await disconnectAccount(account.id).catch(() => null);
      if (result?.ok) toast.success(`${label} disconnected`);
      else toast.error(result?.error ?? `Couldn't disconnect ${label}. Please try again.`);
    });
  }

  return (
    <ProviderRow
      provider={account.provider}
      detail={canDisconnect ? `Connected on ${linkedOn}` : `Connected on ${linkedOn}. It's your only way to sign in, so set a password before disconnecting it.`}
    >
      <Button variant="ghost" size="sm" disabled={pending || !canDisconnect} onClick={disconnect}>
        {pending && <Spinner />}
        Disconnect
      </Button>
    </ProviderRow>
  );
}

function UnlinkedRow({ provider, configured, isAdmin }: { provider: SocialProvider; configured: boolean; isAdmin: boolean }) {
  const [pending, setPending] = useState(false);
  const label = SOCIAL_PROVIDER_LABELS[provider];

  async function connect() {
    setPending(true);
    const { error } = await authClient.linkSocial({
      provider,
      callbackURL: `/profile?connected=${provider}`,
      errorCallbackURL: `/profile?provider=${provider}`,
    });
    if (error) {
      toast.error(error.message ?? `Couldn't connect ${label}. Please try again.`);
      setPending(false);
    }
  }

  if (!configured) {
    const prefix = ENV_PREFIXES[provider];
    return (
      <ProviderRow
        provider={provider}
        muted
        detail={
          isAdmin ? (
            <>
              Not set up yet. Add <code className="font-mono">{prefix}_CLIENT_ID</code> and{" "}
              <code className="font-mono">{prefix}_CLIENT_SECRET</code> to <code className="font-mono">.env</code> and restart the
              app; the README&apos;s &ldquo;Sign in with GitHub or Google&rdquo; section walks through it.
            </>
          ) : (
            "Not set up on this server."
          )
        }
      />
    );
  }

  return (
    <ProviderRow provider={provider} detail="Not connected">
      <Button variant="outline" size="sm" disabled={pending} onClick={connect}>
        {pending && <Spinner />}
        Connect
      </Button>
    </ProviderRow>
  );
}
