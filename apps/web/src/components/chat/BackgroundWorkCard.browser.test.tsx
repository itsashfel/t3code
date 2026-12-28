import "~/index.css";
import { EnvironmentId, NodeId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { BackgroundWorkCard } from "./BackgroundWorkCard";

const threadId = ThreadId.make("parent");
const itemBase = {
  threadId,
  runId: null,
  nodeId: null,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  status: "running",
  title: null,
  startedAt: null,
  completedAt: null,
  updatedAt: DateTime.makeUnsafe("2026-11-09T00:00:00Z"),
} as const;
const subagentItem: OrchestrationV2TurnItem = {
  ...itemBase,
  id: TurnItemId.make("subagent-item"),
  ordinal: 1,
  type: "subagent",
  subagentId: NodeId.make("subagent-1"),
  origin: "app_owned",
  driver: ProviderDriverKind.make("remote"),
  providerInstanceId: ProviderInstanceId.make("remote"),
  childThreadId: null,
  remoteChild: {
    environmentId: EnvironmentId.make("boat"),
    threadId: ThreadId.make("remote-child"),
    label: "Boat",
  },
  prompt: "",
  result: null,
};
const commandItem: OrchestrationV2TurnItem = {
  ...itemBase,
  id: TurnItemId.make("command-item"),
  ordinal: 2,
  type: "command_execution",
  input: "pnpm deploy",
};

it("opens a command in place and a linked environment's subagent as a thread", async () => {
  await using screen = await render(
    <BackgroundWorkCard
      environmentId={EnvironmentId.make("mac")}
      threadId={threadId}
      tasks={[
        {
          taskId: "remote-task",
          itemId: subagentItem.id,
          kind: "subagent",
          description: "Implement Anzen",
        },
        {
          taskId: "command-task",
          itemId: commandItem.id,
          kind: "command",
          description: "Deploy the site",
          command: "pnpm deploy",
        },
      ]}
      turnItems={[subagentItem, commandItem]}
      stopDisabled={false}
      stopping={false}
      onStop={async () => undefined}
      onOpenThread={() => undefined}
    />,
  );
  await expect.element(screen.getByRole("button", { name: "Implement Anzen" })).toBeVisible();
  await expect.element(screen.getByText("pnpm deploy")).not.toBeInTheDocument();
  await screen.getByRole("button", { name: "Deploy the site" }).click();
  await expect.element(screen.getByText("pnpm deploy")).toBeVisible();
});
