import { useAtomValue } from "@effect/atom-react";
import {
  ASSISTANT_CITATION_MAX_TEXT_LENGTH,
  MessageId,
  type AssistantCitation,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { useGT } from "gt-react";
import { ArrowUpIcon, MessageCircleIcon, TextQuoteIcon, Volume2Icon } from "lucide-react";
import { use, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { resolveShortcutCommand, type ShortcutMatchContext } from "~/keybindings";
import {
  captureAssistantTextSelection,
  type AssistantCitationSourceAnchor,
} from "~/lib/assistantTextSelection";
import { isEditableFocused } from "~/lib/editableFocus";
import {
  isSelectionRectVisible,
  observeSelectionActions,
  resolveSelectionToolbarMaxWidth,
  resolveSelectionToolbarPosition,
} from "~/lib/selectionActions";
import { cn } from "~/lib/utils";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { Button } from "../ui/button";
import { usePortalContainer } from "../ui/portal-container";
import { BackgroundThreadContext, HiddenThreadContext } from "./backgroundThread";

type Box = { left: number; right: number; top: number; bottom: number };
type ToolbarAnchor = { first: Box; last: Box; bounds: Box };

/**
 * The selected text's lines. Element boxes are skipped, so a fully selected list item or
 * paragraph measures by its text rather than its whole width.
 */
function selectionTextLines(range: Range): Box[] {
  const lines: Box[] = [];
  const common = range.commonAncestorContainer;
  const walker = document.createTreeWalker(common, NodeFilter.SHOW_TEXT);
  let node = common.nodeType === Node.TEXT_NODE ? common : walker.nextNode();
  for (; node; node = walker.nextNode()) {
    if (!range.intersectsNode(node)) continue;
    const fragment = document.createRange();
    fragment.selectNodeContents(node);
    if (node === range.startContainer) fragment.setStart(node, range.startOffset);
    if (node === range.endContainer) fragment.setEnd(node, range.endOffset);
    if (!fragment.toString().trim()) continue;
    for (const rect of fragment.getClientRects()) {
      if (rect.width <= 0 || rect.height <= 0) continue;
      const middle = (rect.top + rect.bottom) / 2;
      const line = lines.find((box) => middle > box.top && middle < box.bottom);
      if (line) {
        line.left = Math.min(line.left, rect.left);
        line.right = Math.max(line.right, rect.right);
        line.top = Math.min(line.top, rect.top);
        line.bottom = Math.max(line.bottom, rect.bottom);
      } else {
        lines.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
      }
    }
  }
  return lines.toSorted((a, b) => a.top - b.top);
}

/** Centers the toolbar on the first line, above the selection or below it when the top has no room. */
function placeToolbar(toolbar: HTMLElement, { first, last, bounds }: ToolbarAnchor, view: Window) {
  const viewport = { width: view.innerWidth, height: view.innerHeight };
  // Set before measuring: a narrow timeline wraps the actions, which changes the height, and
  // an earlier position near the right edge would wrap them sooner.
  toolbar.style.left = "0px";
  toolbar.style.maxWidth = `${resolveSelectionToolbarMaxWidth({ bounds, viewport })}px`;
  const size = { width: toolbar.offsetWidth, height: toolbar.offsetHeight };
  const position = resolveSelectionToolbarPosition({
    bounds,
    viewport,
    size,
    selection: { top: first.top, bottom: last.bottom },
    anchorLeft: (first.left + first.right) / 2 - size.width / 2,
  });
  toolbar.style.left = `${position.x}px`;
  toolbar.style.top = `${position.y}px`;
}

export function AssistantSelectionToolbar({
  viewport,
  threadRef,
  onCite,
  getShortcutContext,
  onAskInSideChat,
  readFromHere,
}: {
  viewport: HTMLElement | null;
  threadRef: ScopedThreadRef;
  onCite?: (citation: AssistantCitation, sourceAnchor: AssistantCitationSourceAnchor) => boolean;
  getShortcutContext?: ((target?: EventTarget | null) => ShortcutMatchContext) | undefined;
  /** Absent where side chats are not offered. */
  onAskInSideChat?: (citation: AssistantCitation, question: string) => void;
  /** Reads a reply aloud from the start of the selection. */
  readFromHere?: {
    readonly canRead: (messageId: MessageId) => boolean;
    readonly read: (messageId: MessageId, node: Node, offset: number) => void;
  };
}) {
  const [selection, setSelection] = useState<{
    citation: AssistantCitation;
    anchor: ToolbarAnchor;
    sourceAnchor: AssistantCitationSourceAnchor;
  } | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [question, setQuestion] = useState<string | null>(null);
  const citeButtonRef = useRef<HTMLButtonElement>(null);
  const actionsRef = useRef<ReturnType<typeof observeSelectionActions> | null>(null);
  const backgroundThread = use(BackgroundThreadContext);
  const hiddenThread = use(HiddenThreadContext);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const gt = useGT();
  const view = useOwnerWindow();
  const portalContainer = usePortalContainer();
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const toolbar = toolbarRef.current;
    if (!toolbar || event.isComposing || event.defaultPrevented) return;
    const citeButton = citeButtonRef.current;
    if (citeButton && !citeButton.disabled) {
      const context = getShortcutContext?.(event.target) ?? {
        editableFocus: isEditableFocused(event.target),
      };
      if (
        resolveShortcutCommand(event, keybindings, { context }) === "chat.citeSelection" &&
        // Screen readers can select reply text while focus stays in the composer.
        (!context.editableFocus ||
          (viewport !== null && captureAssistantTextSelection(viewport, view.getSelection())))
      ) {
        event.preventDefault();
        event.stopPropagation();
        citeButton.click();
        return;
      }
    }
    if (
      backgroundThread ||
      toolbar.contains(event.target as Node) ||
      event.key !== "Tab" ||
      event.shiftKey ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }
    const action = toolbar.querySelector<HTMLElement>("button:enabled, input");
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action.focus({ preventScroll: true });
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the toolbar DOM node and places it beside the selection before paint; its size follows the actions shown
  useLayoutEffect(() => {
    if (toolbarRef.current && selection) placeToolbar(toolbarRef.current, selection.anchor, view);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to document selectionchange and keydown to track text selections in the viewport
  useEffect(() => {
    if (!viewport) return;
    const clear = () => {
      setSelection(null);
      setQuestion(null);
    };
    const update = () => {
      const nativeSelection = view.getSelection();
      const captured = captureAssistantTextSelection(viewport, nativeSelection);
      const messageId = captured?.source.dataset.assistantCitationSource;
      if (!captured || !messageId) {
        clear();
        return;
      }
      const rect = captured.range.getBoundingClientRect();
      const viewportRect = viewport.getBoundingClientRect();
      if (!isSelectionRectVisible(rect, [viewportRect])) {
        clear();
        return;
      }
      // A selection can cross blocks with different clipping ancestors.
      const common = captured.range.commonAncestorContainer;
      const walker = view.document.createTreeWalker(common, NodeFilter.SHOW_TEXT);
      let node = common.nodeType === Node.TEXT_NODE ? common : walker.nextNode();
      let visible = false;
      for (; node && !visible; node = walker.nextNode()) {
        if (!captured.range.intersectsNode(node)) continue;
        if (node.parentElement && getComputedStyle(node.parentElement).userSelect === "none")
          continue;
        const fragment = view.document.createRange();
        fragment.selectNodeContents(node);
        if (node === captured.range.startContainer) {
          fragment.setStart(node, captured.range.startOffset);
        }
        if (node === captured.range.endContainer) {
          fragment.setEnd(node, captured.range.endOffset);
        }
        if (!fragment.toString().trim()) continue;
        const lines = Array.from(fragment.getClientRects());
        if (!lines.some((line) => isSelectionRectVisible(line, [viewportRect]))) continue;
        const clips: Pick<DOMRect, "left" | "right" | "top" | "bottom">[] = [viewportRect];
        for (
          let element = node.parentElement;
          element && element !== viewport;
          element = element.parentElement
        ) {
          const style = getComputedStyle(element);
          const clipX = style.overflowX !== "visible";
          const clipY = style.overflowY !== "visible";
          if (!clipX && !clipY) continue;
          const bounds = element.getBoundingClientRect();
          const left = bounds.left + element.clientLeft;
          const top = bounds.top + element.clientTop;
          clips.push({
            left: clipX ? left : -Infinity,
            right: clipX ? left + element.clientWidth : Infinity,
            top: clipY ? top : -Infinity,
            bottom: clipY ? top + element.clientHeight : Infinity,
          });
        }
        visible = lines.some((line) => isSelectionRectVisible(line, clips));
      }
      if (!visible) {
        clear();
        return;
      }
      const lines = selectionTextLines(captured.range);
      const first = lines[0] ?? rect;
      const last = lines.at(-1) ?? rect;
      setSelection({
        sourceAnchor: { source: captured.source, range: captured.range, viewport },
        citation: {
          version: 1,
          ...threadRef,
          messageId: MessageId.make(messageId),
          ...captured.selector,
        },
        anchor: { first, last, bounds: viewportRect },
      });
    };
    const actions = observeSelectionActions({
      element: viewport,
      getActionElement: () => toolbarRef.current,
      restoreAfterScroll: true,
      immediateMultiClick: true,
      onSelection: update,
      onDismiss: clear,
    });
    actionsRef.current = actions;
    // Cite belongs to whichever visible timeline owns the selection; Tab stays foreground-only.
    if (!hiddenThread) view.document.addEventListener("keydown", handleKeyDown, true);
    view.document.addEventListener("selectionchange", actions.selectionChanged);
    return () => {
      view.document.removeEventListener("keydown", handleKeyDown, true);
      view.document.removeEventListener("selectionchange", actions.selectionChanged);
      actions.dispose();
      actionsRef.current = null;
    };
  }, [hiddenThread, threadRef, view, viewport]);

  if (!selection) return null;
  const tooLong = selection.citation.text.length > ASSISTANT_CITATION_MAX_TEXT_LENGTH;
  const dismiss = () => {
    actionsRef.current?.cancel();
    setSelection(null);
    setQuestion(null);
  };
  const cite = () => {
    if (tooLong || !onCite?.(selection.citation, selection.sourceAnchor)) return false;
    view.getSelection()?.removeAllRanges();
    dismiss();
    return true;
  };
  const ask = () => {
    const text = question?.trim() ?? "";
    if (tooLong || !onAskInSideChat || text.length === 0) return;
    onAskInSideChat(selection.citation, text);
    view.getSelection()?.removeAllRanges();
    dismiss();
  };
  const { messageId } = selection.citation;
  const read = () => {
    const { range } = selection.sourceAnchor;
    readFromHere?.read(messageId, range.startContainer, range.startOffset);
    view.getSelection()?.removeAllRanges();
    dismiss();
  };
  const buttons = [
    onCite ? (
      <Button
        key="quote"
        ref={citeButtonRef}
        type="button"
        size="compact"
        variant="ghost"
        disabled={tooLong}
        data-assistant-cite-action={hiddenThread ? undefined : tooLong ? "disabled" : "enabled"}
        aria-label={tooLong ? gt`Selection is too long to cite` : gt`Quote selection in composer`}
        onClick={cite}
      >
        <TextQuoteIcon aria-hidden="true" strokeWidth={1.5} />
        {tooLong
          ? gt`Shorten selection`
          : gt({ context: "verb, button that quotes the selected text" })`Quote`}
      </Button>
    ) : null,
    onAskInSideChat && !tooLong ? (
      <Button
        key="ask"
        type="button"
        size="compact"
        variant="ghost"
        onClick={() => setQuestion("")}
      >
        <MessageCircleIcon aria-hidden="true" strokeWidth={1.5} />
        {gt`Ask in side chat`}
      </Button>
    ) : null,
    readFromHere?.canRead(messageId) ? (
      <Button key="read" type="button" size="compact" variant="ghost" onClick={read}>
        <Volume2Icon aria-hidden="true" strokeWidth={1.5} />
        {gt`Read from here`}
      </Button>
    ) : null,
  ].filter((button) => button !== null);
  if (question === null && buttons.length === 0) return null;
  return createPortal(
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label={gt`Selection actions`}
      className={cn(
        "fixed z-50 flex flex-wrap items-center gap-0.5 rounded-xl border bg-message p-0.5 text-message-foreground shadow-lg",
        question !== null && "w-80",
      )}
      onPointerDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          dismiss();
        }
      }}
    >
      {question === null ? (
        buttons.flatMap((button, index) =>
          index === 0
            ? [button]
            : [
                <span
                  key={`separator-${button.key}`}
                  aria-hidden="true"
                  className="mx-0.5 h-4 w-px bg-border"
                />,
                button,
              ],
        )
      ) : (
        <form
          className="flex min-w-0 flex-1 items-center gap-1.5 ps-2"
          onSubmit={(event) => {
            event.preventDefault();
            ask();
          }}
        >
          <MessageCircleIcon
            aria-hidden="true"
            strokeWidth={1.5}
            className="size-3.5 shrink-0 text-muted-foreground"
          />
          <input
            autoFocus
            aria-label={gt`Question for the side chat`}
            placeholder={gt`Ask about this selection…`}
            className="h-7 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            value={question}
            onChange={(event) => setQuestion(event.currentTarget.value)}
          />
          <Button
            type="submit"
            size="icon-xs"
            disabled={question.trim().length === 0}
            aria-label={gt`Start side chat`}
          >
            <ArrowUpIcon aria-hidden="true" />
          </Button>
        </form>
      )}
    </div>,
    portalContainer ?? document.body,
  );
}
