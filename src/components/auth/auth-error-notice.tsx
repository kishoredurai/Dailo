"use client";

import { CircleAlertIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ACCOUNT_DISABLED, EMAIL_NOT_VERIFIED, GITHUB_NOT_CONNECTED, SIGNUP_CLOSED } from "@/lib/auth-errors";

// Shows text for codes Dailo knows rather than the URL's error_description, which anyone can write.
// signup_disabled is Better Auth's code when GitHub, which can't create accounts, finds none, and
// account_not_linked when an unverified email matches an account.
const REFUSALS = [
  SIGNUP_CLOSED,
  GITHUB_NOT_CONNECTED,
  { ...GITHUB_NOT_CONNECTED, code: "signup_disabled" },
  EMAIL_NOT_VERIFIED,
  { ...EMAIL_NOT_VERIFIED, code: "account_not_linked" },
  ACCOUNT_DISABLED,
];

export function AuthErrorNotice() {
  const errors = useSearchParams().getAll("error");
  if (errors.length === 0) return null;
  const refusal = REFUSALS.find(({ code }) => errors.includes(code));

  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertDescription>
        {refusal?.message ??
          (errors.includes("oauth")
            ? "That sign-in didn't go through. Please try again."
            : "Something went wrong while signing you in.")}
      </AlertDescription>
    </Alert>
  );
}
