"use client";

import { CameraIcon, Trash2Icon } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { TimezonePicker } from "@/components/profile/timezone-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { UserAvatar } from "@/components/user-avatar";
import { removeProfilePhoto, updateDisplayName, updateTimeZone, uploadProfilePhoto } from "@/lib/actions/profile";
import { AVATAR_SIZE } from "@/lib/avatars";
import { displayNameSchema, MAX_NAME_LENGTH } from "@/lib/profile";

/** Decoding a photo much bigger than this could stall the page, and no camera needs it. */
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

type ProfileDetailsProps = { name: string; email: string; image: string | null; timezone: string; isAdmin: boolean };

export function ProfileDetails({ name, email, image, timezone, isAdmin }: ProfileDetailsProps) {
  const id = useId();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>How you appear in Dailo, and the time zone your days follow.</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <PhotoField name={name} image={image} />
          <NameField name={name} />
          <Field>
            <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
            <Input id={`${id}-email`} type="email" value={email} readOnly className="bg-muted/50 sm:max-w-80" />
            <FieldDescription>
              {isAdmin ? (
                <>
                  You sign in with it. It&apos;s <code className="font-mono">ADMIN_EMAIL</code> in <code className="font-mono">.env</code>.
                </>
              ) : (
                "Ask the admin if it needs to change."
              )}
            </FieldDescription>
          </Field>
          <TimeZoneField timezone={timezone} />
        </FieldGroup>
      </CardContent>
    </Card>
  );
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/** The middle square of the photo, scaled down to AVATAR_SIZE. WebP where the browser can write it, PNG otherwise. */
async function squarePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const size = Math.min(side, AVATAR_SIZE);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas isn't available");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();

  const webp = await toBlob(canvas, "image/webp", 0.86);
  if (webp?.type === "image/webp") return webp;
  const png = await toBlob(canvas, "image/png");
  if (!png) throw new Error("Couldn't encode the photo");
  return png;
}

function PhotoField({ name, image }: { name: string; image: string | null }) {
  const inputRef = useRef<HTMLInputElement>(null);
  // The cropped photo, shown while it uploads and kept afterwards so the avatar doesn't flash back to initials.
  const [preview, setPreview] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const shown = preview ?? image;

  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_SOURCE_BYTES) {
      toast.error("That file is over 25 MB. Pick a smaller photo.");
      return;
    }

    startTransition(async () => {
      const photo = await squarePhoto(file).catch(() => null);
      if (!photo) {
        toast.error("That file couldn't be opened as a photo. Try a JPG or PNG.");
        return;
      }
      setPreview(URL.createObjectURL(photo));
      const form = new FormData();
      form.set("photo", photo, "photo");
      const result = await uploadProfilePhoto(form).catch(() => null);
      if (result?.ok) {
        toast.success("Photo updated");
        return;
      }
      setPreview(null);
      toast.error(result?.error ?? "Couldn't upload your photo. Please try again.");
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await removeProfilePhoto().catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? "Couldn't remove your photo. Please try again.");
        return;
      }
      setPreview(null);
      toast.success("Photo removed");
    });
  }

  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0">
        <UserAvatar name={name} image={shown} className="size-16" fallbackClassName="text-lg" />
        {pending && (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-background/60">
            <Spinner />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => inputRef.current?.click()}>
            <CameraIcon />
            {shown ? "Change photo" : "Upload photo"}
          </Button>
          {shown && (
            <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={remove}>
              <Trash2Icon />
              Remove
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">A JPG, PNG or WebP. The middle of it is cropped to a square.</p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onChange={onPick}
      />
    </div>
  );
}

function NameField({ name }: { name: string }) {
  const id = useId();
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const changed = value.trim() !== name;

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = displayNameSchema.safeParse(value);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }

    startTransition(async () => {
      const result = await updateDisplayName(parsed.data).catch(() => null);
      if (!result?.ok) {
        setError(result?.error ?? "Couldn't save your name. Please try again.");
        return;
      }
      setValue(parsed.data);
      toast.success("Name saved");
    });
  }

  return (
    <form onSubmit={onSubmit}>
      <Field data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor={`${id}-name`}>Display name</FieldLabel>
        <div className="flex gap-2">
          <Input
            id={`${id}-name`}
            name="name"
            autoComplete="name"
            value={value}
            maxLength={MAX_NAME_LENGTH}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-name-message`}
            onChange={(event) => {
              setValue(event.target.value);
              setError(null);
            }}
            className="sm:max-w-80"
          />
          <Button type="submit" variant={changed ? "default" : "outline"} disabled={pending || !changed}>
            {pending && <Spinner />}
            Save
          </Button>
        </div>
        {error ? (
          <FieldError id={`${id}-name-message`}>{error}</FieldError>
        ) : (
          <FieldDescription id={`${id}-name-message`}>Shown in the account menu, and to the admin on the Users page.</FieldDescription>
        )}
      </Field>
    </form>
  );
}

function TimeZoneField({ timezone }: { timezone: string }) {
  const id = useId();
  const [value, setValue] = useState(timezone);
  const [pending, startTransition] = useTransition();

  function change(next: string) {
    const previous = value;
    setValue(next);
    startTransition(async () => {
      const result = await updateTimeZone(next).catch(() => null);
      if (result?.ok) {
        toast.success("Time zone saved");
        return;
      }
      setValue(previous);
      toast.error(result?.error ?? "Couldn't save your time zone. Please try again.");
    });
  }

  return (
    <Field>
      <FieldLabel htmlFor={`${id}-timezone`}>Time zone</FieldLabel>
      <div className="flex items-center gap-2">
        <TimezonePicker id={`${id}-timezone`} value={value} onChange={change} disabled={pending} />
        {pending && <Spinner className="text-muted-foreground" />}
      </div>
      <FieldDescription>When your day starts in Today and Reports, and when reminders arrive.</FieldDescription>
    </Field>
  );
}
