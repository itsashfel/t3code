import { useGT } from "gt-react";
import type { ReviewCommentContext } from "~/reviewCommentContext";
import { ComposerReviewCommentDetails } from "./composerContextPresentation";
import { DiffCommentAnnotation } from "./diffs/DiffCommentAnnotation";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "./ui/dialog";

export function ReviewCommentDialog({
  comment,
  onCancel,
  onSave,
}: {
  comment: ReviewCommentContext;
  onCancel: () => void;
  onSave: (text: string) => void;
}) {
  const gt = useGT();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{gt`Edit comment`}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <ComposerReviewCommentDetails comment={{ ...comment, text: "" }} />
          <DiffCommentAnnotation
            kind="draft"
            text={comment.text}
            rangeLabel={comment.rangeLabel}
            onCancel={onCancel}
            onComment={onSave}
            submitLabel={gt`Save`}
          />
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
