import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ConnectedAccounts, type ProviderStatus } from "@/components/profile/connected-accounts";
import { PasswordSettings } from "@/components/profile/password-settings";
import { ProfileDetails } from "@/components/profile/profile-details";
import { Skeleton } from "@/components/ui/skeleton";
import { getEnabledSocialProviders, SOCIAL_PROVIDERS } from "@/lib/auth-providers";
import { getLinkedAccounts, getSignInMethods } from "@/lib/queries/account";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Profile" };

async function ProfileSections() {
  const user = await requireUser();
  const [signIn, linked] = await Promise.all([getSignInMethods(user.id), getLinkedAccounts(user.id)]);
  const enabled = getEnabledSocialProviders();
  // People can't set up GitHub or Google themselves, so only admins see the ones that aren't configured.
  const providers: ProviderStatus[] = SOCIAL_PROVIDERS.map((provider) => ({
    provider,
    configured: enabled.includes(provider),
    accounts: linked.filter((account) => account.provider === provider),
  })).filter((status) => user.isAdmin || status.configured || status.accounts.length > 0);

  return (
    <div className="stagger-enter flex max-w-2xl flex-col gap-4">
      <ProfileDetails name={user.name} email={user.email} image={user.image} timezone={user.timezone} isAdmin={user.isAdmin} />
      <PasswordSettings email={user.email} {...signIn} />
      {providers.length > 0 && (
        <ConnectedAccounts providers={providers} hasPassword={signIn.hasPassword} isAdmin={user.isAdmin} timezone={user.timezone} />
      )}
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <Skeleton className="h-96 rounded-xl" />
      <Skeleton className="h-80 rounded-xl" />
      <Skeleton className="h-56 rounded-xl" />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <>
      <PageHeader title="Profile" description="Your name, photo and time zone, your password, and the accounts you sign in with." />
      <Suspense fallback={<ProfileSkeleton />}>
        <ProfileSections />
      </Suspense>
    </>
  );
}
