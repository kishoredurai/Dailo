import { AlertTriangleIcon } from "lucide-react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { SocialButtons } from "@/components/auth/social-buttons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { isPrimaryProvider, joinWith, providerLabels } from "@/lib/auth-providers";
import { getSession } from "@/lib/session";
import { getSignInProviders } from "@/lib/sign-in-providers";
import { signupsOpen } from "@/lib/signups";

/** Sends visitors who already have a valid session to their workspace. */
export async function RedirectIfSignedIn() {
  const session = await getSession();
  if (session) redirect("/");
  return null;
}

export async function SocialSignIn() {
  // Read OAuth config per request so a prebuilt image picks up runtime env vars.
  await connection();
  const providers = await getSignInProviders();
  const labels = providerLabels();
  if (providers.length > 0) {
    return <SocialButtons options={providers.map((provider) => ({ provider, label: labels[provider] }))} />;
  }
  return (
    <Alert>
      <AlertTriangleIcon />
      <AlertTitle>Sign-in isn&apos;t set up yet</AlertTitle>
      <AlertDescription>
        Everyone signs in with Google. Whoever runs this Dailo needs to set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.
      </AlertDescription>
    </Alert>
  );
}

/** Tells newcomers how to get in: a first Google or SSO sign-in creates their account, unless the admin closed sign-ups. */
export async function NewcomerHint() {
  await connection();
  const [available, open] = await Promise.all([getSignInProviders(), signupsOpen()]);
  if (!available.some(isPrimaryProvider)) return null;
  const providers = joinWith(available, providerLabels());
  return (
    <p className="animate-enter text-center text-sm text-muted-foreground [--stagger:8]">
      {open
        ? `New to Dailo? Continue with ${providers} to create your account.`
        : `New to Dailo? Ask the admin to add you, then continue with ${providers}.`}
    </p>
  );
}
