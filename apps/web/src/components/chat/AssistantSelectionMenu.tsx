import { useGT } from "gt-react";
import { Button } from "../ui/button";
import { SelectionToolbar } from "../ui/selection-toolbar";
import { use, type ComponentPropsWithRef, type MouseEventHandler, type Ref } from "react";
import { HiddenThreadContext } from "./backgroundThread";

export function AssistantSelectionMenu({
  ref,
  className,
  onBlur,
  onKeyUp,
  citeButtonRef,
  tooLong,
  onCite,
  onAskInSideChat,
  onRead,
  dismiss,
}: Pick<ComponentPropsWithRef<"div">, "ref" | "className" | "onBlur" | "onKeyUp"> & {
  citeButtonRef?: Ref<HTMLButtonElement>;
  tooLong: boolean;
  onCite: MouseEventHandler<HTMLButtonElement> | undefined;
  onAskInSideChat: (() => void) | undefined;
  onRead?: (() => void) | undefined;
  dismiss: () => void;
}) {
  const hiddenThread = use(HiddenThreadContext);
  const gt = useGT();
  return (
    <SelectionToolbar
      ref={ref}
      onBlur={onBlur}
      onKeyUp={onKeyUp}
      tabIndex={-1}
      className={className}
      onPointerDown={(event) => event.preventDefault()}
      onDismiss={dismiss}
    >
      {onCite ? (
        <Button
          ref={citeButtonRef}
          type="button"
          size="toolbar-item"
          variant="ghost"
          disabled={tooLong}
          data-assistant-cite-action={hiddenThread ? undefined : tooLong ? "disabled" : "enabled"}
          aria-description={
            tooLong ? gt`Selection is too long to cite` : gt`Quote selection in composer`
          }
          onClick={onCite}
        >
          {tooLong ? gt`Shorten selection` : gt`Add to chat`}
        </Button>
      ) : null}
      {onAskInSideChat && !tooLong ? (
        <Button type="button" size="toolbar-item" variant="ghost" onClick={onAskInSideChat}>
          {gt`Ask in side chat`}
        </Button>
      ) : null}
      {onRead ? (
        <Button type="button" size="toolbar-item" variant="ghost" onClick={onRead}>
          {gt`Read from here`}
        </Button>
      ) : null}
    </SelectionToolbar>
  );
}
