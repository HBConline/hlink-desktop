import { RecoveryScreen } from "./RecoveryScreen";

export function RelaunchRequiredScreen() {
  return (
    <RecoveryScreen
      testId="relaunch-required"
      title="重启 Hlink 以完成恢复"
      body="Your identity was updated. Hlink needs to restart so syncing and agents run under it."
    />
  );
}
