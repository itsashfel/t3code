import { useRouter } from "@tanstack/react-router";
import { useEffect, useState, type ComponentProps } from "react";

import { isEditableFocused } from "~/lib/editableFocus";
import { TYPE_TO_FOCUS_FLOATING_LAYER_SELECTOR } from "../chat/composerFocusRedirect";
import { Sidebar, useSidebar } from "../ui/sidebar";

const EDGE_WIDTH = 6;
const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 220;

function hasOpenLayer() {
  return document.querySelector(TYPE_TO_FOCUS_FLOATING_LAYER_SELECTOR) !== null;
}

export function ThreadSidebarPanel(props: ComponentProps<typeof Sidebar>) {
  const { open, isMobile } = useSidebar();
  const router = useRouter();
  const [peeking, setPeeking] = useState(false);
  const enabled = !isMobile && !open;
  if (!enabled && peeking) setPeeking(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- observe the window edge without putting a hit target over the chat or the native resize border
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    const capture = { capture: true, signal };
    let timer: number | undefined;
    const cancel = () => {
      if (timer === undefined) return;
      window.clearTimeout(timer);
      timer = undefined;
    };

    const cleanup = () => {
      cancel();
      controller.abort();
    };
    document.addEventListener("pointerdown", cancel, capture);
    if (!peeking) {
      const approach = (event: PointerEvent) => {
        if (event.clientX >= EDGE_WIDTH || event.buttons !== 0 || event.pointerType !== "mouse") {
          cancel();
          return;
        }
        if (timer !== undefined) return;
        timer = window.setTimeout(() => {
          timer = undefined;
          if (!hasOpenLayer()) setPeeking(true);
        }, OPEN_DELAY_MS);
      };
      document.addEventListener("pointermove", approach, capture);
      document.addEventListener("pointerleave", cancel, { signal });
      window.addEventListener("blur", cancel, { signal });
      return cleanup;
    }

    const close = () => setPeeking(false);
    const leave = () => {
      if (timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        if (hasOpenLayer()) return;
        if (document.activeElement?.closest("[data-app-sidebar]") && isEditableFocused()) return;
        close();
      }, CLOSE_DELAY_MS);
    };
    const onPointer = (event: PointerEvent) => {
      if (
        event.buttons !== 0 ||
        (event.target instanceof Element &&
          event.target.closest("[data-app-sidebar], [data-sidebar-control]"))
      ) {
        cancel();
      } else {
        leave();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || hasOpenLayer())
        return;
      // Let sidebar fields handle Escape first, but intercept it before the chat composer.
      const inside = event.target instanceof Element && event.target.closest("[data-app-sidebar]");
      if (inside && event.eventPhase === Event.CAPTURING_PHASE) return;
      event.preventDefault();
      event.stopPropagation();
      if (inside) {
        document
          .querySelector<HTMLElement>("[data-sidebar-control] button")
          ?.focus({ preventScroll: true });
      }
      close();
    };
    const unsubscribe = router.subscribe("onBeforeNavigate", close);
    document.addEventListener("pointerover", onPointer, capture);
    document.addEventListener("pointerup", onPointer, capture);
    document.addEventListener("pointerleave", leave, { signal });
    document.addEventListener("keydown", onKeyDown, capture);
    document.addEventListener("keydown", onKeyDown, { signal });
    window.addEventListener("blur", close, { signal });
    return () => {
      unsubscribe();
      cleanup();
    };
  }, [enabled, peeking, router]);

  return <Sidebar {...props} peeking={peeking} />;
}
