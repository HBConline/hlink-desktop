/**
 * Browser-only stub for `@tauri-apps/api/*`.
 *
 * The Hlink frontend assumes the Tauri shell: dozens of modules import
 * `@tauri-apps/api/*` and either call it directly or gate on `isTauri()`. In
 * plain-browser dev (`vite dev`, `just web`) there is no Tauri IPC and every
 * real call throws. Vite aliases every `@tauri-apps/api/*` import to this
 * module in browser mode (`BUZZ_BROWSER=1`), so:
 *
 *   - `isTauri()` returns `false`, which makes the existing `if (isTauri())`
 *     guards throughout the app skip their Tauri calls entirely;
 *   - any *unguarded* call lands on a no-op instead of throwing.
 *
 * The Tauri desktop build (`tauri dev` / `tauri build`) runs without the
 * alias and uses the real package, so nothing here affects the native app.
 */
export function isTauri(): boolean {
  return false;
}

export function invoke<T = unknown>(
  _cmd: string,
  _args?: Record<string, unknown>,
): Promise<T> {
  return Promise.reject(new Error("invoke: unavailable in browser (no Tauri IPC)"));
}

export function listen<T>(
  _event: string,
  _handler: (event: { payload: T }) => void,
): Promise<() => void> {
  return Promise.resolve(() => {});
}

export function emit(_event: string, _payload?: unknown): Promise<void> {
  return Promise.resolve();
}

export type UnlistenFn = () => void;

export class Channel<T> {
  onmessage: ((message: T) => void) | null;

  constructor(callback?: (message: T) => void) {
    this.onmessage = callback ?? null;
  }
}

export enum UserAttentionType {
  Critical = 1,
  Informational = 2,
}

const noopWindow = {
  close: () => Promise.resolve(),
  label: "main",
  requestUserAttention: () => Promise.resolve(),
  setBadgeCount: () => Promise.resolve(),
  setBadgeLabel: () => Promise.resolve(),
  startDragging: () => Promise.resolve(),
  onCloseRequested: () => Promise.resolve(() => {}),
  onFocusChanged: () => Promise.resolve(() => {}),
  listen: () => Promise.resolve(() => {}),
};

export function getCurrentWindow() {
  return noopWindow;
}

export function getCurrentWebview() {
  return noopWindow;
}

export function getVersion(): Promise<string> {
  return Promise.resolve("0.0.0-browser");
}

export function homeDir(): Promise<string> {
  return Promise.resolve("");
}

export function addPluginListener(
  _plugin: string,
  _event: string,
  _cb: (payload: unknown) => void,
): Promise<() => void> {
  return Promise.resolve(() => {});
}

export class Resource {
  id: number;
  private constructor(id: number) {
    this.id = id;
  }
}

export function mockIPC(_handler: unknown): void {}

export function mockWindows(
  _current: unknown,
  _others?: unknown[],
): void {}

export function isTauriAvailable(): boolean {
  return false;
}
