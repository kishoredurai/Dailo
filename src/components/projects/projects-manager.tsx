"use client";

import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ChevronDownIcon,
  EllipsisIcon,
  FolderKanbanIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { NewProjectButton } from "@/components/projects/new-project-button";
import { ProjectFormDialog } from "@/components/projects/project-form-dialog";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { deleteProject, setProjectArchived } from "@/lib/actions/projects";
import { formatDateKey } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { projectSlug } from "@/lib/projects";
import type { ProjectWithStats } from "@/lib/queries/projects";
import { cn } from "@/lib/utils";

type OptimisticChange = { type: "archive"; id: string; archived: boolean } | { type: "delete"; id: string };

const spring = { type: "spring", bounce: 0.15, duration: 0.45 } as const;

function applyChange(state: ProjectWithStats[], change: OptimisticChange) {
  if (change.type === "delete") return state.filter((project) => project.id !== change.id);
  return state.map((project) => (project.id === change.id ? { ...project, isArchived: change.archived } : project));
}

export function ProjectsManager({ projects }: { projects: ProjectWithStats[] }) {
  const [optimisticProjects, applyOptimistic] = useOptimistic(projects, applyChange);
  const [, startTransition] = useTransition();
  const [showArchived, setShowArchived] = useState(false);
  const [editTarget, setEditTarget] = useState<ProjectWithStats | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectWithStats | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const active = optimisticProjects.filter((project) => !project.isArchived);
  const archived = optimisticProjects.filter((project) => project.isArchived);

  function setArchived(project: ProjectWithStats, archive: boolean) {
    startTransition(async () => {
      applyOptimistic({ type: "archive", id: project.id, archived: archive });
      const result = await setProjectArchived(project.id, archive).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? "Couldn't update the project. Please try again.");
        return;
      }
      if (archive) {
        toast(`Archived ${project.name}`, {
          description: "It's hidden from quick entry but keeps its history.",
          action: { label: "Undo", onClick: () => setArchived(project, false) },
        });
      }
    });
  }

  function confirmDelete(project: ProjectWithStats) {
    setDeleteOpen(false);
    startTransition(async () => {
      applyOptimistic({ type: "delete", id: project.id });
      const result = await deleteProject(project.id).catch(() => null);
      if (!result?.ok) toast.error(result?.error ?? "Couldn't delete the project. Please try again.");
      else toast.success(`Deleted ${project.name}`);
    });
  }

  const cardHandlers = (project: ProjectWithStats) => ({
    onEdit: () => {
      setEditTarget(project);
      setEditOpen(true);
    },
    onToggleArchive: () => setArchived(project, !project.isArchived),
    onDelete: () => {
      setDeleteTarget(project);
      setDeleteOpen(true);
    },
  });

  if (optimisticProjects.length === 0) {
    return (
      <Empty className="border py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FolderKanbanIcon />
          </EmptyMedia>
          <EmptyTitle>No projects yet</EmptyTitle>
          <EmptyDescription>
            Projects group your work by client or initiative. Log time to one by typing{" "}
            <code className="font-mono text-foreground">@name</code> in quick entry.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <NewProjectButton />
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <LayoutGroup>
      {active.length > 0 ? (
        <motion.ul layout className="relative grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence initial={false} mode="popLayout">
            {active.map((project) => (
              <ProjectCard key={project.id} project={project} {...cardHandlers(project)} />
            ))}
          </AnimatePresence>
        </motion.ul>
      ) : (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          All your projects are archived. Restore one below or create a new one.
        </p>
      )}

      {archived.length > 0 && (
        <motion.section layout="position" className="mt-10">
          <button
            type="button"
            onClick={() => setShowArchived((open) => !open)}
            aria-expanded={showArchived}
            className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronDownIcon className={cn("size-4 transition-transform", !showArchived && "-rotate-90")} />
            Archived
            <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{archived.length}</span>
          </button>
          <AnimatePresence initial={false}>
            {showArchived && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="overflow-hidden"
              >
                <ul className="relative grid gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-3">
                  <AnimatePresence initial={false} mode="popLayout">
                    {archived.map((project) => (
                      <ProjectCard key={project.id} project={project} {...cardHandlers(project)} />
                    ))}
                  </AnimatePresence>
                </ul>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.section>
      )}

      <ProjectFormDialog open={editOpen} onOpenChange={setEditOpen} project={editTarget} />

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.logCount
                ? `Its ${deleteTarget.logCount} ${deleteTarget.logCount === 1 ? "entry stays" : "entries stay"} in your history as general work. `
                : ""}
              This can&apos;t be undone. Archive it instead to keep it out of the way.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => deleteTarget && confirmDelete(deleteTarget)}>
              Delete project
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </LayoutGroup>
  );
}

type ProjectCardProps = {
  ref?: React.Ref<HTMLLIElement>;
  project: ProjectWithStats;
  onEdit: () => void;
  onToggleArchive: () => void;
  onDelete: () => void;
};

function ProjectCard({ ref, project, onEdit, onToggleArchive, onDelete }: ProjectCardProps) {
  return (
    <motion.li
      ref={ref}
      layout
      layoutId={project.id}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={spring}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10 transition-shadow hover:shadow-md",
        project.isArchived && "opacity-75",
      )}
    >
      <div className="h-1 shrink-0" style={{ backgroundColor: project.colorHex }} />
      <div className="flex items-start gap-2 p-4 pb-3">
        <button type="button" onClick={onEdit} className="min-w-0 flex-1 text-left outline-none">
          <span className="absolute inset-0 rounded-xl focus-visible:ring-2" aria-hidden />
          <span className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: project.colorHex }} />
            <span className="truncate font-medium">{project.name}</span>
          </span>
          <span className="mt-1 block truncate font-mono text-xs text-muted-foreground">@{projectSlug(project.name)}</span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="relative -mt-1 -mr-1" aria-label={`Actions for ${project.name}`}>
              <EllipsisIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}>
              <PencilIcon />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onToggleArchive}>
              {project.isArchived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
              {project.isArchived ? "Restore" : "Archive"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2Icon />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <dl className="mt-auto grid grid-cols-2 border-t text-sm">
        <div className="px-4 py-2.5">
          <dt className="text-xs text-muted-foreground">This week</dt>
          <dd className="font-medium tabular-nums">{formatDuration(project.weekMinutes)}</dd>
        </div>
        <div className="border-l px-4 py-2.5">
          <dt className="text-xs text-muted-foreground">All time</dt>
          <dd className="font-medium tabular-nums">{formatDuration(project.totalMinutes)}</dd>
        </div>
      </dl>
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">
        {project.lastWorkedOn
          ? `Last worked ${formatDateKey(project.lastWorkedOn, { month: "short", day: "numeric", year: "numeric" })}`
          : "No work logged yet"}
      </p>
    </motion.li>
  );
}
