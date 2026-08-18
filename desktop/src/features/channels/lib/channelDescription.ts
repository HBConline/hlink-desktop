import type { Channel } from "@/shared/api/types";

export function getChannelDescription(channel: Channel | null): string {
  if (!channel) {
    return "连接到 relay 以浏览频道和阅读消息。";
  }

  const prefixes = [
    channel.archivedAt ? "已归档。" : null,
    !channel.isMember ? "加入此开放频道前为只读。" : null,
  ].filter((value) => value && value.trim().length > 0);

  // Show only the first non-empty field to avoid duplication when
  // topic, description, and purpose contain overlapping text.
  const detail = [channel.topic, channel.description, channel.purpose].find(
    (value) => value && value.trim().length > 0,
  );

  const parts = [...prefixes, detail ?? null].filter(Boolean);

  return parts.length > 0 ? parts.join(" ") : "频道详情和动态。";
}
