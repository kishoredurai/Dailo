import { AlertTriangleIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AddUserButton } from "@/components/admin/add-user-button";
import { PeopleList } from "@/components/admin/people-list";
import { SignInSettings } from "@/components/admin/sign-in-settings";
import { PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdmin } from "@/lib/admin";
import { getConfiguredSocialProviders } from "@/lib/auth-providers";
import { addDays, startOfIsoWeek, todayKey } from "@/lib/dates";
import { githubSignInOn } from "@/lib/github-sign-in";
import { listAccounts } from "@/lib/queries/admin";
import { signupsOpen } from "@/lib/signups";

export const metadata: Metadata = { title: "Users" };

// The header is inside the boundary too, so people who aren't admins only ever see the 404.
async function UsersAdmin() {
  const admin = await requireAdmin();
  const today = todayKey(admin.timezone);
  const weekStart = startOfIsoWeek(today);
  const [accounts, open, githubOn] = await Promise.all([
    listAccounts({ start: weekStart, end: addDays(weekStart, 6) }),
    signupsOpen(),
    githubSignInOn(),
  ]);
  const configured = getConfiguredSocialProviders();

  return (
    <>
      <PageHeader title="Users" description="Everyone who can sign in to this Dailo. You see how much they log, never what.">
        <AddUserButton />
      </PageHeader>
      <div className="flex animate-enter flex-col gap-4 [--stagger:1]">
        {!configured.includes("google") && (
          <Alert>
            <AlertTriangleIcon />
            <AlertTitle>Google sign-in isn&apos;t set up</AlertTitle>
            <AlertDescription>
              Everyone signs in with Google, you too, so nobody can sign in until it is. Add GOOGLE_CLIENT_ID and
              GOOGLE_CLIENT_SECRET to .env, then run make restart.
            </AlertDescription>
          </Alert>
        )}
        <SignInSettings signupsOpen={open} github={{ configured: configured.includes("github"), on: githubOn }} />
        <PeopleList accounts={accounts} currentUserId={admin.id} today={today} timezone={admin.timezone} />
      </div>
    </>
  );
}

function UsersAdminSkeleton() {
  return (
    <>
      <div className="mb-6 flex flex-col gap-2">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-52 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </>
  );
}

export default function UsersAdminPage() {
  return (
    <Suspense fallback={<UsersAdminSkeleton />}>
      <UsersAdmin />
    </Suspense>
  );
}
