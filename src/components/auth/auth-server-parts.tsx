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

/** Shows `children` while people can create their own accounts, and `otherwise` once an admin closes sign-ups. */
export async function IfSignupsOpen({ children, otherwise = null }: { children: React.ReactNode; otherwise?: React.ReactNode }) {
  await connection();
  return (await signupsOpen()) ? children : otherwise;
}
