import { T, useGT } from "gt-react";
import { CheckIcon, CopyIcon, Maximize2Icon } from "lucide-react";
import { useRef, type ComponentProps, type RefObject } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import {
  serializeTableElementForChat,
  serializeTableElementToCsv,
  serializeTableElementToHtml,
  serializeTableElementToMarkdown,
} from "@t3tools/shared/markdownClipboard";
import { Button } from "../ui/button";
import { Dialog, DialogPopup, DialogTitle, DialogTrigger } from "../ui/dialog";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { ScrollArea } from "../ui/scroll-area";
import { reportMarkdownActionFailure, type TableCopyFormat } from "./markdownActionFailure";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

type TableTextFormat = Exclude<TableCopyFormat, "png" | "chat">;

const TABLE_COPY_SERIALIZERS: Record<TableTextFormat, (table: Element) => string> = {
  markdown: serializeTableElementToMarkdown,
  csv: serializeTableElementToCsv,
  html: serializeTableElementToHtml,
};

// Loaded on first use; the clipboard write still starts inside the click.
const renderTablePng = (table: HTMLTableElement) =>
  import("./tablePng").then((module) => module.renderTablePng(table));

function TableCopyMenu({
  tableRef,
  expanded = false,
}: {
  tableRef: RefObject<HTMLTableElement | null>;
  expanded?: boolean;
}) {
  const gt = useGT();
  const {
    copyToClipboard,
    copyPngToClipboard,
    isCopied: copied,
  } = useCopyToClipboard<TableCopyFormat>({
    timeout: 1200,
    onError: (cause, format) =>
      reportMarkdownActionFailure({ operation: "copy-table", format }, cause),
  });
  const copyLabel = copied ? gt`Copied` : gt`Copy table`;
  // Insecure origins (plain http over a LAN or tailnet) have no async clipboard for images.
  const canCopyPng =
    typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function";

  const handleCopy = (format: TableTextFormat) => {
    const table = tableRef.current;
    if (!table) return;
    const text = TABLE_COPY_SERIALIZERS[format](table);
    // Plain-text targets get the markup; rich targets (mail, docs, wikis) paste a real table.
    copyToClipboard(
      text,
      format,
      format === "html" ? { "text/html": `<meta charset="utf-8">${text}` } : undefined,
      { requireHtml: format === "html" },
    );
  };

  const handleCopyForChat = () => {
    const table = tableRef.current;
    if (!table) return;
    const { text, html } = serializeTableElementForChat(table);
    copyToClipboard(text, "chat", { "text/html": html });
  };

  const handleCopyPng = () => {
    const table = tableRef.current;
    if (!table) return;
    copyPngToClipboard(() => renderTablePng(table), "png");
  };

  return (
    <Menu>
      <SharedTooltipTrigger
        render={
          <MenuTrigger
            render={
              <Button
                type="button"
                variant={expanded ? "ghost" : "glass"}
                size={expanded ? "icon-sm" : "icon-xs"}
                aria-label={copyLabel}
              />
            }
          />
        }
        label={copyLabel}
      >
        {copied ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
      </SharedTooltipTrigger>
      <MenuPopup align="end">
        <MenuItem onClick={() => handleCopy("markdown")}>
          <T>Copy as Markdown</T>
        </MenuItem>
        <MenuItem onClick={() => handleCopy("csv")}>
          <T>Copy as CSV</T>
        </MenuItem>
        <MenuItem onClick={() => handleCopy("html")}>
          <T>Copy as HTML</T>
        </MenuItem>
        <MenuItem onClick={handleCopyForChat}>
          <T>Copy for chat apps</T>
        </MenuItem>
        {canCopyPng ? (
          <MenuItem onClick={handleCopyPng}>
            <T>Copy as PNG</T>
          </MenuItem>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

export function MarkdownTable({ children, ...props }: ComponentProps<"table">) {
  const gt = useGT();
  const inlineTable = useRef<HTMLTableElement>(null);
  const expandedTable = useRef<HTMLTableElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const expandLabel = gt`Expand table`;
  return (
    <div className="chat-markdown-table-container group/table relative">
      <ScrollArea
        radius="none"
        chainVerticalScroll
        scrollFade="horizontal"
        className="w-full max-w-full"
      >
        <table {...props} ref={inlineTable}>
          {children}
        </table>
      </ScrollArea>
      <div className="absolute end-0 top-1 flex justify-end gap-1 opacity-0 transition-opacity duration-150 select-none focus-within:opacity-100 group-hover/table:opacity-100 has-data-popup-open:opacity-100 pointer-coarse:static pointer-coarse:mt-1 pointer-coarse:opacity-100">
        <Dialog>
          <SharedTooltipTrigger
            label={expandLabel}
            render={
              <DialogTrigger
                render={
                  <Button type="button" variant="glass" size="icon-xs" aria-label={expandLabel} />
                }
              />
            }
          >
            <Maximize2Icon className="size-3" />
          </SharedTooltipTrigger>
          <DialogPopup
            initialFocus={scrollRef}
            bottomStickOnMobile={false}
            closeButtonSize="icon-sm"
            className="h-[min(80dvh,52rem)] max-h-[calc(100dvh-2rem)] min-h-[min(12rem,70dvh)] w-[min(90vw,76rem)] max-w-[calc(100vw-2rem)] min-w-[min(22rem,85vw)] overflow-hidden sm:resize"
          >
            <div className="flex h-11 shrink-0 items-center justify-between border-b ps-4 pe-11">
              <DialogTitle>{gt`Table`}</DialogTitle>
              <TableCopyMenu tableRef={expandedTable} expanded />
            </div>
            <div
              ref={scrollRef}
              tabIndex={-1}
              className="chat-markdown min-h-0 flex-1 overflow-auto overscroll-contain px-4 pb-4 text-sm outline-none"
            >
              <table {...props} ref={expandedTable} data-expanded-table="">
                {children}
              </table>
            </div>
          </DialogPopup>
        </Dialog>
        <TableCopyMenu tableRef={inlineTable} />
      </div>
    </div>
  );
}
