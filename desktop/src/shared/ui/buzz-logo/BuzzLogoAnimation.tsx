import type { CSSProperties } from "react";
import "./buzz-logo-animation.css";

export type BuzzLogoAnimationProps = {
  ariaLabel?: string;
  className?: string;
  fullScreen?: boolean;
  loop?: boolean;
  /** Retained for API compatibility; unused since the mascot morph is gone. */
  loopRestSeconds?: number;
  reverse?: boolean;
  showBackground?: boolean;
  style?: CSSProperties;
  /** Retained for API compatibility; the texture filter is gone. */
  textured?: boolean;
  variant?: string;
};

/**
 * The Hlink wordmark. Formerly a bee-mascot SMIL morph animation; the mascot is
 * removed, so this renders the clean static wordmark while keeping the
 * `buzz-logo` wrapper classes (screen centering, background, CSS pulse) intact.
 */
export default function BuzzLogoAnimation({
  ariaLabel = "Hlink 标志动画",
  className = "",
  fullScreen = true,
  showBackground = true,
  style,
}: BuzzLogoAnimationProps) {
  const classes = [
    "buzz-logo",
    fullScreen && "buzz-logo--screen",
    !fullScreen && "buzz-logo--compact",
    showBackground && "buzz-logo--background",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes} style={style} role="img" aria-label={ariaLabel}>
      <svg
        className="buzz-logo__mark"
        viewBox="0 0 466 309"
        width="466"
        height="309"
        aria-hidden="true"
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
    </div>
  );
}
