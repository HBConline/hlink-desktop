export type HuddleAction = "join" | "start";

const HUDDLE_AUDIO_UNAVAILABLE_MESSAGE =
  "此服务器上无法使用会议音频。请联系管理员将其开启。";

function rawErrorMessage(error: unknown): string | null {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  return null;
}

export function formatHuddleActionError(
  error: unknown,
  action: HuddleAction,
): string {
  const message = rawErrorMessage(error)?.trim();
  const normalized = message?.toLowerCase();

  if (
    normalized?.includes("huddle_audio_unavailable") ||
    normalized?.includes("huddle audio unavailable in this deployment")
  ) {
    return HUDDLE_AUDIO_UNAVAILABLE_MESSAGE;
  }

  if (message) {
    return message;
  }

  return action === "join"
    ? "无法加入会议。"
    : "无法开始会议。";
}
