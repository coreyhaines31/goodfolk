import { cn } from "@/lib/utils";

// The locked logo files from .agents/assets/logo, copied to public/brand. Place them; never redraw
// or recolor. Navy on light grounds, the inverse (paper) file on dark ones.
export function Logo({ variant = "lockup", className }: { variant?: "lockup" | "icon"; className?: string }) {
  const file = variant === "lockup" ? "logo-lockup" : "logo-icon";
  return (
    <span className={cn("inline-flex", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/brand/${file}.svg`} alt="goodfolk" className="h-full w-auto dark:hidden" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/brand/${file}-inverse.svg`} alt="goodfolk" className="hidden h-full w-auto dark:block" />
    </span>
  );
}
