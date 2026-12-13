import { ZapIcon } from "lucide-react";
import { FadeIn } from "@/components/motion/fade-in";
import { ThemeToggle } from "@/components/theme";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <FadeIn className="flex flex-col items-center gap-4">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/30">
          <ZapIcon className="size-6" />
        </span>
        <h1 className="text-3xl font-semibold tracking-tight">Dailo</h1>
        <p className="max-w-sm text-muted-foreground">
          Daily &amp; weekly work tracker. The workspace is on its way.
        </p>
      </FadeIn>
      <FadeIn delay={0.1}>
        <Button size="lg">Get started</Button>
      </FadeIn>
    </main>
  );
}
