import type { Editor } from "@tiptap/react";
import { useGT } from "gt-react";
import { XIcon } from "lucide-react";
import { observeResize } from "~/lib/observeResize";
import { SharedTooltipTrigger } from "./ui/shared-tooltip";
import { useId, useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { composerFloatingLayerProps } from "./chat/composerEventScope";
import { Popover, PopoverPopup, PopoverTrigger } from "./ui/popover";

export const annotationTriggerClass =
  "flex min-w-0 h-full items-center gap-1.5 rounded-md ps-2 text-start hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";

export function ComposerAnnotation({
  children,
  onRemove,
  removeLabel,
  title,
  detail,
  previewDisabled = false,
}: {
  children: ReactNode;
  onRemove?: (() => void) | undefined;
  removeLabel: string;
  title: string;
  detail: string;
  previewDisabled?: boolean;
}) {
  const id = useId();
  return (
    <span
      data-composer-annotation=""
      className="inline-flex min-w-0 max-w-[min(20rem,100%)] align-middle"
    >
      <SharedTooltipTrigger
        disabled={previewDisabled}
        holdPositionOnExit
        label={<span className="line-clamp-5 whitespace-pre-line">{title}</span>}
        render={
          <span
            id={id}
            data-annotation-content=""
            data-annotation-preview={detail}
            data-annotation-label={title}
            className="inline-flex h-[30px] w-max max-w-full items-center gap-1 rounded-lg bg-muted text-panel leading-5 text-foreground/90"
          />
        }
      >
        {children}
        {onRemove && (
          <button
            type="button"
            data-annotation-remove=""
            className="me-1 flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label={removeLabel}
            onPointerDown={(event) => event.preventDefault()}
            onClick={onRemove}
          >
            <XIcon aria-hidden="true" className="size-3.5" strokeWidth={1.5} />
          </button>
        )}
      </SharedTooltipTrigger>
      <span data-annotation-overflow-slot="" />
    </span>
  );
}

type Extra = { node: HTMLElement; detail: string; label: string; remove: string | null };

const CHIP_GAP = 6;
const MORE_WIDTH = 36;

// Keep short labels at their natural size and share the remaining space among longer ones.
function fitAnnotations(nodes: HTMLElement[], available: number) {
  const sizes = nodes.map((node) => {
    const width = Math.ceil(node.getBoundingClientRect().width);
    const range = node.querySelector<HTMLElement>("[data-annotation-range]");
    // Leave enough of the label to identify it, plus the full line range for code comments.
    const min = Math.min(width, 128 + (range ? range.offsetWidth + CHIP_GAP : 0));
    return { node, width, min };
  });
  let count = sizes.length;
  let remaining = available + CHIP_GAP - sizes.reduce((sum, item) => sum + item.min + CHIP_GAP, 0);
  if (remaining < 0 && count > 1) {
    remaining -= MORE_WIDTH + CHIP_GAP;
    while (remaining < 0 && count > 1) {
      count--;
      remaining += sizes[count]!.min + CHIP_GAP;
    }
  }
  const visible = sizes.slice(0, count).sort((a, b) => a.width - a.min - (b.width - b.min));
  for (const [index, { node, width, min }] of visible.entries()) {
    const extra = Math.min(width - min, Math.floor(remaining / (count - index)));
    remaining -= extra;
    if (min + extra < width) node.parentElement!.style.maxWidth = Math.max(0, min + extra) + "px";
  }
  return count;
}

// Keep the original paragraphs and node views intact for selection, undo and serialization.
export function ComposerAnnotationOverflow({ editor }: { editor: Editor | null }) {
  const gt = useGT();
  const [extras, setExtras] = useState<Extra[]>([]);
  const [open, setOpen] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fit the leading annotation nodes to the actual editor and font metrics
  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const root = editor.view.dom;
    let nodes: HTMLElement[] = [];
    const measure = () => {
      const style = getComputedStyle(root);
      const available =
        root.clientWidth -
        parseFloat(style.paddingInlineStart) -
        parseFloat(style.paddingInlineEnd);
      // Measure unconstrained chips in one layout pass, including those in overflow.
      for (const node of nodes) node.parentElement!.style.removeProperty("max-width");
      const count = fitAnnotations(nodes, Math.floor(available));
      const hidden: Extra[] = [];
      for (const [index, node] of nodes.entries()) {
        const wrapper = node.parentElement!;
        wrapper.toggleAttribute("data-overflow", index >= count);
        wrapper.toggleAttribute("data-overflow-start", index === count);
        if (index >= count)
          hidden.push({
            node,
            detail: node.dataset.annotationPreview ?? "",
            label: node.textContent ?? "",
            remove:
              node.querySelector("[data-annotation-remove]")?.getAttribute("aria-label") ?? null,
          });
      }
      setExtras((previous) =>
        previous.length === hidden.length &&
        previous.every(
          (item, index) =>
            item.node === hidden[index]?.node &&
            item.detail === hidden[index]?.detail &&
            item.label === hidden[index]?.label &&
            item.remove === hidden[index]?.remove,
        )
          ? previous
          : hidden,
      );
      if (!hidden.length) setOpen(false);
    };
    let stopResize: (() => void) | undefined;
    const sync = (changes?: MutationRecord[]) => {
      const next: HTMLElement[] = [];
      const { doc } = editor.state;
      for (let index = 0; index < doc.childCount; index++) {
        const paragraph = doc.child(index);
        if (
          paragraph.childCount !== 1 ||
          !paragraph.firstChild?.isAtom ||
          paragraph.firstChild.isText
        )
          break;
        const node = root.children[index]?.querySelector<HTMLElement>("[data-annotation-content]");
        if (!node) break;
        next.push(node);
      }
      if (next.length === nodes.length && next.every((node, index) => node === nodes[index])) {
        if (nodes.length && changes?.some((change) => change.type === "attributes")) measure();
        return;
      }
      const updated = new Set(next);
      for (const node of nodes) {
        if (updated.has(node)) continue;
        const wrapper = node.parentElement;
        wrapper?.style.removeProperty("max-width");
        wrapper?.removeAttribute("data-standalone");
        wrapper?.removeAttribute("data-overflow");
        wrapper?.removeAttribute("data-overflow-start");
      }
      stopResize?.();
      nodes = next;
      for (const node of nodes) {
        node.parentElement!.toggleAttribute("data-standalone", true);
      }
      if (nodes.length) stopResize = observeResize(root, measure);
      measure();
    };
    const mutation = new MutationObserver(sync);
    mutation.observe(root, {
      childList: true,
      subtree: true,
      attributeFilter: ["data-annotation-preview", "data-annotation-label"],
    });

    sync();
    return () => {
      mutation.disconnect();
      stopResize?.();
    };
  }, [editor]);

  const slot = extras[0]?.node.nextElementSibling;
  if (!slot) return null;
  return createPortal(
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={gt`More`}
        render={
          <button
            type="button"

            className="h-[30px] w-[36px] rounded-lg bg-muted text-panel text-muted-foreground tabular-nums hover:text-foreground aria-expanded:text-foreground"
          />
        }
      >
        +{extras.length}
      </PopoverTrigger>
      <PopoverPopup
        {...composerFloatingLayerProps}
        width="md"
        side="top"
        align="end"
        padding="none"
        finalFocus={false}
      >
        <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto p-1">
          {extras.map(({ node, detail, label, remove }) => (
            <div
              key={node.id}
              className="flex items-center gap-1 rounded-sm pe-1.5 hover:bg-accent/50 has-focus-visible:bg-accent/50"
            >
              <button
                type="button"
                className="min-w-0 flex-1 truncate py-1.5 ps-2 text-start text-panel leading-snug"
                aria-label={label}
                aria-description={detail}
                onClick={() => {
                  setOpen(false);
                  node.querySelector<HTMLButtonElement>("button")?.click();
                }}
              >
                <span className="block truncate">{label}</span>
                {detail && (
                  <span className="block truncate text-xs leading-4 text-muted-foreground">
                    {detail}
                  </span>
                )}
              </button>
              {remove && (
                <button
                  type="button"
                  className="flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
                  aria-label={remove}
                  onClick={() =>
                    node.querySelector<HTMLButtonElement>("[data-annotation-remove]")?.click()
                  }
                >
                  <XIcon className="size-3.5" strokeWidth={1.5} />
                </button>
              )}
            </div>
          ))}
        </div>
      </PopoverPopup>
    </Popover>,
    slot,
  );
}
