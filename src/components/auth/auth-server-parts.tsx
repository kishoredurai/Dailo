import { redirect } from "next/navigation";
import { connection } from "next/server";
import { SocialButtons } from "@/components/auth/social-buttons";
import { getEnabledSocialProviders } from "@/lib/auth-providers";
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
  const providers = getEnabledSocialProviders();
  if (providers.length === 0) return null;
  return <SocialButtons providers={providers} />;
}

/** Tells newcomers how to get in: a first Google sign-in creates their account, unless the admin closed sign-ups. */
export async function NewcomerHint() {
  await connection();
  if (!getEnabledSocialProviders().includes("google")) return null;
  return (
    <p className="animate-enter text-center text-sm text-muted-foreground [--stagger:8]">
      {(await signupsOpen())
        ? "New to Dailo? Continue with Google to create your account."
        : "New to Dailo? Ask the admin to add you, then continue with Google."}
    </p>
  );
}
