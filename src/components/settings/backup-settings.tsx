"use client";

import {
  AlertTriangleIcon,
  CloudCogIcon,
  CloudIcon,
  CloudUploadIcon,
  DownloadIcon,
  EllipsisIcon,
  FileUpIcon,
  FolderGit2Icon,
  type LucideIcon,
  PencilIcon,
  PlugZapIcon,
  PowerOffIcon,
  ServerIcon,
  UploadIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { FieldErrors } from "@/lib/action-result";
import { disconnectBackup, restoreFromBackup, saveBackupDestination, testBackupConnection } from "@/lib/actions/backup";
import {
  BACKUP_TARGET_LABELS,
  BACKUP_TARGETS,
  type BackupConfigPreview,
  type BackupTarget,
  describeBackupTarget,
} from "@/lib/backup/config";
import type { RestoreSummary } from "@/lib/backup/restore";
import { formatTimestamp } from "@/lib/dates";
import type { BackupSettings as BackupSettingsData } from "@/lib/queries/backup";
import { cn } from "@/lib/utils";

const TARGET_ICONS: Record<BackupTarget, LucideIcon> = { SERVER: CloudCogIcon, GITHUB: FolderGit2Icon, S3: ServerIcon, GCS: CloudIcon };
const TARGET_SHORT_LABELS: Record<BackupTarget, string> = {
  SERVER: "This server",
  GITHUB: "GitHub",
  S3: "S3 · R2 · MinIO",
  GCS: "Google Cloud",
};

type FieldSpec = {
  name: string;
  label: string;
  placeholder?: string;
  description?: React.ReactNode;
  secret?: boolean;
  optional?: boolean;
  multiline?: boolean;
  /** Shares a row with the next half-width field on wider screens. */
  half?: boolean;
};

const FIELDS: Record<BackupTarget, FieldSpec[]> = {
  SERVER: [],
  GITHUB: [
    { name: "owner", label: "Owner", placeholder: "your-username", half: true },
    { name: "repo", label: "Repository", placeholder: "dailo-backups", half: true },
    { name: "branch", label: "Branch", placeholder: "Default branch", optional: true },
    {
      name: "token",
      label: "Access token",
      placeholder: "github_pat_…",
      secret: true,
      description: (
        <>
          A{" "}
          <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
            fine-grained token
          </a>{" "}
          with Contents: Read and write access to just this repository.
        </>
      ),
    },
  ],
  S3: [
    { name: "bucket", label: "Bucket", placeholder: "my-dailo-backups", half: true },
    { name: "region", label: "Region", placeholder: "us-east-1", description: "Cloudflare R2 uses auto.", half: true },
    { name: "accessKeyId", label: "Access key ID", secret: true, half: true },
    { name: "secretAccessKey", label: "Secret access key", secret: true, half: true },
    {
      name: "endpoint",
      label: "Endpoint",
      placeholder: "https://<account>.r2.cloudflarestorage.com",
      optional: true,
      description: "Only for R2, MinIO and other S3-compatible services. Leave empty for AWS.",
    },
  ],
  GCS: [
    { name: "projectId", label: "Project ID", placeholder: "my-project-123", half: true },
    { name: "bucketName", label: "Bucket", placeholder: "my-dailo-backups", half: true },
    {
      name: "serviceAccountJson",
      label: "Service account key",
      placeholder: '{ "type": "service_account", … }',
      secret: true,
      multiline: true,
      description: "The JSON key of a service account with the Storage Object User role on this bucket.",
    },
  ],
};

/** The saved destination's non-secret fields, to edit in place. */
function initialValues(preview: BackupConfigPreview | null): Record<string, string> {
  if (!preview) return {};
  const values: Record<string, string> = {};
  for (const spec of FIELDS[preview.target]) {
    const value = (preview as Record<string, unknown>)[spec.name];
    if (!spec.secret && typeof value === "string") values[spec.name] = value;
  }
  return values;
}

type BackupSettingsProps = BackupSettingsData & { timezone: string };

export function BackupSettings({
  preview,
  unreadableTarget,
  lastBackupAt,
  lastBackupError,
  trusted,
  serverLocation,
  timezone,
}: BackupSettingsProps) {
  const [editing, setEditing] = useState(false);
  const targets = BACKUP_TARGETS.filter((option) => option !== "SERVER" || serverLocation);
  const saved = preview?.target ?? unreadableTarget;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Backups</CardTitle>
        <CardDescription>
          Every night Dailo copies your projects and entries to the storage you pick: JSON you can restore, plus a Markdown report for each
          week.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {unreadableTarget && !preview && (
          <Alert variant="destructive">
            <AlertTriangleIcon />
            <AlertTitle>Saved backup settings couldn&apos;t be read</AlertTitle>
            <AlertDescription>
              The server&apos;s ENCRYPTION_SECRET probably changed since they were saved. Enter them again below.
            </AlertDescription>
          </Alert>
        )}
        {preview && !editing ? (
          <Destination
            preview={preview}
            lastBackupAt={lastBackupAt}
            lastBackupError={lastBackupError}
            timezone={timezone}
            onEdit={() => setEditing(true)}
          />
        ) : (
          <DestinationForm
            preview={preview}
            targets={targets}
            initialTarget={saved && targets.includes(saved) ? saved : targets[0]}
            trusted={trusted}
            serverLocation={serverLocation}
            onClose={preview ? () => setEditing(false) : undefined}
          />
        )}
        <Separator />
        <LocalCopy />
      </CardContent>
    </Card>
  );
}

function Destination({
  preview,
  lastBackupAt,
  lastBackupError,
  timezone,
  onEdit,
}: {
  preview: BackupConfigPreview;
  lastBackupAt: string | null;
  lastBackupError: string | null;
  timezone: string;
  onEdit: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [action, setAction] = useState<"backup" | "test" | "disconnect">();
  const busy = (name: typeof action) => pending && action === name;
  const Icon = TARGET_ICONS[preview.target];

  function backUpNow() {
    setAction("backup");
    startTransition(async () => {
      const response = await fetch("/api/backup/trigger", { method: "POST" }).catch(() => null);
      const body = (await response?.json().catch(() => null)) as { location?: string; error?: string } | null;
      if (response?.ok && body?.location) toast.success(`Backed up to ${body.location}.`);
      else toast.error(body?.error ?? "The backup didn't go through. Try again.");
      router.refresh();
    });
  }

  function test() {
    setAction("test");
    startTransition(async () => {
      const result = await testBackupConnection();
      if (result.ok) toast.success("Connected. Dailo can write to it.");
      else toast.error(result.error);
    });
  }

  function disconnect() {
    setAction("disconnect");
    startTransition(async () => {
      const result = await disconnectBackup();
      if (result.ok) toast.success("Backups are off. Files already uploaded stay where they are.");
      else toast.error(result.error);
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-full",
              lastBackupError ? "bg-destructive/10 text-destructive" : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
            )}
          >
            <Icon className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="font-medium">{BACKUP_TARGET_LABELS[preview.target]}</p>
            <p className="truncate font-mono text-xs text-muted-foreground" title={describeBackupTarget(preview)}>
              {describeBackupTarget(preview)}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" onClick={backUpNow} disabled={pending}>
            {busy("backup") ? <Spinner /> : <CloudUploadIcon />}
            Back up now
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="More backup actions" disabled={pending}>
                {busy("test") || busy("disconnect") ? <Spinner /> : <EllipsisIcon />}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={test}>
                <PlugZapIcon />
                Test connection
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onEdit}>
                <PencilIcon />
                Edit
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={disconnect}>
                <PowerOffIcon />
                Turn off backups
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="text-sm text-muted-foreground">
        {lastBackupError && <p className="text-destructive">Last backup failed: {lastBackupError}</p>}
        {lastBackupAt ? (
          <p>
            {lastBackupError ? "Last successful backup" : "Last backup"}: {formatTimestamp(lastBackupAt, timezone)}
          </p>
        ) : (
          !lastBackupError && <p>No backups yet. The first one runs tonight, or press Back up now.</p>
        )}
      </div>
    </div>
  );
}

function DestinationForm({
  preview,
  targets,
  initialTarget,
  trusted,
  serverLocation,
  onClose,
}: {
  preview: BackupConfigPreview | null;
  targets: BackupTarget[];
  initialTarget: BackupTarget;
  trusted: boolean;
  serverLocation: string | null;
  onClose?: () => void;
}) {
  const id = useId();
  const [target, setTarget] = useState<BackupTarget>(initialTarget);
  const [values, setValues] = useState(() => initialValues(preview));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const keyFileRef = useRef<HTMLInputElement>(null);
  const keepsSecrets = preview?.target === target;

  const setValue = (name: string, value: string) => setValues((current) => ({ ...current, [name]: value }));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const fields = Object.fromEntries(FIELDS[target].map((spec) => [spec.name, values[spec.name] ?? ""]));
    startTransition(async () => {
      const result = await saveBackupDestination(target, fields);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        setFormError(result.fieldErrors ? null : result.error);
        return;
      }
      setErrors({});
      setFormError(null);
      toast.success("Backups are set up. Dailo wrote backups/README.md there to check access.");
      onClose?.();
    });
  }

  async function loadKeyFile(file: File) {
    setValue("serviceAccountJson", await file.text());
  }

  const specs = FIELDS[target];
  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <ToggleGroup
        type="single"
        variant="outline"
        value={target}
        onValueChange={(value) => {
          if (!value) return;
          setTarget(value as BackupTarget);
          setErrors({});
          setFormError(null);
        }}
        aria-label="Backup destination"
        className={cn("grid w-full", targets.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}
      >
        {targets.map((option) => {
          const Icon = TARGET_ICONS[option];
          return (
            <ToggleGroupItem
              key={option}
              value={option}
              className="h-auto flex-col gap-1.5 px-2 py-3 text-xs data-[state=on]:border-primary data-[state=on]:bg-primary/5 sm:text-sm"
            >
              <Icon className="size-5" />
              {TARGET_SHORT_LABELS[option]}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>

      {target === "SERVER" && (
        <div className="flex gap-3 rounded-lg border bg-muted/40 p-3 text-sm">
          <CloudCogIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="flex min-w-0 flex-col gap-1">
            <p>
              Nothing to set up. Dailo keeps your backups in its own Google Cloud bucket, in a folder just for you. Whoever runs this server
              can read them too.
            </p>
            <p className="font-mono text-xs break-all text-muted-foreground">{serverLocation}</p>
          </div>
        </div>
      )}

      <div className="grid gap-4 empty:hidden sm:grid-cols-2">
        {specs.map((spec) => {
          const fieldId = `${id}-${spec.name}`;
          const error = errors[spec.name]?.[0];
          const optional = spec.optional || (spec.secret && keepsSecrets) || (spec.name === "serviceAccountJson" && trusted);
          const placeholder = spec.secret && keepsSecrets ? "Saved · leave blank to keep" : spec.placeholder;
          const common = {
            id: fieldId,
            name: spec.name,
            value: values[spec.name] ?? "",
            placeholder,
            autoComplete: "off",
            spellCheck: false,
            "aria-invalid": error ? true : undefined,
          } as const;
          return (
            <Field key={spec.name} data-invalid={error ? true : undefined} className={spec.half ? undefined : "sm:col-span-2"}>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor={fieldId}>
                  {spec.label}
                  {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
                </FieldLabel>
                {spec.name === "serviceAccountJson" && (
                  <>
                    <Button type="button" variant="link" size="xs" className="h-auto p-0" onClick={() => keyFileRef.current?.click()}>
                      <FileUpIcon />
                      Upload key file
                    </Button>
                    <input
                      ref={keyFileRef}
                      type="file"
                      accept="application/json,.json"
                      className="sr-only"
                      tabIndex={-1}
                      aria-hidden
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (file) void loadKeyFile(file);
                      }}
                    />
                  </>
                )}
              </div>
              {spec.multiline ? (
                <Textarea {...common} rows={4} className="font-mono text-xs" onChange={(event) => setValue(spec.name, event.target.value)} />
              ) : (
                <Input
                  {...common}
                  type={spec.secret ? "password" : "text"}
                  onChange={(event) => setValue(spec.name, event.target.value)}
                />
              )}
              {error ? (
                <FieldError>{error}</FieldError>
              ) : (
                spec.description && (
                  <FieldDescription className="[&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4">
                    {spec.description}
                  </FieldDescription>
                )
              )}
            </Field>
          );
        })}
      </div>

      {formError && (
        <Alert variant="destructive">
          <AlertTriangleIcon />
          <AlertTitle>Couldn&apos;t connect</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : <PlugZapIcon />}
          Save and test
        </Button>
        {onClose && (
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
        )}
        <p className="text-xs text-muted-foreground">Saving writes backups/README.md to check that Dailo can write there.</p>
      </div>
    </form>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function restoreMessage({ projectsAdded, entriesAdded, entriesMerged, entriesSkipped }: RestoreSummary): string {
  if (projectsAdded === 0 && entriesAdded === 0 && entriesMerged === 0) return "Everything in that backup is already here.";
  const added = [
    entriesAdded ? plural(entriesAdded, "entry", "entries") : null,
    projectsAdded ? plural(projectsAdded, "project", "projects") : null,
  ]
    .filter(Boolean)
    .join(" and ");
  return [
    added ? `Restored ${added}.` : null,
    entriesMerged
      ? `${plural(entriesMerged, "entry was", "entries were")} added to the one you already had for that project and day.`
      : null,
    entriesSkipped ? `${plural(entriesSkipped, "entry was", "entries were")} already here.` : null,
  ]
    .filter(Boolean)
    .join(" ");
}

function LocalCopy() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();

  function restore(file: File) {
    const formData = new FormData();
    formData.set("file", file);
    startTransition(async () => {
      const result = await restoreFromBackup(formData);
      if (result.ok) toast.success(restoreMessage(result.data));
      else toast.error(result.error);
    });
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-sm">
        <p className="font-medium">A copy on this device</p>
        <p className="text-muted-foreground">
          Download everything as JSON, or restore a backup. Restoring only adds what&apos;s missing; nothing is overwritten.
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" size="sm" asChild>
          <a href="/api/backup/export" download>
            <DownloadIcon />
            Download
          </a>
        </Button>
        <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={pending}>
          {pending ? <Spinner /> : <UploadIcon />}
          Restore
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept=".json,.gz,application/json,application/gzip"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) restore(file);
          }}
        />
      </div>
    </div>
  );
}
