import { CheckCircle2Icon, CircleDashedIcon, CircleIcon, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TaskStatus } from "@/lib/work-logs";

export const STATUS_ICONS: Record<TaskStatus, LucideIcon> = {
  TODO: CircleIcon,
  IN_PROGRESS: CircleDashedIcon,
  DONE: CheckCircle2Icon,
};

const STATUS_COLORS: Record<TaskStatus, string> = {
  TODO: "text-muted-foreground",
  IN_PROGRESS: "text-amber-500",
  DONE: "text-emerald-500",
};

export function StatusIcon({ status, className }: { status: TaskStatus; className?: string }) {
  const Icon = STATUS_ICONS[status];
  return <Icon className={cn(STATUS_COLORS[status], className)} aria-hidden />;
}
