"use client";

import { AlertTriangleIcon, MessageCircleIcon as TelegramIcon, SendIcon, WebhookIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { saveTelegramChat, saveWebhook, sendTestAlert } from "@/lib/actions/settings";
import type { AlertChannel } from "@/lib/reminders";

type AlertChannelsProps = {
  telegram: { configured: boolean; botUsername: string | null; chatId: string | null };
  webhookPreview: string | null;
  unreadable: boolean;
};

export function AlertChannels({ telegram, webhookPreview, unreadable }: AlertChannelsProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Other channels</CardTitle>
        <CardDescription>Get the same reminder in Telegram, Slack, Discord or anything that accepts a webhook.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {unreadable && (
          <Alert variant="destructive">
            <AlertTriangleIcon />
            <AlertTitle>Saved channels couldn&apos;t be read</AlertTitle>
            <AlertDescription>
              The server&apos;s ENCRYPTION_SECRET probably changed since they were saved. Enter them again below.
            </AlertDescription>
          </Alert>
        )}
        <TelegramChannel {...telegram} />
        <WebhookChannel preview={webhookPreview} />
      </CardContent>
    </Card>
  );
}

function useChannelActions(channel: AlertChannel) {
  const [pending, startTransition] = useTransition();
  const [testing, setTesting] = useState(false);

  function test() {
    setTesting(true);
    startTransition(async () => {
      const result = await sendTestAlert(channel);
      setTesting(false);
      if (result.ok) toast.success("Test sent. Check that it arrived.");
      else toast.error(result.error);
    });
  }

  return { pending, testing, test, startTransition };
}

function ConnectedRow({
  icon,
  title,
  detail,
  testing,
  pending,
  onTest,
  onDisconnect,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
  testing: boolean;
  pending: boolean;
  onTest: () => void;
  onDisconnect: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 transition-colors hover:border-primary/30 hover:bg-muted/30">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          {icon}
        </span>
        <div className="min-w-0">
          <p className="font-medium">{title}</p>
          <p className="truncate font-mono text-xs text-muted-foreground">{detail}</p>
        </div>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onTest} disabled={pending}>
          {testing ? <Spinner /> : <SendIcon />}
          Send test
        </Button>
        <Button variant="ghost" size="sm" onClick={onDisconnect} disabled={pending}>
          Disconnect
        </Button>
      </div>
    </div>
  );
}

function TelegramChannel({ configured, botUsername, chatId }: AlertChannelsProps["telegram"]) {
  const id = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { pending, testing, test, startTransition } = useChannelActions("telegram");

  function connect(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveTelegramChat(value);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setValue("");
      toast.success("Telegram connected. Send a test to make sure the bot can reach you.");
    });
  }

  function disconnect() {
    startTransition(async () => {
      const result = await saveTelegramChat(null);
      if (result.ok) toast.success("Telegram disconnected.");
      else toast.error(result.error);
    });
  }

  if (!configured) {
    return (
      <div className="flex items-start gap-3 text-sm text-muted-foreground">
        <TelegramIcon className="mt-0.5 size-4 shrink-0" />
        <p>Telegram reminders need a bot token on the server (TELEGRAM_BOT_TOKEN from @BotFather).</p>
      </div>
    );
  }

  if (chatId) {
    return (
      <ConnectedRow
        icon={<TelegramIcon className="size-4" />}
        title="Telegram"
        detail={`Chat ${chatId}`}
        testing={testing}
        pending={pending}
        onTest={test}
        onDisconnect={disconnect}
      />
    );
  }

  const bot = botUsername ? `@${botUsername}` : "the Dailo bot";
  return (
    <form onSubmit={connect} className="flex flex-col gap-3">
      <div className="flex items-center gap-2 font-medium">
        <TelegramIcon className="size-4 text-sky-500" />
        Telegram
      </div>
      <ol className="ml-5 list-decimal space-y-1 text-sm text-muted-foreground">
        <li>
          Open{" "}
          {botUsername ? (
            <a href={`https://t.me/${botUsername}`} target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-4">
              {bot}
            </a>
          ) : (
            bot
          )}{" "}
          in Telegram and press Start.
        </li>
        <li>
          Message{" "}
          <a href="https://t.me/userinfobot" target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-4">
            @userinfobot
          </a>{" "}
          to get your chat ID.
        </li>
        <li>Paste the ID here.</li>
      </ol>
      <Field data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor={`${id}-chat`} className="sr-only">
          Telegram chat ID
        </FieldLabel>
        <div className="flex gap-2">
          <Input
            id={`${id}-chat`}
            inputMode="numeric"
            placeholder="123456789"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-invalid={error ? true : undefined}
            className="sm:max-w-56"
          />
          <Button type="submit" disabled={pending || !value.trim()}>
            {pending && <Spinner />}
            Connect
          </Button>
        </div>
        {error && <FieldError>{error}</FieldError>}
      </Field>
    </form>
  );
}

function WebhookChannel({ preview }: { preview: string | null }) {
  const id = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { pending, testing, test, startTransition } = useChannelActions("webhook");

  function save(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveWebhook(value);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setValue("");
      toast.success("Webhook saved. Send a test to check it.");
    });
  }

  function disconnect() {
    startTransition(async () => {
      const result = await saveWebhook(null);
      if (result.ok) toast.success("Webhook removed.");
      else toast.error(result.error);
    });
  }

  if (preview) {
    return (
      <ConnectedRow
        icon={<WebhookIcon className="size-4" />}
        title="Webhook"
        detail={preview}
        testing={testing}
        pending={pending}
        onTest={test}
        onDisconnect={disconnect}
      />
    );
  }

  return (
    <form onSubmit={save}>
      <Field data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor={`${id}-url`} className="flex items-center gap-2">
          <WebhookIcon className="size-4 text-muted-foreground" />
          Webhook
        </FieldLabel>
        <div className="flex gap-2">
          <Input
            id={`${id}-url`}
            type="url"
            inputMode="url"
            placeholder="https://hooks.slack.com/services/…"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-invalid={error ? true : undefined}
          />
          <Button type="submit" disabled={pending || !value.trim()}>
            {pending && <Spinner />}
            Save
          </Button>
        </div>
        {error ? (
          <FieldError>{error}</FieldError>
        ) : (
          <FieldDescription>
            Slack and Discord incoming webhooks work as they are. Other services receive JSON with text, url and event fields.
          </FieldDescription>
        )}
      </Field>
    </form>
  );
}
