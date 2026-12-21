import {
  threadRuntimeIsActive,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { CircleAlertIcon } from "lucide-react";

export function sideChatActivity(shell: EnvironmentThreadShell | null) {
  if (shell === null) return null;
  if (shell.hasPendingApprovals || shell.pendingSubagentRequest === "approval") {
    return "needs approval";
  }
  if (shell.hasPendingUserInput || shell.pendingSubagentRequest === "user_input") {
    return "needs input";
  }
  return threadRuntimeIsActive(shell.runtime) ? "running" : null;
}

export function SideChatIndicator({
  status,
}: {
  status: NonNullable<ReturnType<typeof sideChatActivity>> | "failed";
}) {
  if (status === "running")
    return <span aria-hidden className="block size-1.5 shrink-0 rounded-full bg-activity" />;
  return (
    <CircleAlertIcon
      aria-hidden
      className={
        status === "failed"
          ? "size-3.5 shrink-0 text-destructive"
          : "size-3.5 shrink-0 text-warning-foreground"
      }
    />
  );
}
