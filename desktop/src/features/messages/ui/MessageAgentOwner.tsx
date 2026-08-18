import { Bot } from "lucide-react";

import { UserProfilePopover } from "@/features/profile/ui/UserProfilePopover";

export function MessageAgentOwner({
  ownerLabel,
  ownerPubkey,
}: {
  ownerLabel?: string | null;
  ownerPubkey?: string | null;
}) {
  return (
    <span
      className="inline-flex min-w-0 max-w-56 items-baseline gap-1 text-xs leading-4 text-muted-foreground/65"
      data-testid="message-agent-owner"
    >
      <span className="sr-only">
        {ownerLabel ? "代理托管者：" : "代理；托管者不可用"}
      </span>
      {ownerPubkey && ownerLabel ? (
        <>
          <span
            aria-hidden="true"
            className="inline-flex shrink-0 items-baseline gap-1 leading-4"
          >
            <Bot className="relative -top-px h-3.5 w-3.5 self-center" />
            <span>托管者：</span>
          </span>
          <UserProfilePopover
            pubkey={ownerPubkey}
            triggerAriaLabel={ownerLabel}
            triggerElement="span"
          >
            <span className="min-w-0 truncate rounded font-semibold text-foreground/85 hover:text-foreground hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
              {ownerLabel}
            </span>
          </UserProfilePopover>
        </>
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex min-w-0 items-center gap-1"
        >
          <Bot className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">托管者不可用</span>
        </span>
      )}
    </span>
  );
}
