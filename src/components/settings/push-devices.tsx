"use client";

import { BellOffIcon, BellRingIcon, MonitorIcon, SendIcon, ShareIcon, SmartphoneIcon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { removePushSubscription, savePushSubscription, sendTestPush } from "@/lib/actions/push";
import type { PushDevice } from "@/lib/queries/settings";
import { describeDevice } from "@/lib/reminders";

type Support = "checking" | "unsupported" | "install" | "denied" | "ready";

const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone === true);

function base64UrlToBytes(base64Url: string) {
  const base64 = (base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4)).replaceAll("-", "+").replaceAll("_", "/");
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

function sameKey(key: ArrayBuffer | null, expected: Uint8Array) {
  if (!key) return false;
  const actual = new Uint8Array(key);
  return actual.length === expected.length && actual.every((byte, index) => byte === expected[index]);
}

const formatAdded = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const isPhone = (label: string) => /iPhone|iPad|Android/.test(label);

type PushDevicesProps = { devices: PushDevice[]; publicKey: string | null };

export function PushDevices({ devices, publicKey }: PushDevicesProps) {
  const [support, setSupport] = useState<Support>("checking");
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        // iOS only exposes push to web apps opened from the Home Screen.
        if (!cancelled) setSupport(isIos() && !isStandalone() ? "install" : "unsupported");
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      const subscription = await registration.pushManager.getSubscription();
      if (cancelled) return;
      setEndpoint(subscription?.endpoint ?? null);
      setSupport(Notification.permission === "denied" ? "denied" : "ready");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const current = devices.find((device) => device.endpoint === endpoint) ?? null;
  const others = devices.filter((device) => device !== current);

  function enable() {
    if (!publicKey) return;
    startTransition(async () => {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        if (permission === "denied") setSupport("denied");
        toast.error("Notifications weren't allowed.");
        return;
      }
      try {
        const registration = await navigator.serviceWorker.ready;
        const applicationServerKey = base64UrlToBytes(publicKey);
        let subscription = await registration.pushManager.getSubscription();
        if (subscription && !sameKey(subscription.options.applicationServerKey, applicationServerKey)) {
          await subscription.unsubscribe();
          subscription = null;
        }
        subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
        const { endpoint: subscribed, keys } = subscription.toJSON();
        const result = await savePushSubscription(
          { endpoint: subscribed ?? "", keys: { p256dh: keys?.p256dh ?? "", auth: keys?.auth ?? "" } },
          describeDevice(navigator.userAgent, navigator.maxTouchPoints),
        );
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setEndpoint(subscription.endpoint);
        toast.success("Reminders will show up on this device.");
      } catch (error) {
        console.error(error);
        toast.error("This browser couldn't subscribe to notifications. Try again or use another browser.");
      }
    });
  }

  function disable(device: PushDevice) {
    startTransition(async () => {
      const registration = await navigator.serviceWorker.ready;
      await (await registration.pushManager.getSubscription())?.unsubscribe();
      setEndpoint(null);
      const result = await removePushSubscription(device.id);
      if (!result.ok) toast.error(result.error);
      else toast.success("This device won't get reminders anymore.");
    });
  }

  function test(device: PushDevice) {
    setBusyId(device.id);
    startTransition(async () => {
      const result = await sendTestPush(device.id);
      setBusyId(null);
      if (result.ok) toast.success(`Sent to ${device.label}. It should arrive in a few seconds.`);
      else toast.error(result.error);
    });
  }

  function remove(device: PushDevice) {
    setBusyId(device.id);
    startTransition(async () => {
      const result = await removePushSubscription(device.id);
      setBusyId(null);
      if (result.ok) toast.success(`${device.label} won't get reminders anymore.`);
      else toast.error(result.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Push notifications</CardTitle>
        <CardDescription>Reminders appear like any app notification, on phones and computers.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!publicKey ? (
          <Alert>
            <BellOffIcon />
            <AlertTitle>Not set up on this server</AlertTitle>
            <AlertDescription>
              Add NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT to the environment to enable push.
            </AlertDescription>
          </Alert>
        ) : support === "checking" ? (
          <div className="flex h-16 items-center justify-center">
            <Spinner />
          </div>
        ) : support === "install" ? (
          <Alert>
            <ShareIcon />
            <AlertTitle>Add Dailo to your Home Screen first</AlertTitle>
            <AlertDescription>
              On iPhone and iPad, notifications only work in the installed app. Tap Share, then Add to Home Screen, and
              open Dailo from there.
            </AlertDescription>
          </Alert>
        ) : support === "unsupported" ? (
          <Alert>
            <BellOffIcon />
            <AlertTitle>This browser can&apos;t receive push notifications</AlertTitle>
            <AlertDescription>Try Chrome, Edge, Firefox or Safari, or use Telegram or a webhook below.</AlertDescription>
          </Alert>
        ) : support === "denied" && !current ? (
          <Alert>
            <BellOffIcon />
            <AlertTitle>Notifications are blocked</AlertTitle>
            <AlertDescription>Allow notifications for this site in your browser settings, then reload this page.</AlertDescription>
          </Alert>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 transition-colors hover:border-primary/30 hover:bg-muted/30">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={
                  current
                    ? "flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    : "flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
                }
              >
                {current ? <BellRingIcon className="size-4" /> : <BellOffIcon className="size-4" />}
              </span>
              <div className="min-w-0">
                <p className="font-medium">This device</p>
                <p className="truncate text-xs text-muted-foreground">
                  {current ? `${current.label} · reminders on` : "Not receiving reminders"}
                </p>
              </div>
            </div>
            {current ? (
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => test(current)} disabled={pending}>
                  {busyId === current.id ? <Spinner /> : <SendIcon />}
                  Send test
                </Button>
                <Button variant="ghost" size="sm" onClick={() => disable(current)} disabled={pending}>
                  Turn off
                </Button>
              </div>
            ) : (
              <Button size="sm" onClick={enable} disabled={pending}>
                {pending ? <Spinner /> : <BellRingIcon />}
                Turn on for this device
              </Button>
            )}
          </div>
        )}

        {others.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">{current ? "Other devices" : "Connected devices"}</p>
            <ul className="flex flex-col divide-y rounded-lg border">
              <AnimatePresence initial={false}>
                {others.map((device) => (
                  <motion.li
                    key={device.id}
                    layout
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="flex items-center gap-3 overflow-hidden px-3 py-2.5 transition-colors hover:bg-muted/40"
                  >
                    {isPhone(device.label) ? (
                      <SmartphoneIcon className="size-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <MonitorIcon className="size-4 shrink-0 text-muted-foreground" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{device.label}</p>
                      <p className="text-xs text-muted-foreground">Added {formatAdded(device.createdAt)}</p>
                    </div>
                    <Button variant="ghost" size="icon-sm" onClick={() => test(device)} disabled={pending} aria-label={`Send a test to ${device.label}`}>
                      {busyId === device.id ? <Spinner /> : <SendIcon />}
                    </Button>
                    <Button variant="ghost" size="icon-sm" onClick={() => remove(device)} disabled={pending} aria-label={`Remove ${device.label}`}>
                      <XIcon />
                    </Button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
