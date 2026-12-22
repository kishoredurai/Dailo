import { AlertTriangleIcon } from "lucide-react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { SocialButtons } from "@/components/auth/social-buttons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getConfiguredSocialProviders } from "@/lib/auth-providers";
import { getSignInProviders } from "@/lib/github-sign-in";
import { getSession } from "@/lib/session";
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
  if (providers.length > 0) return <SocialButtons providers={providers} />;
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

/** Tells newcomers how to get in: a first Google sign-in creates their account, unless the admin closed sign-ups. */
export async function NewcomerHint() {
  await connection();
  if (!getConfiguredSocialProviders().includes("google")) return null;
  return (
    <p className="animate-enter text-center text-sm text-muted-foreground [--stagger:8]">
      {(await signupsOpen())
        ? "New to Dailo? Continue with Google to create your account."
        : "New to Dailo? Ask the admin to add you, then continue with Google."}
    </p>
  );
}
