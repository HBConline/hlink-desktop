import * as React from "react";
import { type QueryStatus, useQueryClient } from "@tanstack/react-query";

import { useIdentityQuery } from "@/shared/api/hooks";
import type { IdentityStorage } from "@/shared/api/types";

const MACHINE_ONBOARDING_COMPLETION_STORAGE_KEY =
  "buzz-machine-onboarding-complete.v2";
const LEGACY_ONBOARDING_COMPLETION_STORAGE_KEY = "buzz-onboarding-complete.v1";

type MachineOnboardingStage =
  | "account-locked"
  | "blocking"
  | "first-run"
  | "keyring-locked"
  | "onboarding"
  | "ready"
  | "relaunch-required"
  | "reset-failed";

function completionKey(prefix: string, pubkey: string) {
  return `${prefix}:${pubkey}`;
}

export function readMachineOnboardingCompletion(pubkey: string | null) {
  if (typeof window === "undefined" || !pubkey) return false;
  return (
    window.localStorage.getItem(
      completionKey(MACHINE_ONBOARDING_COMPLETION_STORAGE_KEY, pubkey),
    ) === "true"
  );
}

function clearMachineOnboardingCompletion(pubkey: string | null) {
  if (typeof window === "undefined" || !pubkey) return;
  window.localStorage.removeItem(
    completionKey(MACHINE_ONBOARDING_COMPLETION_STORAGE_KEY, pubkey),
  );
}

function forceMachineOnboarding() {
  if (!import.meta.env?.DEV || typeof window === "undefined") return false;
  return (
    new URL(window.location.href).searchParams.get("machineOnboarding") === "1"
  );
}

/** @internal Exported for unit testing only. */
export function migrateMachineOnboardingCompletion(
  pubkey: string,
  /**
   * The `pubkey` field of the active community from localStorage, or
   * `undefined` if no community is configured. Community-creation paths stamp
   * the current identity's pubkey on write; absent pubkey (`null`) therefore
   * indicates a legacy entry that pre-dates the stamp and is NOT treated as a
   * voucher. Pass `undefined` when there is no active community at all.
   *
   * Using the community's own pubkey prevents a freshly generated post-reset
   * key from being vouched for by a stale community entry that survived the
   * webview wipe.
   */
  activeCommunityPubkey: string | null | undefined,
  isSharedIdentity: boolean,
  /**
   * Durable location of the active identity, when known. A durably-stored
   * identity (keyring / file / env) vouches for machine onboarding even after
   * the volatile completion flag is cleared — e.g. the LAN IP-change webview
   * wipe in `start-buzz.cmd`, which otherwise re-runs onboarding every launch.
   * `ephemeral` and `undefined` do NOT vouch: an ephemeral key is freshly
   * generated and has no surviving identity to recover, and `undefined`
   * (older bridges) cannot be trusted to distinguish the two.
   */
  storage?: IdentityStorage,
) {
  if (forceMachineOnboarding()) return false;
  if (readMachineOnboardingCompletion(pubkey)) return true;

  const completedLegacyOnboarding =
    window.localStorage.getItem(
      completionKey(LEGACY_ONBOARDING_COMPLETION_STORAGE_KEY, pubkey),
    ) === "true";

  // A community entry vouches for the current pubkey only when its recorded
  // pubkey matches. Absent pubkey (legacy entries predating the stamp) and
  // no community at all (undefined) do not vouch — after community creation
  // paths stamp pubkey on write, absent means the entry pre-dates the stamp
  // and cannot be trusted to identify which identity created it.
  const communityVouchesForPubkey =
    activeCommunityPubkey !== undefined &&
    activeCommunityPubkey !== null &&
    activeCommunityPubkey === pubkey;

  const durableStorage = storage !== undefined && storage !== "ephemeral";

  if (
    !completedLegacyOnboarding &&
    !communityVouchesForPubkey &&
    !isSharedIdentity &&
    // Durable storage alone must NOT vouch: a keyring identity without a
    // community entry is a new user who hasn't finished onboarding yet.
    // Combine with communityVouchesForPubkey — durable storage is only
    // meaningful when the user also has a surviving community entry.
    !(durableStorage && activeCommunityPubkey !== undefined)
  ) {
    return false;
  }

  window.localStorage.setItem(
    completionKey(MACHINE_ONBOARDING_COMPLETION_STORAGE_KEY, pubkey),
    "true",
  );
  return true;
}

export type FirstRunUserCheck = {
  currentPubkey: string | null;
  hasAccount: boolean | null;
  hasCompleted: boolean;
  isIdentityLost: boolean;
  isIdentityLocked: boolean;
};

/**
 * A first-run user has an identity (ephemeral or keyring), no account vault,
 * no prior onboarding completion marker, and no recovery state. The storage
 * field is deliberately NOT checked: after data wipe + keyring surviving, the
 * identity lands in keyring storage while still being genuinely "first run".
 * The `hasCompleted` marker is the real discriminator — it is set only when
 * the user finishes machine onboarding, and cleared on data wipe (localStorage
 * lives inside the wiped WebView directory).
 *
 * @internal Exported for unit testing only.
 */
export function isFirstRunUser(check: FirstRunUserCheck): boolean {
  return (
    !!check.currentPubkey &&
    check.hasAccount === false &&
    !check.hasCompleted &&
    !check.isIdentityLost &&
    !check.isIdentityLocked
  );
}

function identitySettled(status: QueryStatus, isFetching: boolean) {
  return !isFetching && (status === "success" || status === "error");
}

export function useMachineOnboardingState({
  activeCommunityPubkey,
  isSharedIdentity,
  hasAccount,
}: {
  activeCommunityPubkey: string | null | undefined;
  isSharedIdentity: boolean;
  hasAccount: boolean | null;
}) {
  const queryClient = useQueryClient();
  const identityQuery = useIdentityQuery();
  const identity = identityQuery.data;
  const currentPubkey = identity?.pubkey ?? null;
  const identityLost = identity?.lost === true;
  const identityLocked = identity?.locked === true;
  const identityResetFailed = identity?.resetFailed === true;
  const identityAccountLocked = identity?.accountLocked === true;
  const [completedPubkey, setCompletedPubkey] = React.useState<string | null>(
    () =>
      currentPubkey &&
      !forceMachineOnboarding() &&
      readMachineOnboardingCompletion(currentPubkey)
        ? currentPubkey
        : null,
  );
  const [evaluatedPubkey, setEvaluatedPubkey] = React.useState<string | null>(
    null,
  );
  const continuingPubkeyRef = React.useRef<string | null>(null);
  const startupPubkeyRef = React.useRef<string | null>(null);
  const [bootedLost, setBootedLost] = React.useState(false);
  const [bootedLocked, setBootedLocked] = React.useState(false);

  React.useEffect(() => {
    if (
      identityQuery.status === "success" &&
      startupPubkeyRef.current === null
    ) {
      startupPubkeyRef.current = currentPubkey;
    }
  }, [currentPubkey, identityQuery.status]);
  React.useEffect(() => {
    if (identityLost) setBootedLost(true);
  }, [identityLost]);
  React.useEffect(() => {
    if (identityLocked) setBootedLocked(true);
  }, [identityLocked]);

  React.useEffect(() => {
    if (
      !currentPubkey ||
      currentPubkey !== startupPubkeyRef.current ||
      identityQuery.status !== "success" ||
      identityLost
    ) {
      return;
    }
    if (
      migrateMachineOnboardingCompletion(
        currentPubkey,
        activeCommunityPubkey,
        isSharedIdentity,
        identity?.storage,
      )
    ) {
      setCompletedPubkey(currentPubkey);
    }
    setEvaluatedPubkey(currentPubkey);
  }, [
    currentPubkey,
    activeCommunityPubkey,
    identityLost,
    identity?.storage,
    identityQuery.status,
    isSharedIdentity,
  ]);

  const complete = React.useCallback(
    (completedIdentityPubkey?: string) => {
      const pubkey = completedIdentityPubkey ?? currentPubkey;
      if (!pubkey) return;
      window.localStorage.setItem(
        completionKey(MACHINE_ONBOARDING_COMPLETION_STORAGE_KEY, pubkey),
        "true",
      );
      // Clear the "continuing" marker so completion actually settles the flow.
      // Imported/recovered identities set continuingPubkeyRef to pin the stage
      // to "onboarding" until setup finishes; leaving it set after complete()
      // keeps the stage pinned forever, so Skip/Next appear to do nothing.
      continuingPubkeyRef.current = null;
      setCompletedPubkey(pubkey);
    },
    [currentPubkey],
  );

  const continueWithIdentity = React.useCallback((pubkey: string) => {
    continuingPubkeyRef.current = pubkey;
  }, []);

  const continueWithRecoveredIdentity = React.useCallback((pubkey: string) => {
    continuingPubkeyRef.current = pubkey;
    setBootedLost(false);
    setBootedLocked(false);
  }, []);

  const reopen = React.useCallback(() => {
    clearMachineOnboardingCompletion(currentPubkey);
    setCompletedPubkey((pubkey) => (pubkey === currentPubkey ? null : pubkey));
    setEvaluatedPubkey(currentPubkey);
  }, [currentPubkey]);

  const relaunchRequired =
    ((bootedLost && !identityLost) || (bootedLocked && !identityLocked)) &&
    identityQuery.status === "success";
  const hasCompletedCurrentPubkey =
    completedPubkey === currentPubkey ||
    (!forceMachineOnboarding() &&
      readMachineOnboardingCompletion(currentPubkey));

  let stage: MachineOnboardingStage;
  if (identityResetFailed && identityQuery.status === "success") {
    stage = "reset-failed";
  } else if (identityLocked && identityQuery.status === "success") {
    stage = "keyring-locked";
  } else if (identityAccountLocked && identityQuery.status === "success") {
    stage = "account-locked";
  } else if (relaunchRequired) {
    stage = "relaunch-required";
  } else if (
    isFirstRunUser({
      currentPubkey,
      hasAccount,
      hasCompleted: hasCompletedCurrentPubkey,
      isIdentityLost: identityLost,
      isIdentityLocked: identityLocked,
    })
  ) {
    stage = "first-run";
  } else if (identityLost && identityQuery.status === "success") {
    stage = "onboarding";
  } else if (identityQuery.status === "error") {
    stage = "ready";
  } else if (
    !identitySettled(
      identityQuery.status,
      identityQuery.fetchStatus === "fetching",
    ) ||
    !currentPubkey ||
    // Imported identities are published before the flow can advance to setup.
    // Keep that explicitly requested identity switch in onboarding; only the
    // startup identity needs the one-render evaluation gate above.
    (!hasCompletedCurrentPubkey &&
      evaluatedPubkey !== currentPubkey &&
      continuingPubkeyRef.current !== currentPubkey)
  ) {
    stage = "blocking";
  } else if (
    identityLost ||
    continuingPubkeyRef.current === currentPubkey ||
    !hasCompletedCurrentPubkey
  ) {
    stage = "onboarding";
  } else {
    stage = "ready";
  }

  return {
    complete,
    continueWithIdentity,
    continueWithRecoveredIdentity,
    currentPubkey,
    identityLost,
    queryClient,
    reopen,
    stage,
  };
}
