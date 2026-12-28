import { cn } from "~/lib/utils";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";

interface PanelTabCloseButtonProps {
  /** The tab icon the close glyph replaces on hover. Without it, the button trails the title. */
  children?: ReactNode;
  label: string;
  onClick: () => void;
  tooltip?: string;
  visible?: boolean;
}

export function PanelTabCloseButton({
  children,
  label,
  onClick,
  tooltip,
  visible,
}: PanelTabCloseButtonProps) {
  const button =
    children === undefined ? (
      <button
        type="button"
        // Floats over the end of the title, which fades out beneath it while the tab is hovered.
        className={cn(
          "absolute inset-y-0 right-1 my-auto size-5 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:flex group-hover/tab:flex",
          visible ? "flex" : "hidden",
        )}
        aria-label={label}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={onClick}
      >
        <X className="size-3" />
      </button>
    ) : (
      <button
        type="button"
        className="cursor-pointer group/close relative flex size-4 shrink-0 items-center justify-center rounded-sm hover:bg-accent"
        aria-label={label}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={onClick}
      >
        <span className="relative flex size-3 items-center justify-center group-hover/tab:hidden group-focus-visible/close:hidden">
          {children}
        </span>
        <X className="hidden size-3 group-hover/tab:block group-focus-visible/close:block" />
      </button>
    );

  if (!tooltip) return button;

  return <SharedTooltipTrigger render={button} label={tooltip} />;
}
