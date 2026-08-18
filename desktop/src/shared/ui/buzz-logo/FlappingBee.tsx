import { BuzzMark } from "./BuzzMark";

/**
 * The Hlink wordmark. Formerly the animated bee mark with flapping wings; the
 * mascot is removed, so this is now just the static {@link BuzzMark} wordmark.
 * The name is kept so existing import sites don't churn.
 */
export function FlappingBee({ className }: { className?: string }) {
  return <BuzzMark className={className} />;
}
