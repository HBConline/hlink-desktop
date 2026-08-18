export type PendingLocalHost = {
  communityName: string;
};

const PENDING_LOCAL_HOST_KEY = "buzz-pending-local-host.v1";

/** 无标记或标记损坏时返回 null（损坏不抛错，视为无 pending）。 */
export function readPendingLocalHost(): PendingLocalHost | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PENDING_LOCAL_HOST_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as PendingLocalHost).communityName === "string"
    ) {
      return { communityName: (parsed as PendingLocalHost).communityName };
    }
    return null;
  } catch {
    return null;
  }
}

export function setPendingLocalHost(pending: PendingLocalHost): void {
  window.localStorage.setItem(PENDING_LOCAL_HOST_KEY, JSON.stringify(pending));
}

export function clearPendingLocalHost(): void {
  window.localStorage.removeItem(PENDING_LOCAL_HOST_KEY);
}
