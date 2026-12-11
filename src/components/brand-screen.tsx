import { Logo } from "@/components/logo";

// The sign-in and workspace screens are brand moments: paper grain, the lockup, a misregistered
// headline, and a halftone band. The form card inside stays plain.
export function BrandScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="grain relative flex flex-1 flex-col items-center justify-center gap-8 overflow-hidden p-6 md:p-10">
      <div aria-hidden className="halftone pointer-events-none absolute inset-y-0 left-0 w-1/3 opacity-60" />
      <div className="relative flex w-full max-w-sm flex-col gap-6">
        <Logo className="h-8 self-center" />
        <p className="font-display misregister text-center text-2xl leading-tight text-balance">
          Your people, in their own words.
        </p>
        {children}
      </div>
    </div>
  );
}
