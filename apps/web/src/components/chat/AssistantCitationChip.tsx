import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import type { ResponseContextRecord } from "@t3tools/contracts/composerContext";
import {
  assistantCitationLabel,
  serializeAssistantCitation,
} from "@t3tools/shared/assistantCitations";
import { Link, useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ArrowUpRightIcon, ChevronDownIcon, QuoteIcon, TextQuoteIcon } from "lucide-react";
import {
  use,
  useEffect,
  useLayoutEffect,
  useEffectEvent,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import {
  findAssistantCitationSourceAnchor,
  type AssistantCitationSourceAnchor,
} from "~/lib/assistantTextSelection";
import {
  assistantCitationRoute,
  openAssistantCitation,
  useSideChatParentId,
} from "../../lib/assistantCitationNavigation";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { cn } from "~/lib/utils";
import { ComposerAnnotation, annotationTriggerClass } from "../ComposerAnnotation";
import { ComposerContextActionsContext } from "../composerContextActions";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import {
  AssistantCitationCommentEditor,
  type AssistantCitationCommentEditorHandle,
  type AssistantCitationSpeechTarget,
} from "./AssistantCitationCommentEditor";
import { resolveAssistantCitationCommentDismissal } from "./assistantCitationCommentDismissal";
import { observeAssistantCitationCommentSource } from "./AssistantCitationSource";
import { composerFloatingLayerProps } from "./composerEventScope";
import { textDirection } from "~/textDirection";

function useCitationSourceLinkProps(citation: AssistantCitation) {
  const navigate = useNavigate();
  const parentThreadId = useSideChatParentId(
    scopeThreadRef(citation.environmentId, citation.threadId),
  );
  const reveal = () => openAssistantCitation(navigate, citation, parentThreadId);
  const linkProps = {
    ...assistantCitationRoute(citation, parentThreadId),
    "data-markdown-copy": serializeAssistantCitation(citation),
    onClick: (event: ReactMouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      reveal();
    },
  };
  return { linkProps, reveal };
}

// Send is optional and both labels are translated. Measure Save before placing it under the click.
function saveOffset(popup: HTMLElement | null) {
  const save = popup?.querySelector("[data-citation-save]");
  if (!popup || !save) return null;
  const button = save.getBoundingClientRect();
  const bounds = popup.getBoundingClientRect();
  return {
    x: bounds.right - button.left - button.width / 2,
    y: bounds.bottom - button.top - button.height / 2,
  };
}

/** Where the comment popup attaches; its in-view check must use the same rect. */
function resolveCommentAnchorRect({ source, range, clickedAt }: AssistantCitationSourceAnchor) {
  const bounds = source.getBoundingClientRect();
  if (clickedAt) {
    return new DOMRect(bounds.left + clickedAt.x, bounds.top + clickedAt.y, 0, 0);
  }
  const rects = range.getClientRects();
  const rect = rects.item(rects.length - 1) ?? range.getBoundingClientRect();
  // Code blocks and tables scroll sideways inside the message, so the cited
  // text can end in their hidden overflow. Base UI only shifts the popup while
  // it still touches the anchor, so clamp the anchor to the message's width.
  const left = Math.min(Math.max(rect.left, bounds.left), bounds.right);
  const right = Math.max(Math.min(rect.right, bounds.right), left);
  return new DOMRect(left, rect.top, right - left, rect.height);
}

const flat = (text: string) => text.replace(/\s+/g, " ");

export const citationCardClassName =
  "block min-w-0 rounded-lg bg-black/10 px-2.5 py-1.5 text-start text-sm text-muted-foreground! no-underline! wrap-break-word hover:bg-black/14 focus-visible:outline-2 focus-visible:outline-ring dark:bg-black/35 dark:hover:bg-black/50";

export function CitationCardTitle({ children }: { children: ReactNode }) {
  return (
    <span className="block truncate text-xs font-medium text-foreground/80" dir="auto">
      {children}
    </span>
  );
}

/**
 * A response inside a message. Sent quotes fold their source link and context under the selection.
 * `leading` and `trailing` say it starts or ends its block, which already has spacing.
 */
function ResponseCard({
  citation,
  copyMarkdown,
  cardCopyMarkdown = copyMarkdown,
  label,
  title,
  preview,
  comment,
  compact = false,
  leading,
  trailing,
}: {
  citation: AssistantCitation;
  copyMarkdown: string;
  cardCopyMarkdown?: string;
  label: string;
  title?: string | undefined;
  preview: ReactNode;
  comment?: string | undefined;
  compact?: boolean;
  leading: boolean;
  trailing: boolean;
}) {
  const { linkProps } = useCitationSourceLinkProps(citation);
  const [expanded, setExpanded] = useState(false);
  // The selection preserves the line break between a heading and its paragraph.
  const selection = compact ? citation.text.trim() : "";
  const [heading = ""] = selection.split(/\r?\n/, 1);
  const continuation = selection.slice(heading.length).trimStart();
  return (
    // One copy boundary for the card and its comment, so a copied card carries the comment once.
    <span
      data-response-card=""
      data-markdown-copy={copyMarkdown}
      className={cn(
        "block",
        compact && "border-s-2 border-message-foreground/25 ps-2.75",
        !leading && (compact ? "mt-3.5" : "mt-[0.65rem]"),
        !trailing && (compact ? "mb-3.5" : "mb-[0.65rem]"),
      )}
    >
      {compact ? (
        <button
          type="button"
          aria-expanded={expanded}
          data-thread-find-ignore
          data-markdown-copy={cardCopyMarkdown}
          className="flex max-w-full cursor-pointer items-center gap-1.25 rounded-sm text-start text-panel leading-4.75 text-secondary-label hover:text-message-foreground focus-visible:outline-2 focus-visible:outline-ring"
          onClick={() => setExpanded(!expanded)}
        >
          <span
            className={cn("max-w-[46ch]", expanded && continuation ? "wrap-anywhere" : "truncate")}
            dir={textDirection(citation.text)}
          >
            {heading}
          </span>
          <ChevronDownIcon
            aria-hidden="true"
            className={cn("size-3.25 shrink-0", expanded && "rotate-180")}
          />
        </button>
      ) : null}
      {!compact || expanded ? (
        <Link
          {...linkProps}
          // A selection inside the card's boundary copies the card here and the comment as text.
          data-markdown-copy={cardCopyMarkdown}
          // The response is findable in its own message; here it is clamped and mostly hidden.
          data-thread-find-ignore
          aria-label={label}
          // The message's markdown styles colour and underline links; a card is neither.
          className={
            compact
              ? "mt-0.75 flex items-start gap-2 rounded-sm [contain:inline-size] [contain-intrinsic-inline-size:12rem] text-start text-panel leading-5 text-secondary-label! no-underline! hover:text-message-foreground! focus-visible:outline-2 focus-visible:outline-ring"
              : citationCardClassName
          }
        >
          {title ? <CitationCardTitle>{title}</CitationCardTitle> : null}
          <span
            className={
              compact ? "min-w-0 flex-1 whitespace-pre-line wrap-anywhere" : "line-clamp-2"
            }
            dir={textDirection(citation.text)}
          >
            {continuation || preview}
          </span>
          {compact ? (
            <ArrowUpRightIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          ) : null}
        </Link>
      ) : null}
      {comment ? (
        <span
          className={cn("block whitespace-pre-wrap", compact ? "mt-0.75" : "mt-1.5")}
          dir={textDirection(comment)}
        >
          {comment}
        </span>
      ) : null}
    </span>
  );
}

/** A passage quoted from a response, with its surrounding context and the user's comment. */
export function AssistantCitationEmbed({
  citation,
  leading,
  trailing,
  compact,
}: {
  citation: AssistantCitation;
  leading: boolean;
  trailing: boolean;
  compact: boolean;
}) {
  const gt = useGT();
  const wholeResponse = citation.prefix === "" && citation.suffix === "";
  const { comment, ...quoted } = citation;
  return (
    <ResponseCard
      citation={citation}
      copyMarkdown={serializeAssistantCitation(citation)}
      cardCopyMarkdown={serializeAssistantCitation(quoted)}
      label={gt`Go to quoted response: ${{ label: assistantCitationLabel(quoted) }}`}
      comment={comment}
      compact={compact}
      leading={leading}
      trailing={trailing}
      preview={
        wholeResponse ? (
          flat(citation.text)
        ) : (
          <>
            {citation.prefix ? `…${flat(citation.prefix)}` : null}
            <mark className="rounded-sm bg-foreground/12 px-0.5 text-foreground">
              {flat(citation.text)}
            </mark>
            {citation.suffix ? `${flat(citation.suffix)}…` : null}
          </>
        )
      }
    />
  );
}

/** The response a message replies to: its subagents, when it had any, and how it starts. */
export function ResponseReplyCard({
  record,
  copyMarkdown,
  leading,
  trailing,
}: {
  record: ResponseContextRecord;
  copyMarkdown: string;
  leading: boolean;
  trailing: boolean;
}) {
  const gt = useGT();
  return (
    <ResponseCard
      citation={record.citation}
      copyMarkdown={copyMarkdown}
      label={gt`Go to the response this replies to: ${{ label: record.label }}`}
      title={record.subagents?.map((subagent) => subagent.title).join(", ")}
      preview={flat(record.citation.text)}
      leading={leading}
      trailing={trailing}
    />
  );
}

/** The quote chip in the composer, with its comment editor. */
export function AssistantCitationChip({
  citation,
  onRemove,
  commentEditor,
}: {
  citation: AssistantCitation;
  onRemove?: () => void;
  commentEditor?: {
    open: boolean;
    sourceAnchor?: AssistantCitationSourceAnchor | undefined;
    speechTarget?: AssistantCitationSpeechTarget | undefined;
    onOpenChange: (open: boolean) => void;
    onCancel?: () => void;
    onSave: (comment: string) => boolean;
    onSaveAndSend?: (comment: string) => boolean;
    onDraftChange?: (comment: string) => void;
    onRestoreFocus?: () => void;
  };
}) {
  const gt = useGT();
  const view = useOwnerWindow();
  const { linkProps: sourceLinkProps, reveal } = useCitationSourceLinkProps(citation);
  const commentInputRef = useRef<HTMLTextAreaElement>(null);
  const commentPopupRef = useRef<HTMLDivElement>(null);
  const draftCommentRef = useRef<string | null>(null);
  const editorRef = useRef<AssistantCitationCommentEditorHandle>(null);
  const [voiceSetupOpen, setVoiceSetupOpen] = useState(false);
  const [unavailableSourceAnchor, setUnavailableSourceAnchor] =
    useState<AssistantCitationSourceAnchor | null>(null);
  const commentOpen = commentEditor?.open ?? false;
  const [reopenedAnchor, setReopenedAnchor] = useState<AssistantCitationSourceAnchor>();
  const { threadId, environmentId } = use(ComposerContextActionsContext);
  const sourceAnchor = commentEditor?.sourceAnchor ?? reopenedAnchor;
  const sameThread = threadId === citation.threadId && environmentId === citation.environmentId;
  const reopenAtSource = () => {
    const anchor = findAssistantCitationSourceAnchor(view.document, citation);
    if (anchor) {
      const rects = anchor.range.getClientRects();
      const rect = rects.item(rects.length - 1) ?? anchor.range.getBoundingClientRect();
      const bounds = anchor.viewport.getBoundingClientRect();
      if (rect.top >= bounds.top && rect.bottom <= bounds.bottom) {
        setReopenedAnchor(anchor);
        return;
      }
    }
    setReopenedAnchor(undefined);
    if (sameThread) reveal();
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- wait for the virtualized timeline to scroll to and highlight a previously offscreen quote
  useLayoutEffect(() => {
    if (!commentOpen || sourceAnchor || !sameThread) return;
    const observer = new MutationObserver(() => {
      const anchor = findAssistantCitationSourceAnchor(view.document, citation);
      if (!anchor?.source.hasAttribute("data-citation-highlighted")) return;
      observer.disconnect();
      setReopenedAnchor(anchor);
    });
    observer.observe(view.document.body, {
      subtree: true,
      attributeFilter: ["data-citation-highlighted"],
    });
    return () => observer.disconnect();
  }, [commentOpen, sourceAnchor, citation, sameThread, view]);
  const activeSourceAnchor = sourceAnchor === unavailableSourceAnchor ? undefined : sourceAnchor;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drops the uncommitted comment draft held in a ref once the parent closes the comment editor
  useEffect(() => {
    if (!commentOpen) draftCommentRef.current = null;
  }, [commentOpen]);
  const settleDraft = (reason: string): boolean => {
    const dismissal = resolveAssistantCitationCommentDismissal({
      reason,
      draft: draftCommentRef.current,
      savedComment: citation.comment,
    });
    if (dismissal.kind === "commit") return commentEditor?.onSave(dismissal.comment) ?? true;
    return dismissal.kind !== "keep-open";
  };
  // Closing unmounts the editor, which would discard its dictation, so it stays open until that lands.
  const settleDraftOnClose = (reason: string): boolean => {
    if (reason === "escape-key") {
      if (editorRef.current?.confirmDiscard()) return false;
      editorRef.current?.cancelDictation();
      return settleDraft(reason);
    }
    const finishing = editorRef.current?.finish((comment) => {
      draftCommentRef.current = comment;
      if (settleDraft(reason)) commentEditor?.onOpenChange(false);
    });
    return !finishing && settleDraft(reason);
  };
  // The timeline virtualizes rows, so a vanished source is routine; the user may still be typing.
  const onSourceUnavailable = useEffectEvent(() => {
    if (sourceAnchor) setUnavailableSourceAnchor(sourceAnchor);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- observes the cited DOM source while the comment editor is open and reacts when it disappears
  useEffect(() => {
    if (!commentOpen || sourceAnchor === unavailableSourceAnchor) return;
    const anchor = sourceAnchor ?? findAssistantCitationSourceAnchor(view.document, citation);
    if (!anchor) return;
    const stopObserving = observeAssistantCitationCommentSource({
      anchor,
      citation,
      onUnavailable: onSourceUnavailable,
    });
    if (!sourceAnchor) return stopObserving;
    // Base UI hides the popup once its anchor scrolls out of view, leaving focus in an unseen editor.
    const { viewport } = sourceAnchor;
    const checkInView = () => {
      const rect = resolveCommentAnchorRect(sourceAnchor);
      const bounds = viewport.getBoundingClientRect();
      if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) onSourceUnavailable();
    };
    checkInView();
    viewport.addEventListener("scroll", checkInView, { capture: true, passive: true });
    return () => {
      viewport.removeEventListener("scroll", checkInView, { capture: true });
      stopObserving();
    };
  }, [citation, commentOpen, sourceAnchor, unavailableSourceAnchor, view]);
  const popupAnchor = activeSourceAnchor
    ? {
        // Cite can sit in the margin outside the clipped text column. Use the column itself
        // so only its ancestors clip the click point and timeline scrolls still move the popup.
        contextElement: activeSourceAnchor.clickedAt
          ? (activeSourceAnchor.source.closest("[data-timeline-root]") ?? activeSourceAnchor.source)
          : activeSourceAnchor.source,
        getBoundingClientRect: () => resolveCommentAnchorRect(activeSourceAnchor),
      }
    : undefined;
  const label = assistantCitationLabel(citation);
  const quotePreview = flat(citation.text).trim();
  const commentPreview = flat(citation.comment ?? "").trim();
  const contents = (
    <>
      <QuoteIcon
        aria-hidden="true"
        className="size-3.5 shrink-0 fill-current text-muted-foreground"
      />
      <span className="truncate" dir={textDirection(citation.comment || citation.text)}>
        {commentPreview || quotePreview}
      </span>
    </>
  );
  if (!commentEditor) {
    return (
      <span
        data-assistant-citation-chip="true"
        data-markdown-copy={serializeAssistantCitation(citation)}
        className="flex w-full min-w-0 items-center gap-2 rounded-lg bg-muted/72 py-1.5 ps-2.5 pe-1 text-sm leading-snug dark:bg-muted/48"
      >
        <span
          aria-hidden="true"
          className="w-0.5 self-stretch rounded-full bg-muted-foreground/40"
        />
        <Link
          {...sourceLinkProps}
          className="min-w-0 flex-1 rounded-sm text-inherit no-underline focus-visible:outline-2 focus-visible:outline-ring"
          aria-label={gt`View cited assistant text: ${{ label }}`}
        >
          <span className="flex items-center gap-1 text-2xs text-muted-foreground">
            <TextQuoteIcon aria-hidden="true" strokeWidth={1.5} className="size-3" />
            {gt({ context: "label above a quote attached to the message" })`Quoting`}
          </span>
          <span className="block truncate text-foreground/90" dir={textDirection(citation.text)}>
            {flat(citation.text)}
          </span>
          {citation.comment ? (
            <span
              className="block truncate text-xs text-muted-foreground"
              dir={textDirection(citation.comment)}
            >
              {citation.comment}
            </span>
          ) : null}
        </Link>
      </span>
    );
  }
  return (
    <span
      data-assistant-citation-chip="true"
      data-markdown-copy={serializeAssistantCitation(citation)}
      className="inline-flex min-w-0 max-w-full"
    >
      <ComposerAnnotation
        previewDisabled={commentOpen}
        title={commentPreview ? `${quotePreview}\n${commentPreview}` : quotePreview}
        detail={commentPreview ? quotePreview : ""}
        removeLabel={gt`Remove quote`}
        onRemove={onRemove}
      >
        <Popover
          open={commentEditor.open && !voiceSetupOpen}
          onOpenChange={(open, eventDetails) => {
            if (!open && !settleDraftOnClose(eventDetails.reason)) {
              eventDetails.cancel();
              return;
            }
            if (open) reopenAtSource();
            commentEditor.onOpenChange(open);
          }}
        >
          <PopoverTrigger
            aria-label={citation.comment ? gt`Edit citation comment` : gt`Add comment to citation`}
            data-citation-comment-trigger="true"
            render={<button type="button" className={annotationTriggerClass} />}
          >
            {contents}
          </PopoverTrigger>
          {commentEditor.open ? (
            <PopoverPopup
              // The editor stays mounted while its voice setup dialog replaces the popover.
              keepMounted
              {...composerFloatingLayerProps}
              side={activeSourceAnchor && !activeSourceAnchor.clickedAt ? "bottom" : "top"}
              align="end"
              alignOffset={
                activeSourceAnchor?.clickedAt
                  ? () => -(saveOffset(commentPopupRef.current)?.x ?? 0)
                  : undefined
              }
              sideOffset={
                activeSourceAnchor?.clickedAt
                  ? ({ side, positioner }) => {
                      const offset = saveOffset(commentPopupRef.current);
                      if (!offset || side !== "top") return 4;
                      // If the popup would shift sideways, keep the entire row clear of the pointer.
                      const right = resolveCommentAnchorRect(activeSourceAnchor).right + offset.x;
                      return right > view.innerWidth - 8 || right - positioner.width < 8
                        ? 4
                        : -offset.y;
                    }
                  : undefined
              }
              anchor={popupAnchor}
              initialFocus={() => {
                const input = commentInputRef.current;
                if (input) {
                  input.focus({ preventScroll: true });
                  input.setSelectionRange(input.value.length, input.value.length);
                  // Moving the caret doesn't scroll a long comment to it.
                  input.scrollTop = input.scrollHeight;
                }
                return false;
              }}
              finalFocus={
                commentEditor.onRestoreFocus
                  ? () => {
                      const activeElement = document.activeElement;
                      if (
                        activeElement === document.body ||
                        (activeElement !== null && commentPopupRef.current?.contains(activeElement))
                      ) {
                        commentEditor.onRestoreFocus?.();
                      }
                      return false;
                    }
                  : undefined
              }
              ref={commentPopupRef}
              aria-label={gt`Edit citation comment`}
              width="md"
              padding="compact"
              onPointerDown={(event) => event.stopPropagation()}
            >
              <AssistantCitationCommentEditor
                key={serializeAssistantCitation(citation)}
                citation={citation}
                inputRef={commentInputRef}
                editorRef={editorRef}
                speechTarget={commentEditor.speechTarget}
                onVoiceSetupOpenChange={setVoiceSetupOpen}
                onDraftChange={(comment) => {
                  draftCommentRef.current = comment;
                  commentEditor.onDraftChange?.(comment);
                }}
                onSubmit={(comment) => {
                  if (!commentEditor.onSave(comment)) return false;
                  commentEditor.onOpenChange(false);
                  return true;
                }}
                {...(commentEditor.onSaveAndSend
                  ? {
                      onSubmitAndSend: (comment: string) => {
                        if (!commentEditor.onSaveAndSend?.(comment)) return false;
                        commentEditor.onOpenChange(false);
                        return true;
                      },
                    }
                  : {})}
                onCancel={() => {
                  if (commentEditor.onCancel) {
                    commentEditor.onCancel();
                  } else {
                    commentEditor.onOpenChange(false);
                  }
                }}
              />
            </PopoverPopup>
          ) : null}
        </Popover>
      </ComposerAnnotation>
    </span>
  );
}
