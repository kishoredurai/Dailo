import { Logo } from "@/components/logo";
import { FadeIn } from "@/components/motion/fade-in";
import { ThemeToggle } from "@/components/theme";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate flex flex-1 flex-col items-center justify-center overflow-hidden px-4 py-16">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute top-[-12rem] left-1/2 h-[28rem] w-[48rem] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl" />
        <div className="absolute right-[-10rem] bottom-[-12rem] h-[24rem] w-[32rem] rounded-full bg-violet-500/10 blur-3xl" />
      </div>
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <FadeIn className="flex w-full max-w-sm flex-col items-center gap-8">
        <Logo />
        {children}
      </FadeIn>
    </div>
  );
}
