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
