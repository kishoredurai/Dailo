"use client";

import { LogOutIcon, UserRoundIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useOutbox } from "@/components/sync/outbox-provider";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UserAvatar } from "@/components/user-avatar";
import { authClient } from "@/lib/auth-client";

type UserMenuProps = { user: { name: string; email: string; image: string | null; isAdmin: boolean } };

export function UserMenu({ user }: UserMenuProps) {
  const outbox = useOutbox();
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const unsynced = outbox.changes.length;

  async function signOut() {
    try {
      const { error } = await authClient.signOut();
      // Work that never reached the server shouldn't stay readable on a device someone else may use next.
      if (!error) outbox.clear();
    } catch {
      toast.error("Couldn't sign out. Check your connection and try again.");
      return;
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full reload drops the router cache and hidden, preserved routes holding this user's data
    window.location.assign("/login");
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full hover:ring-2 hover:ring-primary/40 aria-expanded:ring-2 aria-expanded:ring-primary/40"
            aria-label="Account menu"
          >
            <UserAvatar name={user.name} image={user.image} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span className="truncate text-sm font-medium text-foreground">{user.name}</span>
            <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/profile">
              <UserRoundIcon />
              Profile
            </Link>
          </DropdownMenuItem>
          {user.isAdmin && (
            <DropdownMenuItem asChild>
              <Link href="/admin">
                <UsersIcon />
                Users
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => (unsynced > 0 ? setConfirmingSignOut(true) : void signOut())}>
            <LogOutIcon />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirmingSignOut && unsynced > 0} onOpenChange={setConfirmingSignOut}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out with unsynced changes?</AlertDialogTitle>
            <AlertDialogDescription>
              {unsynced === 1 ? "A change you made hasn't" : `${unsynced} changes you made haven't`} reached Dailo
              yet. Signing out deletes {unsynced === 1 ? "it" : "them"} from this device.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay signed in</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void signOut()}>
              Sign out anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
