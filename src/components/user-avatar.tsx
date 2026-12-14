import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

type UserAvatarProps = { name: string; image: string | null; className?: string; fallbackClassName?: string };

export function UserAvatar({ name, image, className, fallbackClassName }: UserAvatarProps) {
  return (
    <Avatar className={cn("size-8", className)}>
      {image && <AvatarImage src={image} alt="" />}
      <AvatarFallback className={cn("bg-primary/10 text-xs font-semibold text-primary", fallbackClassName)}>{initials(name)}</AvatarFallback>
    </Avatar>
  );
}
