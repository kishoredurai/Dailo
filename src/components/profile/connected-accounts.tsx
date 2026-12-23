"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { PROVIDER_ICONS } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { disconnectAccount } from "@/lib/actions/account";
import { authClient } from "@/lib/auth-client";
import { isPrimaryProvider, type SocialProvider } from "@/lib/auth-providers";
import { formatDateKey, todayKey } from "@/lib/dates";
import type { LinkedAccount } from "@/lib/queries/account";

// Better Auth's codes on the way back from the provider. The URL's error_description isn't shown, since anyone can write it.
const LINK_ERRORS: Record<string, (label: string) => string> = {
  account_already_linked_to_different_user: (label) => `That ${label} account is already connected to another Dailo account.`,
  access_denied: (label) => `Connecting ${label} was cancelled.`,
  unable_to_link_account: (label) => `Couldn't connect ${label}. Check that your email is verified there, then try again.`,
};

/**
 * A provider people can sign in with here, or one the person connected before it was turned off
 * or removed. Those can only be disconnected.
 */
export type ProviderStatus = { provider: SocialProvider; label: string; available: boolean; accounts: LinkedAccount[] };

type ConnectedAccountsProps = {
  providers: ProviderStatus[];
  timezone: string;
};

/** Same rules as disconnectAccount: a login that works is left, and for Google or SSO, another of those. */
function canDisconnect(account: LinkedAccount, providers: ProviderStatus[]) {
  const counts = isPrimaryProvider(account.provider) ? isPrimaryProvider : () => true;
  return providers.some(
    ({ provider, available, accounts }) =>
      available && counts(provider) && accounts.some((other) => other.id !== account.id),
  );
}

export function ConnectedAccounts({ providers, timezone }: ConnectedAccountsProps) {
  useLinkResult(providers);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Connected accounts</CardTitle>
        <CardDescription>The accounts you sign in to Dailo with.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {providers.flatMap(({ provider, label, available, accounts }) =>
          accounts.length > 0
            ? accounts.map((account) => (
                <LinkedRow
                  key={account.id}
                  account={account}
                  label={label}
                  available={available}
                  canDisconnect={canDisconnect(account, providers)}
                  timezone={timezone}
                />
              ))
            : [<UnlinkedRow key={provider} provider={provider} label={label} />],
        )}
      </CardContent>
    </Card>
  );
}

/** Tells the person how connecting went once the provider sends them back here, then tidies the URL. */
function useLinkResult(providers: ProviderStatus[]) {
  const params = useSearchParams();
  const router = useRouter();
  const connected = params.get("connected");
  const provider = params.get("provider");
  const error = params.get("error");

  useEffect(() => {
    if (!connected && !error) return;
    const labelOf = (id: string | null) => providers.find((status) => status.provider === id)?.label;
    if (error) {
      const label = labelOf(provider);
      const message = label
        ? (LINK_ERRORS[error]?.(label) ?? `Couldn't connect ${label}. Please try again.`)
        : "That account couldn't be connected. Please try again.";
      toast.error(message, { id: "link-result", duration: 10_000 });
    } else {
      const label = labelOf(connected);
      if (label) toast.success(`${label} connected. You can sign in with it now.`, { id: "link-result" });
    }
    router.replace("/profile", { scroll: false });
  }, [connected, provider, error, providers, router]);
}

type ProviderRowProps = { provider: SocialProvider; label: string; detail: string; children?: React.ReactNode };

function ProviderRow({ provider, label, detail, children }: ProviderRowProps) {
  const Icon = PROVIDER_ICONS[provider];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 transition-colors hover:border-primary/30 hover:bg-muted/30">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="font-medium">{label}</p>
          <p className="text-xs text-muted-foreground">{detail}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

type LinkedRowProps = {
  account: LinkedAccount;
  label: string;
  available: boolean;
  canDisconnect: boolean;
  timezone: string;
};

function LinkedRow({ account, label, available, canDisconnect, timezone }: LinkedRowProps) {
  const [pending, startTransition] = useTransition();
  const linkedOn = formatDateKey(todayKey(timezone, new Date(account.linkedAt)), { month: "short", day: "numeric", year: "numeric" });

  function disconnect() {
    startTransition(async () => {
      const result = await disconnectAccount(account.id).catch(() => null);
      if (result?.ok) toast.success(`${label} disconnected`);
      else toast.error(result?.error ?? `Couldn't disconnect ${label}. Please try again.`);
    });
  }

  const turnedOff = `Connected on ${linkedOn}. Signing in with ${label} is turned off.`;
  if (!canDisconnect) {
    const detail = available ? `Connected on ${linkedOn}. It's how you sign in.` : turnedOff;
    return <ProviderRow provider={account.provider} label={label} detail={detail} />;
  }

  return (
    <ProviderRow provider={account.provider} label={label} detail={available ? `Connected on ${linkedOn}` : turnedOff}>
      <Button variant="ghost" size="sm" disabled={pending} onClick={disconnect}>
        {pending && <Spinner />}
        Disconnect
      </Button>
    </ProviderRow>
  );
}

function UnlinkedRow({ provider, label }: { provider: SocialProvider; label: string }) {
  const [pending, setPending] = useState(false);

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

  return (
    <ProviderRow provider={provider} label={label} detail="Not connected">
      <Button variant="outline" size="sm" disabled={pending} onClick={connect}>
        {pending && <Spinner />}
        Connect
      </Button>
    </ProviderRow>
  );
}
