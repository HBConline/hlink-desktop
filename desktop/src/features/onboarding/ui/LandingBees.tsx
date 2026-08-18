import { BuzzMark } from "@/shared/ui/buzz-logo/BuzzMark";

/**
 * Onboarding landing mark. Formerly a field of drifting bee mascots; the
 * mascot is removed, leaving a single subtle Hlink wordmark in the corner.
 */
export function LandingBees() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <span className="absolute left-6 top-12 block w-11 text-[#231E1E]">
        <BuzzMark className="h-auto w-full" />
      </span>
    </div>
  );
}
