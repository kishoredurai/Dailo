"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { ColorPicker } from "@/components/projects/color-picker";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogFooter,
} from "@/components/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import type { FieldErrors } from "@/lib/action-result";
import { createProject, updateProject } from "@/lib/actions/projects";
import { DEFAULT_PROJECT_COLOR, PROJECT_NAME_MAX, projectSlug } from "@/lib/projects";

type EditableProject = { id: string; name: string; colorHex: string };

type ProjectFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project?: EditableProject | null;
};

export function ProjectFormDialog({ open, onOpenChange, project }: ProjectFormDialogProps) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={project ? "Edit project" : "New project"}
      description={project ? "Rename or recolor this project." : "Group related work under a client or initiative."}
    >
      <ProjectForm project={project} onSaved={() => onOpenChange(false)} />
    </ResponsiveDialog>
  );
}

function ProjectForm({ project, onSaved }: { project?: EditableProject | null; onSaved: () => void }) {
  const id = useId();
  const [name, setName] = useState(project?.name ?? "");
  const [colorHex, setColorHex] = useState(project?.colorHex ?? DEFAULT_PROJECT_COLOR);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, startTransition] = useTransition();
  const handle = projectSlug(name);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      try {
        const input = { name, colorHex };
        const result = project ? await updateProject(project.id, input) : await createProject(input);
        if (!result.ok) {
          setErrors(result.fieldErrors ?? {});
          if (!result.fieldErrors) toast.error(result.error);
          return;
        }
        toast.success(project ? "Project updated" : `Created ${name.trim()}`);
        onSaved();
      } catch {
        toast.error("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <ResponsiveDialogBody>
        <FieldGroup>
          <Field data-invalid={errors.name ? true : undefined}>
            <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
            <InputGroup>
              <InputGroupAddon>
                <span className="size-3 rounded-full transition-colors" style={{ backgroundColor: colorHex }} />
              </InputGroupAddon>
              <InputGroupInput
                id={`${id}-name`}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (errors.name) setErrors((current) => ({ ...current, name: undefined }));
                }}
                maxLength={PROJECT_NAME_MAX}
                placeholder="Client Portal"
                aria-invalid={errors.name ? true : undefined}
                autoComplete="off"
                autoFocus
                required
              />
            </InputGroup>
            {errors.name ? (
              <FieldError errors={errors.name.map((message) => ({ message }))} />
            ) : (
              <FieldDescription>
                {handle ? (
                  <>
                    Log work to it with <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">@{handle}</code>
                  </>
                ) : (
                  "You'll log work to it with @name in quick entry."
                )}
              </FieldDescription>
            )}
          </Field>
          <FieldSet>
            <FieldLegend variant="label">Color</FieldLegend>
            <ColorPicker value={colorHex} onChange={setColorHex} />
            {errors.colorHex && <FieldError errors={errors.colorHex.map((message) => ({ message }))} />}
          </FieldSet>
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
          {project ? "Save changes" : "Create project"}
        </Button>
      </ResponsiveDialogFooter>
    </form>
  );
}
