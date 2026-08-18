import { useAppNavigation } from "@/app/navigation/useAppNavigation";
import { useChannelsQuery } from "@/features/channels/hooks";

export function ProjectOriginReference({
  agentName,
  channelId,
}: {
  agentName?: string | null;
  channelId?: string | null;
}) {
  const { goChannel } = useAppNavigation();
  const channelsQuery = useChannelsQuery({ enabled: Boolean(channelId) });
  const channel = channelsQuery.data?.find(
    (candidate) => candidate.id === channelId,
  );

  if (channelId) {
    return (
      <span
        className="inline-flex min-w-0 items-center gap-1"
        title="来源由事件作者声明,未经 relay 验证。"
      >
        <span>发起自</span>
        {channel ? (
          <button
            aria-label={`打开作者声明的来源频道 #${channel.name}`}
            className="truncate font-medium text-foreground underline-offset-2 hover:underline"
            onClick={() => void goChannel(channel.id)}
            type="button"
          >
            #{channel.name}
          </button>
        ) : (
          <span>一个公开频道</span>
        )}
        <span>(作者声明)</span>
      </span>
    );
  }

  if (agentName) {
    return (
      <span
        className="inline-flex min-w-0 items-center gap-1"
        title="私聊会话标识已特意省略。"
      >
        <span>与以下对象私聊发起</span>
        <span className="truncate font-medium text-foreground">
          {agentName}
        </span>
      </span>
    );
  }

  return null;
}
