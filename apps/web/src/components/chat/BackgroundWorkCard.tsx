import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type {
  OrchestrationV2PendingBackgroundTask,
  OrchestrationV2RemoteTaskChild,
} from "@t3tools/contracts/orchestrationV2";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { SideThreadOpenIntent } from "@t3tools/client-runtime/side-thread";
import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import {
  compactBackgroundWorkLabels,
  presentPendingBackgroundWork,
} from "@t3tools/client-runtime/state/thread-execution";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import * as DateTime from "effect/DateTime";
import { part, plural, T, useGT, useMessages } from "gt-react";
import {
  ArrowUpRightIcon,
  BotIcon,
  ChevronRightIcon,
  CircleDashedIcon,
  EyeIcon,
  SquareIcon,
  TerminalIcon,
} from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";

import { useSideThreadTrigger } from "../../hooks/useSideThreadTrigger";
import { tickTextContent } from "../../lib/tickTextContent";
import { cn } from "../../lib/utils";
import { useLinkedThreadOpener } from "../../state/linkedThreadView";
import { AnimatedHeight } from "../AnimatedHeight";
import { Button } from "../ui/button";
import { Collapsible, CollapsibleGrowingPanel, CollapsibleTrigger } from "../ui/collapsible";
import { CommandOutputPanel, useCommandOutputStreaming } from "./CommandOutputPanel";
import { ShellCommandText } from "./ShellCommandBlock";

const KIND_ICONS = {
  subagent: BotIcon,
  command: TerminalIcon,
  monitor: EyeIcon,
  background_task: CircleDashedIcon,
} satisfies Record<OrchestrationV2PendingBackgroundTask["kind"], typeof BotIcon>;

// Folding a single extra task would take the line it saves.
const MAX_UNFOLDED_TASKS = 4;
const FOLDED_TASKS = 3;

type OpenThread = (
  threadId: ThreadId,
  environmentId?: EnvironmentId,
  intent?: SideThreadOpenIntent,
) => void;

/** Background commands and subagents, at the end of the timeline. */
export function BackgroundWorkCard(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>;
  readonly turnItems: ThreadStructure["turnItems"];
  readonly stopDisabled: boolean;
  readonly stopping: boolean;
  readonly onStop: () => Promise<void>;
  readonly onOpenThread: OpenThread;
}) {
  const gt = useGT();
  const messages = useMessages();
  const [showAll, setShowAll] = useState(false);
  const presentation = presentPendingBackgroundWork(props.tasks, messages);
  if (presentation === null) return null;
  const rows = compactBackgroundWorkLabels(presentation.items, messages);
  const folds = rows.length > MAX_UNFOLDED_TASKS;
  const hiddenCount = rows.length - FOLDED_TASKS;
  const renderRow = (row: (typeof rows)[number]) => {
    const task = props.tasks.find((candidate) => candidate.taskId === row.taskId);
    return task ? (
      <li key={row.taskId}>
        <BackgroundTask
          environmentId={props.environmentId}
          threadId={props.threadId}
          task={task}
          label={row.label}
          turnItems={props.turnItems}
          onOpenThread={props.onOpenThread}
        />
      </li>
    ) : null;
  };
  return (
    <section
      aria-label={presentation.heading}
      data-background-work="true"
      className="mx-auto mb-2 w-full min-w-0 max-w-(--chat-content-max-width) rounded-surface border border-border bg-card p-1.5 text-panel text-muted-foreground transition-opacity duration-150 ease-out starting:opacity-0 motion-reduce:transition-none"
    >
      <div className="flex min-h-7 items-center gap-2 ps-2">
        <h3 className="min-w-0 flex-1 truncate font-medium text-foreground">
          {presentation.heading}
        </h3>
        <Button
          size="xs"
          variant="ghost-muted"
          disabled={props.stopDisabled}
          onClick={() => void props.onStop()}
        >
          <SquareIcon aria-hidden className="size-2.5 fill-current" />
          {props.stopping ? <T>Stopping...</T> : <T context="verb, stops background work">Stop</T>}
        </Button>
      </div>
      <ul>{(folds ? rows.slice(0, FOLDED_TASKS) : rows).map(renderRow)}</ul>
      {folds ? (
        <Collapsible open={showAll} onOpenChange={setShowAll}>
          <CollapsibleGrowingPanel>
            <ul>{rows.slice(FOLDED_TASKS).map(renderRow)}</ul>
          </CollapsibleGrowingPanel>
          <CollapsibleTrigger render={<TaskButton />}>
            {showAll
              ? gt`Show less`
              : gt`${plural(
                  { count: hiddenCount },
                  {
                    one: part`Show ${{ count: hiddenCount }} more`,
                    other: part`Show ${{ count: hiddenCount }} more`,
                  },
                )}`}
          </CollapsibleTrigger>
        </Collapsible>
      ) : null}
    </section>
  );
}

const taskRowClassName =
  "flex min-h-7 w-full min-w-0 items-center gap-2 rounded-md px-2 py-1 text-start";

function TaskButton({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        taskRowClassName,
        "cursor-pointer outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:min-h-11",
        className,
      )}
      {...props}
    />
  );
}

function BackgroundTask(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly task: OrchestrationV2PendingBackgroundTask;
  readonly label: string;
  readonly turnItems: ThreadStructure["turnItems"];
  readonly onOpenThread: OpenThread;
}) {
  const { task, label } = props;
  const messages = useMessages();
  const trigger = useSideThreadTrigger();
  const streamsOutput = useCommandOutputStreaming(props.environmentId);
  const [open, setOpen] = useState(false);
  const item = props.turnItems.findLast((candidate) =>
    task.itemId === undefined
      ? (candidate.nativeItemRef?.nativeId || candidate.id) === (task.nativeItemId ?? task.taskId)
      : candidate.id === task.itemId,
  );
  const subagent = item?.type === "subagent" ? item : undefined;
  const command = task.command ?? (item?.type === "command_execution" ? item.input : undefined);
  const itemId = task.itemId ?? (item?.type === "command_execution" ? item.id : undefined);
  const outputItemId = itemId && streamsOutput && item?.status === "running" ? itemId : undefined;
  const Icon = KIND_ICONS[task.kind];
  const startedAtMs = item?.startedAt ? DateTime.toEpochMillis(item.startedAt) : null;
  const activity = subagent?.progress?.replace(/\s+/gu, " ").trim();
  const content = (
    <>
      <Icon aria-hidden className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">
        {label}
        {activity ? <span className="ms-2 text-muted-foreground/76">{activity}</span> : null}
      </span>
      {startedAtMs === null ? null : (
        <span
          ref={tickTextContent(
            (nowMs) => formatDuration(Math.max(1_000, nowMs - startedAtMs), messages),
            true,
          )}
          className="shrink-0 text-xs text-muted-foreground/76 tabular-nums"
        />
      )}
    </>
  );

  const childThreadId = task.kind === "subagent" ? task.childThreadId : undefined;
  if (childThreadId) {
    return (
      <TaskButton {...trigger((intent) => props.onOpenThread(childThreadId, undefined, intent))}>
        {content}
        <ArrowUpRightIcon aria-hidden className="size-3.5 shrink-0" />
      </TaskButton>
    );
  }
  if (subagent?.remoteChild) {
    return (
      <RemoteSubagentButton
        parentRef={scopeThreadRef(props.environmentId, props.threadId)}
        remoteChild={subagent.remoteChild}
        title={label}
      >
        {content}
      </RemoteSubagentButton>
    );
  }
  if (!command && !outputItemId) return <div className={taskRowClassName}>{content}</div>;
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger render={<TaskButton />}>
        {content}
        <ChevronRightIcon
          aria-hidden
          className={cn(
            "size-3.5 shrink-0 transition-transform duration-200 ease-in-out motion-reduce:transition-none",
            open && "rotate-90",
          )}
        />
      </CollapsibleTrigger>
      <CollapsibleGrowingPanel>
        <div className="ms-7.5 me-2 mt-0.5 mb-2 space-y-1.5 rounded-md border border-border bg-background p-2.5 font-mono text-xs whitespace-pre-wrap wrap-anywhere">
          {command ? (
            <div className="max-h-40 overflow-y-auto">
              <ShellCommandText command={command} />
            </div>
          ) : null}
          {outputItemId ? (
            <AnimatedHeight>
              <CommandOutputPanel
                environmentId={props.environmentId}
                threadId={task.sourceThreadId ?? item?.threadId ?? props.threadId}
                itemId={outputItemId}
                className="max-h-40"
              />
            </AnimatedHeight>
          ) : null}
        </div>
      </CollapsibleGrowingPanel>
    </Collapsible>
  );
}

function RemoteSubagentButton(props: {
  readonly parentRef: ScopedThreadRef;
  readonly remoteChild: OrchestrationV2RemoteTaskChild;
  readonly title: string;
  readonly children: ReactNode;
}) {
  const opener = useLinkedThreadOpener(props.parentRef, props.remoteChild, props.title);
  const trigger = useSideThreadTrigger();
  if (!opener) return <div className={taskRowClassName}>{props.children}</div>;
  return (
    <TaskButton {...trigger(opener.open, { panel: opener.mode === "linked" })}>
      {props.children}
      <ArrowUpRightIcon aria-hidden className="size-3.5 shrink-0" />
    </TaskButton>
  );
}
