import { listen } from "@tauri-apps/api/event";

/**
 * True when running inside the Tauri shell (native window).
 *
 * `@tauri-apps/api` calls throw when `window.__TAURI_INTERNALS__` is absent,
 * so browser-only dev (`vite dev`, `just web`) must guard every call. The
 * Tauri desktop build always sets this global.
 */
export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * `listen` that no-ops in plain-browser dev instead of throwing.
 *
 * Returns a Promise resolving to an unlisten fn, matching the real API shape,
 * so callers can keep their existing `.then((fn) => fn())` cleanup.
 */
export function listenSafe<T>(
  event: string,
  handler: (event: { payload: T }) => void,
): Promise<() => void> {
  if (!isTauri()) {
    return Promise.resolve(() => {});
  }
  return listen<T>(event, handler);
}
