import type { EnvironmentIssueEntry } from "@t3tools/client-runtime/issue-list";
import { issueEntryKey } from "@t3tools/client-runtime/state/issues";
import type { IssueState } from "@t3tools/contracts/issue";
import type { ReactNode } from "react";

import { Separator } from "../ui/separator";
import { IssueRow, type IssueRowTarget } from "./IssueRow";
import { IssueStateGlyph } from "./issuePresentation";

export const issueRowSelectionKey = (
  row: Pick<EnvironmentIssueEntry, "projectId" | "host" | "scope" | "key"> & {
    readonly environmentId: string | undefined;
  },
) => `${row.environmentId}:${issueEntryKey(row)}`;

/** Rows split by status, open before closed, each keeping the list's own order within it. */
function groupIssuesByState(rows: ReadonlyArray<EnvironmentIssueEntry>) {
  const groups = new Map<string, { state: IssueState; rows: EnvironmentIssueEntry[] }>();
  for (const row of rows) {
    const key = `${row.state.category}\u0000${row.state.name.toLowerCase()}`;
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else groups.set(key, { state: row.state, rows: [row] });
  }
  return [...groups.entries()]
    .map(([key, group]) => ({ key, ...group }))
    .sort(
      (left, right) =>
        Number(left.state.category !== "open") - Number(right.state.category !== "open") ||
        left.state.name.localeCompare(right.state.name),
    );
}

/** One tracker's rows, with a header per status when grouped. */
export function IssueListTree({
  rows,
  grouped,
  trackerHeading,
  selectedKey,
  showScope,
  environmentLabelOf,
  onSelect,
  onIntent,
}: {
  rows: ReadonlyArray<EnvironmentIssueEntry>;
  grouped: boolean;
  trackerHeading?: ReactNode;
  selectedKey: string | null;
  showScope: boolean;
  environmentLabelOf: (row: EnvironmentIssueEntry) => string | undefined;
  onSelect: (entry: IssueRowTarget) => void;
  onIntent: (entry: IssueRowTarget | null) => void;
}) {
  const showAssignees = rows.some((row) => row.assignees.length > 0);
  const renderRow = (row: EnvironmentIssueEntry) => (
    <IssueRow
      key={issueRowSelectionKey(row)}
      entry={row}
      selected={selectedKey === issueRowSelectionKey(row)}
      showScope={showScope}
      showAssignees={showAssignees}
      environmentLabel={environmentLabelOf(row)}
      onSelect={onSelect}
      onIntent={onIntent}
    />
  );
  if (!grouped) return <div className="flex flex-col gap-1">{rows.map(renderRow)}</div>;
  const groups = groupIssuesByState(rows);
  return (
    <div className="flex flex-col gap-4">
      {groups.length > 1 && trackerHeading ? <div className="px-3">{trackerHeading}</div> : null}
      {groups.map((group) => (
        <section key={group.key} className="flex flex-col gap-1">
          <div className="sticky top-0 z-10 flex h-7 items-center gap-3 bg-background px-3">
            {groups.length === 1 ? trackerHeading : null}
            <h3 className="flex min-w-0 flex-1 items-center gap-2 text-xs font-medium text-muted-foreground">
              <IssueStateGlyph state={group.state} className="size-3.5" />
              <span className="truncate text-foreground/85">{group.state.name}</span>
              <span className="shrink-0 font-normal tabular-nums text-muted-foreground/71">
                {group.rows.length}
              </span>
              <Separator className="min-w-2 flex-1" />
            </h3>
          </div>
          {group.rows.map(renderRow)}
        </section>
      ))}
    </div>
  );
}
