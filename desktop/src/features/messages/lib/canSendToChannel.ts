import { canManageMessageForCurrentUser } from "@/features/messages/lib/canManageMessage";
import type { TimelineMessage } from "@/features/messages/types";
import { KIND_STREAM_MESSAGE } from "@/shared/constants/kinds";
import type { UserProfileLookup } from "@/features/profile/lib/identity";

export function canSendMessageToChannel(
  message: TimelineMessage,
  currentPubkey: string | undefined,
  profiles: UserProfileLookup | undefined,
): boolean {
  return (
    message.kind === KIND_STREAM_MESSAGE &&
    !message.pending &&
    canManageMessageForCurrentUser(message, currentPubkey, profiles)
  );
}

export function assertCanSendMessageToChannel(
  message: TimelineMessage,
  currentPubkey: string | undefined,
  profiles: UserProfileLookup | undefined,
): void {
  if (message.kind !== KIND_STREAM_MESSAGE) {
    throw new Error(
      "只有普通频道消息可以发送到频道。",
    );
  }
  if (message.pending) {
    throw new Error("请先等待消息发送完成。");
  }
  if (!canManageMessageForCurrentUser(message, currentPubkey, profiles)) {
    throw new Error("你只能发送自己或你的智能体的消息。");
  }
}
