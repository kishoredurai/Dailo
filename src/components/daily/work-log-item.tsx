"use client";

import { CheckIcon, EllipsisIcon, PencilIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";
import { AnimatePresence, motion, useMotionValue, useTransform } from "motion/react";
import { StatusIcon } from "@/components/status-icon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDuration } from "@/lib/duration";
import { cn } from "@/lib/utils";
import { type DayLog, STATUS_LABELS, TASK_STATUSES, type TaskStatus } from "@/lib/work-logs";

/** How far a row must be dragged before letting go triggers its action. */
const SWIPE_THRESHOLD = 96;

const spring = { type: "spring", bounce: 0.15, duration: 0.4 } as const;

export type ViewLog = DayLog & { pending?: boolean };

type WorkLogItemProps = {
  ref?: React.Ref<HTMLLIElement>;
  log: ViewLog;
  swipeEnabled: boolean;
  onToggle: () => void;
  onStatusChange: (status: TaskStatus) => void;
  onEdit: () => void;
  onDelete: () => void;
};

export function WorkLogItem({ ref, log, swipeEnabled, onToggle, onStatusChange, onEdit, onDelete }: WorkLogItemProps) {
  const x = useMotionValue(0);
  const completeOpacity = useTransform(x, [16, SWIPE_THRESHOLD], [0, 1]);
  const deleteOpacity = useTransform(x, [-SWIPE_THRESHOLD, -16], [1, 0]);
  const done = log.status === "DONE";
  const planned = log.status === "TODO";

  return (
    <motion.li
      ref={ref}
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}
      transition={spring}
      className="relative"
    >
      {swipeEnabled && (
        <div aria-hidden className="absolute inset-0 flex items-center justify-between rounded-xl px-4 text-sm font-medium">
          <motion.span style={{ opacity: completeOpacity }} className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
            {done ? <RotateCcwIcon className="size-4" /> : <CheckIcon className="size-4" />}
            {done ? "Reopen" : "Done"}
          </motion.span>
          <motion.span style={{ opacity: deleteOpacity }} className="flex items-center gap-1.5 text-destructive">
            Delete
            <Trash2Icon className="size-4" />
          </motion.span>
        </div>
      )}

      <motion.div
        drag={swipeEnabled && !log.pending ? "x" : false}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.55}
        dragSnapToOrigin
        onDragEnd={(_, info) => {
          if (info.offset.x > SWIPE_THRESHOLD) onToggle();
          else if (info.offset.x < -SWIPE_THRESHOLD) onDelete();
        }}
        style={{ x, touchAction: "pan-y" }}
        className={cn(
          "group relative flex items-center gap-3 rounded-xl bg-card px-3 py-2.5 ring-1 ring-foreground/10 transition-[opacity,box-shadow] hover:shadow-sm",
          log.pending && "opacity-60",
        )}
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={`${done ? "Reopen" : "Complete"} “${log.title}”`}
          onClick={onToggle}
          disabled={log.pending}
          className="-m-1.5 flex size-8 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={log.status}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.4, opacity: 0 }}
              transition={{ type: "spring", bounce: 0.5, duration: 0.35 }}
              className="flex"
            >
              <StatusIcon status={log.status} className="size-5" />
            </motion.span>
          </AnimatePresence>
        </button>

        <button
          type="button"
          onClick={onEdit}
          disabled={log.pending}
          className="min-w-0 flex-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            className={cn(
              "block truncate text-sm transition-colors",
              done && "text-muted-foreground line-through decoration-muted-foreground/40",
            )}
          >
            {log.title}
          </span>
          {(log.notes || log.status === "IN_PROGRESS") && (
            <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              {log.status === "IN_PROGRESS" && <span className="shrink-0 font-medium text-amber-600 dark:text-amber-400">In progress</span>}
              {log.notes && <span className="truncate">{log.notes}</span>}
            </span>
          )}
        </button>

        <span
          className={cn("shrink-0 text-xs tabular-nums", planned ? "text-muted-foreground" : "font-medium")}
          title={planned && log.durationMinutes ? "Planned, not yet logged" : undefined}
        >
          {log.durationMinutes ? `${planned ? "~" : ""}${formatDuration(log.durationMinutes)}` : "–"}
        </span>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={log.pending}
              className="-my-1 -mr-1.5 text-muted-foreground"
              aria-label={`Actions for “${log.title}”`}
            >
              <EllipsisIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onSelect={onEdit}>
              <PencilIcon />
              Edit
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">Status</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={log.status} onValueChange={(value) => onStatusChange(value as TaskStatus)}>
              {TASK_STATUSES.map((status) => (
                <DropdownMenuRadioItem key={status} value={status}>
                  {STATUS_LABELS[status]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2Icon />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </motion.div>
    </motion.li>
  );
}
