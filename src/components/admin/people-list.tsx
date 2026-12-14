"use client";

import {
  EllipsisIcon,
  KeyRoundIcon,
  LogOutIcon,
  ShieldCheckIcon,
  ShieldIcon,
  ShieldOffIcon,
  Trash2Icon,
  UserCheckIcon,
  UserRoundPenIcon,
  UserXIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useId, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { PasswordInput } from "@/components/auth/password-input";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogFooter,
} from "@/components/responsive-dialog";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { UserAvatar } from "@/components/user-avatar";
import type { ActionResult, FieldErrors } from "@/lib/action-result";
import {
  deleteAccount,
  resetAccountPassword,
  setAccountDisabled,
  setAccountRole,
  signOutAccount,
  updateAccountDetails,
} from "@/lib/actions/admin";
import { SOCIAL_PROVIDER_LABELS } from "@/lib/auth-providers";
import { addDays, formatDateKey, todayKey } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/passwords";
import { MAX_NAME_LENGTH } from "@/lib/profile";
import type { SignInMethods } from "@/lib/queries/account";
import type { ManagedAccount } from "@/lib/queries/admin";
import { cn } from "@/lib/utils";

type OptimisticChange =
  | { type: "role"; id: string; isAdmin: boolean }
  | { type: "disabled"; id: string; disabled: boolean }
  | { type: "delete"; id: string };

function applyChange(accounts: ManagedAccount[], change: OptimisticChange) {
  if (change.type === "delete") return accounts.filter((account) => account.id !== change.id);
  return accounts.map((account) => {
    if (account.id !== change.id) return account;
    return change.type === "role" ? { ...account, isAdmin: change.isAdmin } : { ...account, disabled: change.disabled };
  });
}

const andList = new Intl.ListFormat("en", { type: "conjunction" });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function signInLabel({ hasPassword, providers }: SignInMethods) {
  const methods = [...(hasPassword ? ["Password"] : []), ...providers.map((provider) => SOCIAL_PROVIDER_LABELS[provider])];
  return methods.length > 0 ? andList.format(methods) : "No way to sign in";
}

function dayLabel(key: string, today: string) {
  if (key === today) return "Today";
  if (key === addDays(today, -1)) return "Yesterday";
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return formatDateKey(key, sameYear ? { month: "short", day: "numeric" } : { month: "short", year: "numeric" });
}

function deleteDescription({ name, entryCount, projectCount }: ManagedAccount) {
  const work =
    entryCount > 0 || projectCount > 0
      ? `Their ${plural(entryCount, "entry", "entries")} and ${plural(projectCount, "project", "projects")} are deleted with it.`
      : `${name} hasn't logged any work yet.`;
  return `${work} This can't be undone. To keep their work, disable the account instead.`;
}

type PeopleListProps = {
  accounts: ManagedAccount[];
  currentUserId: string;
  /** Today in the admin's time zone, so server and browser render the same labels. */
  today: string;
  timezone: string;
};

export function PeopleList({ accounts, currentUserId, today, timezone }: PeopleListProps) {
  const [optimisticAccounts, applyOptimistic] = useOptimistic(accounts, applyChange);
  const [, startTransition] = useTransition();
  const [editTarget, setEditTarget] = useState<ManagedAccount | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<ManagedAccount | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ManagedAccount | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  function run(change: OptimisticChange | null, action: () => Promise<ActionResult>, onDone: () => void) {
    startTransition(async () => {
      if (change) applyOptimistic(change);
      const result = await action().catch(() => null);
      if (!result?.ok) toast.error(result?.error ?? "That didn't work. Please try again.");
      else onDone();
    });
  }

  function setAdmin(account: ManagedAccount, isAdmin: boolean) {
    run(
      { type: "role", id: account.id, isAdmin },
      () => setAccountRole(account.id, isAdmin ? "admin" : "user"),
      () => toast.success(isAdmin ? `${account.name} is now an admin` : `${account.name} is no longer an admin`),
    );
  }

  function setDisabled(account: ManagedAccount, disabled: boolean) {
    run(
      { type: "disabled", id: account.id, disabled },
      () => setAccountDisabled(account.id, disabled),
      () => {
        if (!disabled) {
          toast.success(`${account.name} can sign in again`);
          return;
        }
        toast(`Disabled ${account.name}`, {
          description: "They're signed out everywhere and can't sign in until you enable the account.",
          action: { label: "Undo", onClick: () => setDisabled(account, false) },
        });
      },
    );
  }

  function signOut(account: ManagedAccount) {
    run(null, () => signOutAccount(account.id), () => toast.success(`Signed ${account.name} out everywhere`));
  }

  function confirmDelete(account: ManagedAccount) {
    setDeleteOpen(false);
    run(
      { type: "delete", id: account.id },
      () => deleteAccount(account.id),
      () => toast.success(`Deleted ${account.name}'s account`),
    );
  }

  return (
    <>
      <motion.ul layout className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <AnimatePresence initial={false}>
          {optimisticAccounts.map((account) => (
            <AccountRow
              key={account.id}
              account={account}
              isYou={account.id === currentUserId}
              today={today}
              timezone={timezone}
              onEdit={() => {
                setEditTarget(account);
                setEditOpen(true);
              }}
              onResetPassword={() => {
                setResetTarget(account);
                setResetOpen(true);
              }}
              onSetAdmin={(isAdmin) => setAdmin(account, isAdmin)}
              onSetDisabled={(disabled) => setDisabled(account, disabled)}
              onSignOut={() => signOut(account)}
              onDelete={() => {
                setDeleteTarget(account);
                setDeleteOpen(true);
              }}
            />
          ))}
        </AnimatePresence>
      </motion.ul>
      {optimisticAccounts.length === 1 && (
        <p className="mt-3 text-center text-sm text-muted-foreground">
          You&apos;re the only one here. Add people, or let anyone create an account.
        </p>
      )}

      <EditDetailsDialog open={editOpen} onOpenChange={setEditOpen} account={editTarget} />
      <ResetPasswordDialog open={resetOpen} onOpenChange={setResetOpen} account={resetTarget} />

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.name}&apos;s account?</AlertDialogTitle>
            <AlertDialogDescription>{deleteTarget && deleteDescription(deleteTarget)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => deleteTarget && confirmDelete(deleteTarget)}>
              Delete account
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

type AccountActions = {
  onEdit: () => void;
  onResetPassword: () => void;
  onSetAdmin: (isAdmin: boolean) => void;
  onSetDisabled: (disabled: boolean) => void;
  onSignOut: () => void;
  onDelete: () => void;
};

type AccountRowProps = AccountActions & { account: ManagedAccount; isYou: boolean; today: string; timezone: string };

function AccountRow({ account, isYou, today, timezone, ...actions }: AccountRowProps) {
  const dayOf = (iso: string) => todayKey(timezone, new Date(iso));

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.25 }}
      className="overflow-hidden border-b last:border-b-0"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className={cn("flex min-w-0 items-center gap-3 transition-opacity", account.disabled && "opacity-60")}>
          <UserAvatar name={account.name} image={account.image} className="size-10" />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate font-medium">{account.name}</span>
              {isYou && <Badge variant="secondary">You</Badge>}
              {account.isAdmin && (
                <Badge variant="outline">
                  <ShieldIcon />
                  Admin
                </Badge>
              )}
              {account.disabled && <Badge variant="destructive">Disabled</Badge>}
            </div>
            <p className="truncate text-sm text-muted-foreground">{account.email}</p>
            <p className="truncate text-xs text-muted-foreground">
              {signInLabel(account.signIn)} · Joined{" "}
              {formatDateKey(dayOf(account.joinedAt), { month: "short", day: "numeric", year: "numeric" })}
            </p>
          </div>
        </div>
        <dl className="col-span-2 grid grid-cols-3 gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm sm:col-span-1 sm:w-72 sm:bg-transparent sm:p-0">
          <Stat label="This week" value={formatDuration(account.weekMinutes)} />
          <Stat label="All time" value={formatDuration(account.totalMinutes)} />
          <Stat label="Active" value={account.lastActiveAt ? dayLabel(dayOf(account.lastActiveAt), today) : "Never"} />
        </dl>
        <div className="col-start-2 row-start-1 sm:col-start-3">
          {isYou ? (
            <Button variant="ghost" size="icon-sm" asChild>
              <Link href="/profile" aria-label="Edit your profile">
                <UserRoundPenIcon />
              </Link>
            </Button>
          ) : (
            <AccountMenu account={account} {...actions} />
          )}
        </div>
      </div>
    </motion.li>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function AccountMenu({
  account,
  onEdit,
  onResetPassword,
  onSetAdmin,
  onSetDisabled,
  onSignOut,
  onDelete,
}: AccountActions & { account: ManagedAccount }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${account.name}`}>
          <EllipsisIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onSelect={onEdit}>
          <UserRoundPenIcon />
          Edit name and email…
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onResetPassword}>
          <KeyRoundIcon />
          {account.signIn.hasPassword ? "Reset password…" : "Set a password…"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onSetAdmin(!account.isAdmin)}>
          {account.isAdmin ? <ShieldOffIcon /> : <ShieldCheckIcon />}
          {account.isAdmin ? "Remove admin" : "Make admin"}
        </DropdownMenuItem>
        {!account.disabled && (
          <DropdownMenuItem onSelect={onSignOut}>
            <LogOutIcon />
            Sign out everywhere
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onSetDisabled(!account.disabled)}>
          {account.disabled ? <UserCheckIcon /> : <UserXIcon />}
          {account.disabled ? "Enable account" : "Disable account"}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2Icon />
          Delete account…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type AccountDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: ManagedAccount | null;
};

function EditDetailsDialog({ open, onOpenChange, account }: AccountDialogProps) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit name and email"
      description={account && `Let ${account.name} know if you change their email.`}
    >
      {account && <EditDetailsForm key={account.id} account={account} onDone={() => onOpenChange(false)} />}
    </ResponsiveDialog>
  );
}

function EditDetailsForm({ account, onDone }: { account: ManagedAccount; onDone: () => void }) {
  const id = useId();
  const [name, setName] = useState(account.name);
  const [email, setEmail] = useState(account.email);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, startTransition] = useTransition();

  const newName = name.trim();
  const newEmail = email.trim().toLowerCase();
  const changed = newName !== account.name || newEmail !== account.email;
  const clear = (field: string) => setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
  const error = (field: string) => errors[field]?.[0];

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateAccountDetails(account.id, { name, email }).catch(() => null);
      if (!result?.ok) {
        if (result?.fieldErrors) setErrors(result.fieldErrors);
        else toast.error(result?.error ?? "Something went wrong. Please try again.");
        return;
      }
      toast.success(`Saved ${newName}'s details`, {
        description: newEmail !== account.email ? `Their email is now ${newEmail}.` : undefined,
      });
      onDone();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <ResponsiveDialogBody>
        <FieldGroup>
          <Field data-invalid={error("name") ? true : undefined}>
            <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
            <Input
              id={`${id}-name`}
              name="name"
              value={name}
              autoComplete="off"
              maxLength={MAX_NAME_LENGTH}
              required
              autoFocus
              aria-invalid={error("name") ? true : undefined}
              onChange={(event) => {
                setName(event.target.value);
                clear("name");
              }}
            />
            {error("name") && <FieldError>{error("name")}</FieldError>}
          </Field>
          <Field data-invalid={error("email") ? true : undefined}>
            <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
            <Input
              id={`${id}-email`}
              name="email"
              type="email"
              value={email}
              autoComplete="off"
              required
              aria-invalid={error("email") ? true : undefined}
              onChange={(event) => {
                setEmail(event.target.value);
                clear("email");
              }}
            />
            {error("email") ? (
              <FieldError>{error("email")}</FieldError>
            ) : (
              <FieldDescription>
                They stay signed in, and their password and any GitHub or Google sign-in keep working.
              </FieldDescription>
            )}
          </Field>
        </FieldGroup>
      </ResponsiveDialogBody>
      <ResponsiveDialogFooter>
        <ResponsiveDialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </ResponsiveDialogClose>
        <Button type="submit" disabled={pending || !changed}>
          {pending && <Spinner />}
          Save
        </Button>
      </ResponsiveDialogFooter>
    </form>
  );
}

function ResetPasswordDialog({ open, onOpenChange, account }: AccountDialogProps) {
  const hasPassword = account?.signIn.hasPassword ?? true;

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={hasPassword ? "Reset password" : "Set a password"}
      description={
        account &&
        (hasPassword
          ? `Choose a new password for ${account.name} and share it with them. They can change it on their Profile page.`
          : `Give ${account.name} a password so they can also sign in with ${account.email}. Share it with them.`)
      }
    >
      {account && <ResetPasswordForm key={account.id} account={account} onDone={() => onOpenChange(false)} />}
    </ResponsiveDialog>
  );
}

function ResetPasswordForm({ account, onDone }: { account: ManagedAccount; onDone: () => void }) {
  const id = useId();
  const canSignOut = !account.disabled;
  // Adding a password to a GitHub or Google account doesn't need to sign them out.
  const [signOut, setSignOut] = useState(account.signIn.hasPassword);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    const signOutEverywhere = canSignOut && signOut;

    startTransition(async () => {
      const result = await resetAccountPassword(account.id, password, signOutEverywhere).catch(() => null);
      if (!result?.ok) {
        setError(result?.error ?? "Something went wrong. Please try again.");
        return;
      }
      toast.success(`New password set for ${account.name}`, {
        description: signOutEverywhere ? "They're signed out everywhere until they sign in again." : "Share it with them.",
      });
      onDone();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <ResponsiveDialogBody>
        {/* Tells password managers whose login this is, so it isn't saved as the admin's own. */}
        <input type="email" name="username" autoComplete="username" value={account.email} readOnly hidden />
        <FieldGroup>
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor={`${id}-password`}>New password</FieldLabel>
            <PasswordInput
              id={`${id}-password`}
              name="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              required
              autoFocus
              aria-invalid={error ? true : undefined}
              onChange={() => setError(null)}
            />
            {error ? (
              <FieldError>{error}</FieldError>
            ) : (
              <FieldDescription>At least {MIN_PASSWORD_LENGTH} characters.</FieldDescription>
            )}
          </Field>
          {canSignOut && (
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor={`${id}-sign-out`}>Sign them out everywhere</FieldLabel>
                <FieldDescription>They&apos;ll need to sign in again on every device.</FieldDescription>
              </FieldContent>
              <Switch id={`${id}-sign-out`} checked={signOut} onCheckedChange={setSignOut} />
            </Field>
          )}
        </FieldGroup>
      </ResponsiveDialogBody>
      <ResponsiveDialogFooter>
        <ResponsiveDialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </ResponsiveDialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner />}
          {account.signIn.hasPassword ? "Reset password" : "Set password"}
        </Button>
      </ResponsiveDialogFooter>
    </form>
  );
}
