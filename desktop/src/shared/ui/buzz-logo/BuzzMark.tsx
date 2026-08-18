/**
 * The Hlink wordmark as a plain static SVG — no scripting, no animation.
 * Rendered in `currentColor` so it tints per-theme, and sized by `viewBox`
 * (kept at the original 466x309 canvas so existing aspect-ratio assumptions
 * hold). The old bee mascot silhouette is gone; this is a clean text mark.
 */
export function BuzzMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={["buzz-mark", className].filter(Boolean).join(" ")}
      viewBox="0 0 466 309"
      fill="currentColor"
    >
      <text
        x="233"
        y="154.5"
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
        fontWeight="800"
        fontSize="128"
        letterSpacing="-3"
      >
        Hlink
      </text>
    </svg>
  );
}
