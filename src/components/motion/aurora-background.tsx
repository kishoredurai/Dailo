/** Slowly drifting color fields and a faint dot grid behind the sign-in screens. */
export function AuroraBackground() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute top-[-14rem] left-1/2 h-[30rem] w-[50rem] -translate-x-1/2 rounded-full bg-primary/20 blur-3xl motion-safe:animate-aurora" />
      <div className="absolute right-[-12rem] bottom-[-14rem] h-[26rem] w-[34rem] rounded-full bg-logo-teal/15 blur-3xl motion-safe:animate-aurora-reverse" />
      <div className="absolute bottom-[12%] left-[-12rem] h-[20rem] w-[26rem] rounded-full bg-logo-cyan/10 blur-3xl motion-safe:animate-aurora-slow" />
      <div className="absolute inset-0 [background-image:radial-gradient(var(--color-foreground)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)] opacity-[0.06]" />
    </div>
  );
}

/** The same drifting color, fainter and fixed behind every page of the app, with the dot grid under the header. */
export function PageGlow() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute top-[-18rem] left-1/2 h-[32rem] w-[64rem] -translate-x-1/2 rounded-full bg-primary/[0.07] blur-3xl motion-safe:animate-aurora dark:bg-primary/15" />
      <div className="absolute top-1/3 right-[-16rem] h-[28rem] w-[34rem] rounded-full bg-logo-teal/[0.06] blur-3xl motion-safe:animate-aurora-reverse dark:bg-logo-teal/10" />
      <div className="absolute bottom-[-14rem] left-[-14rem] h-[26rem] w-[34rem] rounded-full bg-logo-cyan/5 blur-3xl motion-safe:animate-aurora-slow dark:bg-logo-cyan/[0.08]" />
      <div className="absolute inset-x-0 top-0 h-[30rem] [background-image:radial-gradient(var(--color-foreground)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)] opacity-[0.04] dark:opacity-[0.06]" />
    </div>
  );
}
