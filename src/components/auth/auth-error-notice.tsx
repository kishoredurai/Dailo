"use client";

import { CircleAlertIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ACCOUNT_DISABLED, SIGNUP_CLOSED } from "@/lib/auth-errors";

// Shows text for codes Dailo knows rather than the URL's error_description, which anyone can write.
const REFUSALS = [SIGNUP_CLOSED, ACCOUNT_DISABLED];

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
