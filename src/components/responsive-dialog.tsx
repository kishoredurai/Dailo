"use client";

import { createContext, useContext } from "react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { DESKTOP_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";

const IsDesktopContext = createContext(true);

type ResponsiveDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description: React.ReactNode;
  className?: string;
  children: React.ReactNode;
};

/** A centered dialog on desktop and a swipeable bottom drawer on phones. */
export function ResponsiveDialog({ open, onOpenChange, title, description, className, children }: ResponsiveDialogProps) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY, true);

  if (isDesktop) {
    return (
      <IsDesktopContext value>
        <Dialog open={open} onOpenChange={onOpenChange}>
          <DialogContent className={cn("sm:max-w-md", className)}>
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </DialogHeader>
            {children}
          </DialogContent>
        </Dialog>
      </IsDesktopContext>
    );
  }

  return (
    <IsDesktopContext value={false}>
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className={className}>
          <DrawerHeader className="text-left">
            <DrawerTitle>{title}</DrawerTitle>
            <DrawerDescription>{description}</DrawerDescription>
          </DrawerHeader>
          {children}
        </DrawerContent>
      </Drawer>
    </IsDesktopContext>
  );
}

export function ResponsiveDialogBody({ className, ...props }: React.ComponentProps<"div">) {
  const isDesktop = useContext(IsDesktopContext);
  return <div className={cn(!isDesktop && "overflow-y-auto px-4", className)} {...props} />;
}

export function ResponsiveDialogFooter(props: React.ComponentProps<"div">) {
  const isDesktop = useContext(IsDesktopContext);
  return isDesktop ? <DialogFooter {...props} /> : <DrawerFooter {...props} />;
}

export function ResponsiveDialogClose(props: React.ComponentProps<typeof DialogClose>) {
  const isDesktop = useContext(IsDesktopContext);
  return isDesktop ? <DialogClose {...props} /> : <DrawerClose {...props} />;
}
