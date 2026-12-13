"use client";

import { EllipsisIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { motion, useMotionValue, useTransform } from "motion/react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDuration } from "@/lib/duration";
import { cn } from "@/lib/utils";
import type { DayLog } from "@/lib/work-logs";

/** How far a row must be dragged before letting go deletes it. */
const SWIPE_THRESHOLD = 96;

const spring = { type: "spring", bounce: 0.15, duration: 0.4 } as const;

export type ViewLog = DayLog & { pending?: boolean };

type WorkLogItemProps = {
  ref?: React.Ref<HTMLLIElement>;
  log: ViewLog;
  swipeEnabled: boolean;
  onEdit: () => void;
  onDelete: () => void;
};

export function WorkLogItem({ ref, log, swipeEnabled, onEdit, onDelete }: WorkLogItemProps) {
  const x = useMotionValue(0);
  const deleteOpacity = useTransform(x, [-SWIPE_THRESHOLD, -16], [1, 0]);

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
        <motion.div
          aria-hidden
          style={{ opacity: deleteOpacity }}
          className="absolute inset-0 flex items-center justify-end gap-1.5 rounded-xl px-4 text-sm font-medium text-destructive"
        >
          Delete
          <Trash2Icon className="size-4" />
        </motion.div>
      )}

      <motion.div
        drag={swipeEnabled && !log.pending ? "x" : false}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0.55, right: 0.05 }}
        dragSnapToOrigin
        onDragEnd={(_, info) => {
          if (info.offset.x < -SWIPE_THRESHOLD) onDelete();
        }}
        style={{ x, touchAction: "pan-y" }}
        className={cn(
          "group relative flex items-center gap-3 rounded-xl bg-card px-3 py-2.5 ring-1 ring-foreground/10 transition-[opacity,box-shadow] hover:shadow-sm",
          log.pending && "opacity-60",
        )}
      >
        <button
          type="button"
          onClick={onEdit}
          disabled={log.pending}
          className="min-w-0 flex-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="block truncate text-sm">{log.title}</span>
          {log.notes && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{log.notes}</span>}
        </button>

        <span className="shrink-0 text-xs font-medium tabular-nums">
          {log.durationMinutes ? formatDuration(log.durationMinutes) : "–"}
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
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onSelect={onEdit}>
              <PencilIcon />
              Edit
            </DropdownMenuItem>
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
