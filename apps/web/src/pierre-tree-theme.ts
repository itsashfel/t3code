import type { CSSProperties, PointerEvent } from "react";

import PIERRE_TREE_UNSAFE_CSS from "./pierre-tree-theme.css?inline";

export { PIERRE_TREE_UNSAFE_CSS };

export const DIFF_FILE_TREE_UNSAFE_CSS = `${PIERRE_TREE_UNSAFE_CSS}
  :host {
    --trees-git-modified-color-override: var(--info-foreground);
    --trees-git-added-color-override: var(--diff-addition-foreground);
    --trees-git-deleted-color-override: var(--diff-deletion-foreground);
  }
  /* Reserve room for counts and status before Pierre truncates the filename. */
  [data-item-section='spacing'] {
    flex: none;
    max-width: clamp(0px, 100% - 161px, 30%);
    justify-content: flex-start;
    overflow: hidden;
  }
  [data-item-section='spacing-item'] + [data-item-section='spacing-item'] { margin-left: 9px; }
  [data-item-section='content'] { flex: 1 1 0; }
  [data-item-section='decoration'] {
    flex: none;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  [data-item-section='decoration'] > span { gap: 4px; }
  [data-item-section='spacing-item'] { opacity: 0.7; }
  [data-item-contains-git-change] > [data-item-section='git'] { display: none; }
  button[data-item-git-status] > [data-item-section='content'] { color: var(--trees-item-git-status-color); }
  [data-item-git-status] > [data-item-section='git'] { width: 15px; }
  [data-item-git-status] > [data-item-section='git'] > span {
    position: relative;
    width: 14px;
    height: 14px;
    box-sizing: border-box;
    border: 1.5px solid currentColor;
    border-radius: 4px;
    font-size: 0;
  }
  [data-item-git-status] > [data-item-section='git'] > span::before,
  [data-item-git-status] > [data-item-section='git'] > span::after {
    position: absolute;
    inset: 0;
    margin: auto;
  }
  [data-item-git-status='modified'] > [data-item-section='git'] > span::before {
    content: "";
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: currentColor;
  }
  :is([data-item-git-status='added'], [data-item-git-status='deleted']) > [data-item-section='git'] > span::before,
  [data-item-git-status='added'] > [data-item-section='git'] > span::after {
    content: "";
    width: 6px;
    height: 1.5px;
    background: currentColor;
  }
  [data-item-git-status='added'] > [data-item-section='git'] > span::after { transform: rotate(90deg); }
  [data-item-git-status='renamed'] > [data-item-section='git'] > span::before {
    content: "→";
    width: fit-content;
    height: fit-content;
    font: 600 11px/1 var(--font-sans);
  }
`;

export function pierreTreeStyle(colorScheme: "light" | "dark"): CSSProperties {
  return {
    colorScheme,
    ["--trees-fg-override" as string]: "var(--contrast-foreground)",
    ["--trees-fg-muted-override" as string]: "var(--contrast-muted-foreground)",
    ["--trees-status-ignored-override" as string]: "var(--contrast-muted-foreground)",
    ["--trees-padding-inline-override" as string]: "4px",
    ["--trees-item-padding-x-override" as string]: "6px",
    // Each level then indents by half an icon plus the label gap, about 12px.
    ["--trees-level-gap-override" as string]: "0px",
    ["--trees-font-size-override" as string]: "0.8125rem",
  };
}

// Clipped labels are unreadable and the tree cannot scroll sideways, so a clipped row gets its full name as a native tooltip.
export function titleClippedPierreTreeRow(event: PointerEvent<HTMLElement>) {
  const row = event.nativeEvent
    .composedPath()
    .find(
      (node): node is HTMLElement =>
        node instanceof HTMLElement && node.matches("button[data-type='item']"),
    );
  if (!row) return;
  const label = row.getAttribute("aria-label");
  const clipped = Array.from(
    row.querySelectorAll<HTMLElement>("[data-truncate-content='visible']"),
  ).some((element) => element.scrollWidth > element.clientWidth);
  if (label && clipped) row.title = label;
  else row.removeAttribute("title");
}
