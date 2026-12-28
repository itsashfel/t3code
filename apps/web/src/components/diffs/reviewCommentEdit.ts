import { RunId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { isFileReviewSectionId } from "@t3tools/shared/reviewCommentFormat";
import { create } from "zustand";
import {
  composerTargetKey,
  type ComposerThreadTarget,
  useComposerDraftStore,
} from "~/composerDraftStore";
import { useDiffPanelStore } from "~/diffPanelStore";
import type { ReviewCommentContext } from "~/reviewCommentContext";
import { useRightPanelStore } from "~/rightPanelStore";

const useEditRequest = create<{ target: string; id: string } | null>(() => null);

export function editReviewComment(
  ref: ScopedThreadRef,
  target: ComposerThreadTarget,
  comment: ReviewCommentContext,
) {
  const { sectionId, filePath, id } = comment;
  const panel = useRightPanelStore.getState();
  const diff = useDiffPanelStore.getState();
  if (isFileReviewSectionId(sectionId)) {
    panel.openFile(ref, filePath, comment.endIndex + 1);
  } else {
    if (sectionId === "branch" || sectionId === "unstaged") diff.selectGitScope(ref, sectionId);
    else if (sectionId.startsWith("turn:"))
      diff.selectTurn(ref, RunId.make(sectionId.slice(5)), filePath);
    else if (sectionId.startsWith("commit:")) diff.selectCommit(ref, sectionId.slice(7), null);
    else return false;
    panel.open(ref, "diff");
  }
  useEditRequest.setState({ target: composerTargetKey(target), id }, true);
  return true;
}

export function stopEditingReviewComment() {
  useEditRequest.setState(null, true);
}

export function useEditingReviewComment(target: ComposerThreadTarget) {
  const request = useEditRequest((state) =>
    state?.target === composerTargetKey(target) ? state : null,
  );
  return useComposerDraftStore((store) =>
    request
      ? store.getComposerDraft(target)?.reviewComments.find((comment) => comment.id === request.id)
      : undefined,
  );
}
