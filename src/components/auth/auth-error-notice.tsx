"use client";

import { CircleAlertIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function AuthErrorNotice() {
  const error = useSearchParams().get("error");
  if (!error) return null;

  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertDescription>
        {error === "oauth"
          ? "That sign-in didn't go through. Please try again."
          : "Something went wrong while signing you in."}
      </AlertDescription>
    </Alert>
  );
}
