import type {
  PullRequestActor,
  PullRequestMergeability,
  PullRequestState,
} from "@t3tools/contracts/pullRequest";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";
import { RelativeTime } from "~/components/RelativeTime";

import { MiddleTruncate } from "../ui/middle-truncate";
import {
  PullRequestActorAvatar,
  PullRequestConflictGlyph,
  PullRequestStateGlyph,
} from "./pullRequestPresentation";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** Reserve the single-title-line height until the row is measured. */
export const STACKED_ROW_CLASS =
  "flex items-center rounded-md [content-visibility:auto] [contain-intrinsic-block-size:auto_64px]";

export const PULL_REQUEST_ROW_CLASS =
  "group/pr-row flex w-full items-center gap-2 rounded-md py-1 pr-1 text-left";

export const PULL_REQUEST_PAGE_ROW_CLASS =
  "min-w-0 flex-1 cursor-pointer px-3 py-3 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring";

export const PULL_REQUEST_ROW_NUMBER_CLASS = "shrink-0 text-xs tabular-nums text-muted-foreground";

export function PullRequestRowGlyph({
  state,
  isDraft,
  mergeability,
  baseBranch,
  below,
  className,
  glyphClassName,
}: {
  state: PullRequestState;
  isDraft: boolean;
  mergeability?: PullRequestMergeability | undefined;
  baseBranch?: string | undefined;
  below?: ReactNode;
  className?: string;
  glyphClassName?: string;
}) {
  return (
    <span className={cn("flex w-4 shrink-0 flex-col items-center gap-0.5", className)}>
      <span className="relative inline-flex">
        <PullRequestStateGlyph
          state={state}
          isDraft={isDraft}
          {...(glyphClassName === undefined ? {} : { className: glyphClassName })}
        />
        {/* Offset the wrapper to keep the badge-sized tooltip trigger anchored. */}
        <span className="absolute -right-1 -bottom-1 inline-flex">
          <PullRequestConflictGlyph
            state={state}
            isDraft={isDraft}
            {...(mergeability === undefined ? {} : { mergeability })}
            {...(baseBranch === undefined ? {} : { baseBranch })}
            className="size-3 fill-background [stroke-width:2.5]"
          />
        </span>
      </span>
      {below ? <span className="inline-flex text-2xs">{below}</span> : null}
    </span>
  );
}

export function PullRequestRowLines({
  number,
  title,
  status,
  signals,
  meta,
  metaClassName,
  metaStatus,
  updatedAt,
  layout = "panel",
}: {
  number: ReactNode;
  title: string;
  status?: ReactNode;
  signals?: ReactNode;
  meta?: ReactNode;
  metaClassName?: string;
  /** Right of the second line, before the time: what the pull request is waiting on. */
  metaStatus?: ReactNode;
  updatedAt?: string | null | undefined;
  /** Page rows read title first with the number after it; narrow panels lead with the number. */
  layout?: "panel" | "page";
}) {
  const page = layout === "page";
  return (
    <span className="min-w-0 flex-1">
      <span
        className={cn(
          "flex min-w-0 items-center gap-1.5",
          // A narrow list gives the title its own line or two; the number and signals follow it.
          page &&
            "@max-md/issue-list:flex-wrap @max-md/issue-list:gap-y-1 @max-md/pr-list:flex-wrap @max-md/pr-list:gap-y-1",
        )}
      >
        {page ? null : number}
        <span
          className={cn(
            "min-w-0 truncate text-sm",
            page &&
              "@max-md/issue-list:w-full @max-md/issue-list:line-clamp-2 @max-md/issue-list:whitespace-normal @max-md/issue-list:wrap-anywhere @max-md/pr-list:w-full @max-md/pr-list:line-clamp-2 @max-md/pr-list:whitespace-normal @max-md/pr-list:wrap-anywhere",
          )}
          dir={textDirection(title)}
        >
          {title}
        </span>
        {page ? number : null}
        {signals ? (
          <span className="flex shrink-0 items-center gap-1 text-2xs">{signals}</span>
        ) : null}
        {status ? (
          <span className="ml-auto flex shrink-0 items-center gap-1.5 text-2xs">{status}</span>
        ) : null}
      </span>
      <span
        className={cn(
          "flex min-w-0 items-center gap-1.5 overflow-hidden text-2xs text-muted-foreground",
          metaStatus && "@max-md/pr-list:flex-wrap @max-md/pr-list:gap-y-1",
          metaClassName,
        )}
      >
        {meta}
        {metaStatus ? (
          <span className="ml-auto flex min-w-0 max-w-3/5 shrink-0 items-center gap-2 pl-2 @max-md/pr-list:ml-0 @max-md/pr-list:max-w-none @max-md/pr-list:basis-full @max-md/pr-list:justify-between @max-md/pr-list:pl-0">
            {metaStatus}
            {updatedAt ? (
              <span className="shrink-0 whitespace-nowrap tabular-nums">
                <RelativeTime timestamp={updatedAt} />
              </span>
            ) : null}
          </span>
        ) : updatedAt ? (
          <span className="ml-auto shrink-0 whitespace-nowrap tabular-nums">
            <RelativeTime timestamp={updatedAt} />
          </span>
        ) : null}
      </span>
    </span>
  );
}

export function StackedRowLines({
  glyph,
  heading,
  title,
  meta,
  trailing,
  updatedAt,
  dimmed = false,
}: {
  glyph: ReactNode;
  heading: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  trailing?: ReactNode;
  updatedAt?: string | null | undefined;
  dimmed?: boolean;
}) {
  return (
    <span className="flex min-w-0 flex-1 items-start gap-2.5">
      <span className="flex h-5 w-4 shrink-0 items-center justify-center">{glyph}</span>
      <span className="@container/entry flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              "line-clamp-2 min-w-0 wrap-anywhere text-sm leading-5",
              dimmed ? "text-muted-foreground" : "text-foreground",
            )}
          >
            {title}
          </span>
          {updatedAt ? (
            <span className="ml-auto shrink-0 whitespace-nowrap text-xs leading-5 text-muted-foreground tabular-nums">
              <RelativeTime timestamp={updatedAt} />
            </span>
          ) : null}
        </span>
        <span className="flex min-w-0 items-center gap-x-2 gap-y-1 text-xs leading-4 text-muted-foreground @max-[24rem]/entry:flex-wrap">
          <span className="flex min-w-0 max-w-[42%] shrink-0 overflow-hidden items-center gap-1 @max-[24rem]/entry:w-full @max-[24rem]/entry:max-w-full">
            {heading}
          </span>
          <span className="flex h-4 min-w-0 flex-1 items-center gap-1.5 overflow-hidden @max-[24rem]/entry:basis-0">
            {meta}
          </span>
          {trailing ? (
            <span className="ml-auto flex shrink-0 items-center gap-1.5">{trailing}</span>
          ) : null}
        </span>
      </span>
    </span>
  );
}

/** Children of a row sit under it on a guide that starts below the parent's glyph. */
export function StackedRowChildren({ children }: { children: ReactNode }) {
  return (
    <div className="ml-4.75 flex flex-col gap-1 border-l border-border/71 pl-1">{children}</div>
  );
}

export function PullRequestRowAuthor({
  actor,
  className,
  labelClassName,
}: {
  actor: PullRequestActor | null;
  className?: string;
  labelClassName?: string;
}) {
  const login = actor?.login ?? "ghost";
  return (
    <SharedTooltipTrigger
      render={<span className={cn("inline-flex min-w-0 items-center gap-1", className)} />}
      label={actor?.name && actor.name !== login ? `${actor.name} (@${login})` : login}
    >
      <PullRequestActorAvatar actor={actor} className="size-3.5" />
      <span className={cn("truncate", labelClassName)}>{login}</span>
    </SharedTooltipTrigger>
  );
}

export function PullRequestRowBranches({ head, base }: { head: string; base: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1 tabular-nums">
      <MiddleTruncate value={head} />
      <span className="shrink-0">→</span>
      <MiddleTruncate value={base} className="max-w-[45%] shrink-0" />
    </span>
  );
}
