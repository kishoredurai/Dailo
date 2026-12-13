import { AuthBrand } from "@/components/auth/auth-brand";
import { AuroraBackground } from "@/components/motion/aurora-background";
import { ThemeToggle } from "@/components/theme";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate flex flex-1 flex-col items-center justify-center overflow-hidden px-4 py-16">
      <AuroraBackground />
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="flex w-full max-w-sm flex-col items-center gap-8">
        <AuthBrand />
        {children}
      </div>
    </div>
  );
}
