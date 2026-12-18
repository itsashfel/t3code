import { useGT } from "gt-react";
import type { ComponentProps } from "react";
import { cn } from "~/lib/utils";

export function SelectionToolbar({
  className,
  onDismiss,
  ...props
}: ComponentProps<"div"> & { onDismiss: () => void }) {
  const gt = useGT();
  return (
    <div
      {...props}
      role="toolbar"
      aria-label={gt`Selection actions`}
      className={cn(
        "fixed z-50 flex flex-wrap overflow-hidden rounded-surface border border-foreground/10 bg-popover text-popover-foreground shadow-sm",
        "*:data-[slot=button]:flex-auto *:data-[slot=button]:rounded-none [&>button+button]:border-s-foreground/10",
        className,
      )}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          onDismiss();
        }
      }}
    />
  );
}
