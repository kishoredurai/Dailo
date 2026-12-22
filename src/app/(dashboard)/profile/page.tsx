import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ConnectedAccounts, type ProviderStatus } from "@/components/profile/connected-accounts";
import { ProfileDetails } from "@/components/profile/profile-details";
import { Skeleton } from "@/components/ui/skeleton";
import { providerLabels, SOCIAL_PROVIDERS } from "@/lib/auth-providers";
import { getLinkedAccounts } from "@/lib/queries/account";
import { requireUser } from "@/lib/session";
import { getSignInProviders } from "@/lib/sign-in-providers";

export const metadata: Metadata = { title: "Profile" };

async function ProfileSections() {
  const user = await requireUser();
  const [linked, available] = await Promise.all([getLinkedAccounts(user.id), getSignInProviders()]);
  const labels = providerLabels();
  const providers: ProviderStatus[] = SOCIAL_PROVIDERS.map((provider) => ({
    provider,
    label: labels[provider],
    available: available.includes(provider),
    accounts: linked.filter((account) => account.provider === provider),
  })).filter((status) => status.available || status.accounts.length > 0);

  return (
    <div className="stagger-enter flex max-w-2xl flex-col gap-4">
      <ProfileDetails name={user.name} email={user.email} image={user.image} timezone={user.timezone} isAdmin={user.isAdmin} />
      {providers.length > 0 && <ConnectedAccounts providers={providers} timezone={user.timezone} />}
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <Skeleton className="h-96 rounded-xl" />
      <Skeleton className="h-40 rounded-xl" />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <>
      <PageHeader title="Profile" description="Your name, photo and time zone, and how you sign in." />
      <Suspense fallback={<ProfileSkeleton />}>
        <ProfileSections />
      </Suspense>
    </>
  );
}
