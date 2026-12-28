import type { EnvironmentIssueEntry } from "@t3tools/client-runtime/issue-list";
import { MessageSquareIcon } from "lucide-react";
import { memo } from "react";

import { cn } from "~/lib/utils";

import {
  PULL_REQUEST_PAGE_ROW_CLASS,
  PullRequestRowAuthor,
  STACKED_ROW_CLASS,
  StackedRowLines,
} from "../pullRequest/PullRequestListRow";
import {
  PullRequestLabelChip,
  PullRequestActorAvatar,
} from "../pullRequest/pullRequestPresentation";
import { IssueStateGlyph } from "./issuePresentation";

export type IssueRowTarget = Pick<
  EnvironmentIssueEntry,
  "environmentId" | "projectId" | "tracker" | "host" | "scope" | "key" | "url"
>;

function IssueRowImpl({
  entry,
  selected,
  showScope,
  showAssignees,
  environmentLabel,
  onSelect,
  onIntent,
}: {
  entry: EnvironmentIssueEntry;
  selected: boolean;
  /** Whether any listed row has assignees, so the column lines up down the list. */
  showAssignees: boolean;
  /** Only when the list spans more than one scope, where the key alone is ambiguous. */
  showScope: boolean;
  /** Names the server this row was read from, where the list spans more than one. */
  environmentLabel?: string | undefined;
  onSelect: (entry: IssueRowTarget) => void;
  onIntent?: (entry: IssueRowTarget | null) => void;
}) {
  const extraLabels = entry.labels.length - 2;
  return (
    <div
      className={cn(
        STACKED_ROW_CLASS,
        // The browser anchors scrolling on the selected row; a write that moves it to the top
        // would drag the list there with it.
        selected
          ? "bg-accent text-accent-foreground [overflow-anchor:none] forced-colors:outline-2 forced-colors:outline-solid forced-colors:-outline-offset-2"
          : "hover:bg-muted",
      )}
    >
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        onClick={() => onSelect(entry)}
        onPointerEnter={() => onIntent?.(entry)}
        onPointerLeave={(event) => {
          if (event.currentTarget !== document.activeElement) onIntent?.(null);
        }}
        onFocus={() => onIntent?.(entry)}
        onBlur={(event) => {
          if (!event.currentTarget.matches(":hover")) onIntent?.(null);
        }}
        className={cn("flex items-center rounded-md text-left", PULL_REQUEST_PAGE_ROW_CLASS)}
      >
        <StackedRowLines
          glyph={<IssueStateGlyph state={entry.state} className="size-3.5" />}
          heading={
            <>
              <span className="shrink-0 tabular-nums">{entry.displayKey}</span>
              {showScope ? <span className="truncate">· {entry.scope}</span> : null}
              {environmentLabel ? (
                <span className="truncate">
                  · <bdi>{environmentLabel}</bdi>
                </span>
              ) : null}
            </>
          }
          title={entry.title}
          updatedAt={entry.updatedAt}
          meta={
            <>
              <PullRequestRowAuthor
                actor={entry.author}
                className="max-w-[min(45%,7rem)] shrink-0"
              />
              {entry.labels.slice(0, 2).map((label) => (
                <PullRequestLabelChip key={label.name} label={label} />
              ))}
              {extraLabels > 0 ? <span className="shrink-0">+{extraLabels}</span> : null}
            </>
          }
          trailing={
            <>
              {entry.commentCount > 0 ? (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <MessageSquareIcon aria-hidden className="size-3" />
                  {entry.commentCount}
                </span>
              ) : null}
              {showAssignees ? (
                <span className="flex min-w-4 items-center justify-end -space-x-1">
                  {entry.assignees.slice(0, 3).map((assignee) => (
                    <PullRequestActorAvatar
                      key={assignee.login}
                      actor={assignee}
                      className="size-4 ring-1 ring-background"
                    />
                  ))}
                </span>
              ) : null}
            </>
          }
        />
      </button>
    </div>
  );
}

export const IssueRow = memo(IssueRowImpl);
