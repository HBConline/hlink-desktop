import type { PersonaSharePublicationResult } from "@/shared/api/tauriPersonas";

/**
 * The confirmation shown after a persona edit is saved.
 *
 * `publicationStatus` is null when the edit did not promise publication, so
 * the copy stays silent about the catalog. When it did, the copy must
 * distinguish a relay-accepted publish from a queued one — a "published"
 * message for an edit still sitting in the outbox is the promise the
 * "Save and publish" button was making falsely.
 */
export function personaSaveNotice(
  displayName: string,
  publicationStatus: PersonaSharePublicationResult["publicationStatus"] | null,
): string {
  switch (publicationStatus) {
    case "published":
      return `已更新 ${displayName} 并将其发布到社区目录。`;
    case "queued":
      return `已更新 ${displayName}。发布到社区目录已排队，将在中继接受更新后显示。`;
    default:
      return `已更新 ${displayName}。`;
  }
}
