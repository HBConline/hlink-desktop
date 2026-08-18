import type { AcpRuntimeCatalogEntry } from "@/shared/api/types";

/**
 * Availability warning sentence for the agent-definition dialog.
 * Returns null when the runtime is available (no warning to show).
 *
 * Non-empty install hints are appended so a not-installed or
 * adapter-missing runtime tells the user the actual next step (presets
 * always carry one; custom harnesses may leave it empty — guard on the
 * trimmed value to avoid a dangling "X is not installed. ").
 */
export function runtimeAvailabilityWarning(
  runtime: AcpRuntimeCatalogEntry,
): string | null {
  if (runtime.availability === "available") {
    return null;
  }
  const hint = runtime.installHint.trim();
  const withHint = (base: string) => (hint ? `${base} ${hint}` : base);
  switch (runtime.availability) {
    case "adapter_missing":
      return withHint(
        `${runtime.label} CLI 已安装，但缺少 ACP 适配器。`,
      );
    case "adapter_outdated":
      return `${runtime.label} 的 ACP 适配器已过时——请重新安装以继续。`;
    default:
      return runtime.requiresExternalCli
        ? withHint(`${runtime.label} CLI 缺失。`)
        : withHint(`${runtime.label} 未安装。`);
  }
}
