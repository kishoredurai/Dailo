import { Suspense } from "react";
import { DesktopNav, MobileNav } from "@/components/app-nav";
import { Logo } from "@/components/logo";
import { PageGlow } from "@/components/motion/aurora-background";
import { QuickEntryModal } from "@/components/quick-entry-modal";
import { QuickEntryProvider } from "@/components/quick-entry-provider";
import { QuickEntryButton } from "@/components/quick-entry-trigger";
import { ServiceWorkerBridge } from "@/components/service-worker-bridge";
import { OutboxProvider } from "@/components/sync/outbox-provider";
import { ReviewDialog } from "@/components/sync/review-dialog";
import { SyncStatus } from "@/components/sync/sync-status";
import { ThemeToggle } from "@/components/theme";
import { Skeleton } from "@/components/ui/skeleton";
import { UserMenu } from "@/components/user-menu";
import { getQuickEntryData } from "@/lib/queries/quick-entry";
import { requireUser } from "@/lib/session";

async function CurrentUserMenu() {
  const user = await requireUser();
  return <UserMenu user={user} />;
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Not awaited: the modal unwraps it inside its own Suspense boundary, so the shell never waits on it.
  const quickEntryData = getQuickEntryData();

  return (
    <OutboxProvider dataPromise={quickEntryData}>
      <QuickEntryProvider dataPromise={quickEntryData}>
        <PageGlow />
        <div className="flex flex-1 flex-col">
          <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-lg">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 -bottom-px hidden h-px bg-linear-to-r from-transparent via-primary/50 to-transparent dark:block"
            />
            <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-6 px-4">
              <Logo />
              <DesktopNav />
              <div className="ml-auto flex items-center gap-2">
                <SyncStatus />
                <QuickEntryButton />
                <ThemeToggle />
                <Suspense fallback={<Skeleton className="size-8 rounded-full" />}>
                  <CurrentUserMenu />
                </Suspense>
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-28 md:pb-12">{children}</main>
          <MobileNav />
        </div>
        <QuickEntryModal />
        <ReviewDialog />
        <ServiceWorkerBridge />
      </QuickEntryProvider>
    </OutboxProvider>
  );
}
