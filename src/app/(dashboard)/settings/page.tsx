import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { AlertChannels } from "@/components/settings/alert-channels";
import { BackupSettings } from "@/components/settings/backup-settings";
import { PasswordSettings } from "@/components/settings/password-settings";
import { PushDevices } from "@/components/settings/push-devices";
import { ReminderSettings } from "@/components/settings/reminder-settings";
import { Skeleton } from "@/components/ui/skeleton";
import { isTelegramConfigured, telegramBotUsername } from "@/lib/alerts";
import { vapidPublicKey } from "@/lib/push";
import { getSignInMethods } from "@/lib/queries/account";
import { getBackupSettings } from "@/lib/queries/backup";
import { getSettings } from "@/lib/queries/settings";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };

async function SettingsSections() {
  const user = await requireUser();
  const [settings, backup, botUsername, signIn] = await Promise.all([
    getSettings(user.id),
    getBackupSettings(user.id),
    telegramBotUsername(),
    getSignInMethods(user.id),
  ]);
  const hasChannels = settings.devices.length > 0 || Boolean(settings.telegramChatId || settings.webhookPreview);

  return (
    <div className="stagger-enter flex max-w-2xl flex-col gap-4">
      <ReminderSettings
        reminderEnabled={settings.reminderEnabled}
        reminderTime={settings.reminderTime}
        timezone={settings.timezone}
        lastReminderSentAt={settings.lastReminderSentAt}
        hasChannels={hasChannels}
      />
      <PushDevices devices={settings.devices} publicKey={vapidPublicKey()} />
      <AlertChannels
        telegram={{ configured: isTelegramConfigured(), botUsername, chatId: settings.telegramChatId }}
        webhookPreview={settings.webhookPreview}
        unreadable={settings.alertConfigUnreadable}
      />
      <BackupSettings {...backup} timezone={settings.timezone} />
      <PasswordSettings email={user.email} {...signIn} />
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <Skeleton className="h-72 rounded-xl" />
      <Skeleton className="h-40 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
      <Skeleton className="h-80 rounded-xl" />
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Reminders to log your work, backups of everything you log, and your password." />
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsSections />
      </Suspense>
    </>
  );
}
