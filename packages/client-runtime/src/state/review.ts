import {
  type ReviewBranchCommitsInput,
  type ReviewBranchCommitsResult,
  type ReviewDiffPreviewInput,
  type ReviewDiffPreviewResult,
  type ReviewDiffPreviewSource,
  VcsUnsupportedOperationError,
  WS_METHODS,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Semaphore from "effect/Semaphore";
import { request } from "../rpc/client.ts";
import { AsyncResult, Atom, type AtomRegistry } from "effect/reactivity";

import {
  createAtomCommandScheduler,
  createEnvironmentRpcCommand,
  createEnvironmentQueryAtomFamily,
  createEnvironmentRpcQueryAtomFamily,
  type QueryAnswerHandler,
} from "./runtime.ts";
import type { EnvironmentRegistry } from "../connection/registry.ts";

type ReviewFile = NonNullable<ReviewDiffPreviewInput["file"]>;

// The range RPC excludes its base. A commit preview supplies the root's subject but no date.
export interface ReviewCommitList {
  readonly commits: ReadonlyArray<{
    readonly sha: string;
    readonly subject: string;
    readonly committedAt: string | null;
  }>;
  readonly truncated: boolean;
}

const recentCommitLimit = 100;

// Only a local initial commit records its creation here. Clone and checkout entries
// can point at the same SHA much later, so never use their timestamps.
function initialCommitTime(reflog: string, sha: string) {
  const prefix = `${"0".repeat(sha.length)} ${sha} `;
  for (const line of reflog.split("\n")) {
    if (!line.startsWith(prefix)) continue;
    const seconds = / (\d{1,11}) [+-]\d{4}\tcommit \(initial\):/.exec(line)?.[1];
    if (seconds) return DateTime.formatIso(DateTime.makeUnsafe(Number(seconds) * 1000));
  }
  return null;
}

const readRecentCommits = Effect.fn("review.readRecentCommits")(function* (cwd: string) {
  // Most repositories need one range read. For shorter histories, find the oldest
  // available first-parent ancestor without walking one commit per round trip.
  let depth = recentCommitLimit;
  let upper = recentCommitLimit + 1;
  let lower = 0;
  let range: ReviewBranchCommitsResult = { commits: [], truncated: false };
  while (lower + 1 < upper) {
    const result = yield* request(WS_METHODS.reviewGetBranchCommits, {
      cwd,
      baseRef: `HEAD~${depth}`,
    }).pipe(
      Effect.catchTags({
        GitCommandError: (error) =>
          error.operation === "GitVcsDriver.resolveReviewMergeBase" && error.exitCode === 128
            ? Effect.succeed(null)
            : Effect.fail(error),
      }),
    );
    if (result === null) {
      upper = depth;
    } else {
      // An unborn HEAD returns an empty list even for an explicit ancestor.
      if (result.commits.length === 0) return result;
      if (result.commits.length >= recentCommitLimit) return { ...result, truncated: true };
      lower = depth;
      range = result;
    }
    // Check newly initialized repositories before bisecting the remaining depths.
    depth = depth === recentCommitLimit ? 2 : Math.floor((lower + upper) / 2);
  }

  const boundary = yield* request(WS_METHODS.reviewGetDiffPreview, {
    cwd,
    sourceKind: "branch-range",
    baseRef: `${range.commits[0]?.sha ?? "HEAD"}~${lower}`,
    metadataOnly: true,
    trackedOnly: true,
  });
  const sha = boundary.sources.find((source) => source.kind === "branch-range")?.mergeBase;
  if (!sha || sha === "HEAD") return range;
  const root = yield* request(WS_METHODS.reviewGetDiffPreview, {
    cwd,
    commitSha: sha,
    metadataOnly: true,
  }).pipe(
    Effect.catchTags({
      GitCommandError: (error) =>
        // A shallow boundary can have a parent that is unavailable locally.
        range.commits.length > 0 && error.operation === "GitVcsDriver.reviewCommit"
          ? Effect.succeed(null)
          : Effect.fail(error),
    }),
  );
  if (!root) return range;
  const subject = root.sources.find((source) => source.kind === "commit")?.commitSubject;
  const committedAt = yield* request(WS_METHODS.projectsReadFile, {
    cwd,
    relativePath: ".git/logs/HEAD",
    allowMissing: true,
  }).pipe(
    Effect.map((log) => initialCommitTime(log.contents, sha)),
    Effect.orElseSucceed(() => null),
  );
  return {
    commits: [...range.commits, { sha, subject: subject ?? sha.slice(0, 7), committedAt }],
    truncated: false,
  } satisfies ReviewCommitList;
});

interface PatchCheckState {
  /** The newest preview this patch is known to match, or to have been read after. */
  readonly checked: ReviewDiffPreviewResult | undefined;
  /** Bumped to re-read the patch. */
  readonly revision: number;
  /** The user Refresh count last seen, and whether one still waits for its preview to settle. */
  readonly userRefreshes: number;
  readonly userRefreshPending: boolean;
}

function mergeReviewDiffPreviewCompletion(
  tracked: ReviewDiffPreviewResult,
  completion: ReviewDiffPreviewResult,
): ReviewDiffPreviewResult {
  if (completion.completionMode === "unchanged") {
    const { incomplete: _incomplete, completionToken: _token, ...base } = tracked;
    return {
      ...base,
      generatedAt: completion.generatedAt,
    };
  }
  if (completion.completionMode === "append-files") {
    const deltaByKind = new Map(completion.sources.map((source) => [source.kind, source]));
    const { incomplete: _incomplete, completionToken: _token, ...base } = tracked;
    return {
      ...base,
      generatedAt: completion.generatedAt,
      sources: tracked.sources.map((source) => {
        const delta = deltaByKind.get(source.kind);
        if (delta === undefined) return source;
        const mergedFiles =
          source.files === undefined && delta.files === undefined
            ? undefined
            : [...(source.files ?? []), ...(delta.files ?? [])].sort((left, right) =>
                left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
              );
        return {
          ...delta,
          ...(mergedFiles === undefined ? {} : { files: mergedFiles }),
        };
      }),
    };
  }
  return completion;
}

/** The server's content fingerprint for a file, from a preview source or a patch read. */
const fileFingerprint = (source: ReviewDiffPreviewSource | undefined, file: ReviewFile) =>
  source?.files?.find((stat) => stat.path === file.path && stat.previousPath === file.previousPath)
    ?.fingerprint;

export function createReviewEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
  options: {
    readonly onDiffPreviewAnswer?: QueryAnswerHandler<
      ReviewDiffPreviewInput,
      ReviewDiffPreviewResult
    >;
  } = {},
) {
  const patchReads = Semaphore.makeUnsafe(4);
  // Kept alive so a swept node does not reset the count and fake a Refresh.
  const userRefreshes = Atom.family((_previewKey: string) => Atom.make(0).pipe(Atom.keepAlive));
  const previewKey = (target: { readonly environmentId: string; readonly input: unknown }) =>
    JSON.stringify([target.environmentId, target.input]);
  const diffFileScheduler = createAtomCommandScheduler();
  const diffPreview = createEnvironmentRpcQueryAtomFamily(runtime, {
    label: "environment-data:review:diff-preview",
    tag: WS_METHODS.reviewGetDiffPreview,
    staleTimeMs: 5_000,
    execute: Effect.fn("review.diffPreview")(function* (
      input: ReviewDiffPreviewInput,
      emit: (value: ReviewDiffPreviewResult) => Effect.Effect<void>,
      previous: Option.Option<ReviewDiffPreviewResult>,
    ) {
      const requestInput =
        input.file === undefined ? { ...input, includeFileFingerprints: true } : input;
      const hasCompletePreview = Option.exists(previous, (preview) => !preview.incomplete);
      if (
        !hasCompletePreview &&
        input.sourceKind &&
        !input.file &&
        !input.commitSha &&
        !input.trackedOnly
      ) {
        const tracked = yield* request(WS_METHODS.reviewGetDiffPreview, {
          ...requestInput,
          trackedOnly: true,
        });
        // Older servers ignore trackedOnly and already return the complete preview.
        if (!tracked.incomplete) return tracked;
        yield* emit(tracked);
        if (tracked.completionToken !== undefined) {
          const completion = yield* request(WS_METHODS.reviewGetDiffPreview, {
            ...requestInput,
            completionToken: tracked.completionToken,
            completionDelta: true,
          });
          return mergeReviewDiffPreviewCompletion(tracked, completion);
        }
      }
      return yield* request(WS_METHODS.reviewGetDiffPreview, requestInput);
    }),
    ...(options.onDiffPreviewAnswer === undefined ? {} : { onAnswer: options.onDiffPreviewAnswer }),
  });
  // A file patch is a slice of the comparison its preview generated. Each newly settled preview
  // re-reads a loaded patch unless the server fingerprinted both from the same file content.
  const previewRevision = (
    target: Parameters<typeof diffPreview>[0],
    file: ReviewFile,
    patch: Atom.Atom<AsyncResult.AsyncResult<ReviewDiffPreviewSource, unknown>>,
  ) => {
    // Held outside the node so a swept and rebuilt node does not report a revision change.
    const states = new WeakMap<AtomRegistry.AtomRegistry, PatchCheckState>();
    return Atom.make((get) => {
      // Reading the preview here keeps its query mounted while any of its patches is read.
      const result = get(diffPreview(target));
      const refreshes = get(userRefreshes(previewKey(target)));
      const latest = Option.getOrUndefined(AsyncResult.value(result));
      const previous = states.get(get.registry);
      if (previous === undefined) {
        // Built just before the patch's first read starts, so that read is newer than `latest`.
        states.set(get.registry, {
          checked: latest,
          revision: 0,
          userRefreshes: refreshes,
          userRefreshPending: false,
        });
        return 0;
      }
      let { checked, revision } = previous;
      // A user Refresh re-reads every loaded patch once its preview settles.
      let userRefreshPending = previous.userRefreshPending || refreshes !== previous.userRefreshes;
      // A failed refresh keeps its last value, which was already checked.
      const settled = result.waiting ? undefined : latest;
      if (settled !== undefined && settled !== checked) {
        const expected = fileFingerprint(
          settled.sources.find((source) => source.kind === file.sourceKind),
          file,
        );
        // Subscribed only while a check is due, so a pending read is checked once it settles.
        const read = get(patch);
        const readSettled = !read.waiting && read._tag !== "Initial";
        // Wait for a pending read only when its fingerprint can still prove it fresh.
        if (userRefreshPending || expected === undefined || readSettled) {
          const fresh =
            !userRefreshPending &&
            expected !== undefined &&
            readSettled &&
            read._tag === "Success" &&
            fileFingerprint(read.value, file) === expected;
          if (!fresh) revision += 1;
          checked = settled;
          userRefreshPending = false;
        }
      }
      states.set(get.registry, {
        checked,
        revision,
        userRefreshes: refreshes,
        userRefreshPending,
      });
      return revision;
    });
  };
  return {
    branchCommits: createEnvironmentQueryAtomFamily(runtime, {
      label: "environment-data:review:branch-commits",
      execute: ({ recent, ...input }: ReviewBranchCommitsInput & { recent?: boolean }) =>
        recent && input.baseRef === undefined
          ? readRecentCommits(input.cwd)
          : request(WS_METHODS.reviewGetBranchCommits, input),
      staleTimeMs: 5_000,
    }),
    diffPreview,
    /**
     * Call before refreshing a preview for a user Refresh: once it settles, its loaded patches
     * re-read even if unchanged.
     */
    markDiffPreviewUserRefresh: (
      registry: AtomRegistry.AtomRegistry,
      target: Parameters<typeof diffPreview>[0],
    ) => registry.update(userRefreshes(previewKey(target)), (count) => count + 1),
    diffFilePatch: createEnvironmentQueryAtomFamily(runtime, {
      label: "environment-data:review:diff-file-patch",
      staleTimeMs: 5 * 60_000,
      refreshTrigger: ({ environmentId, input }, patch) =>
        input.preview === undefined
          ? undefined
          : previewRevision({ environmentId, input: input.preview }, input.request.file, patch),
      execute: (input: {
        request: ReviewDiffPreviewInput & { file: ReviewFile };
        cacheKey: string;
        /** The preview this patch belongs to; its revisions refresh the patch. */
        preview?: ReviewDiffPreviewInput;
      }) =>
        request(WS_METHODS.reviewGetDiffPreview, {
          ...input.request,
          includeFileFingerprints: true,
        }).pipe(
          patchReads.withPermit,
          Effect.flatMap((result) => {
            const source = result.sources.find(
              (source) => source.kind === input.request.file.sourceKind,
            );
            return source
              ? Effect.succeed(source)
              : Effect.fail(
                  new VcsUnsupportedOperationError({
                    operation: "review.diffFilePatch",
                    kind: "git",
                    detail: "Diff no longer available. Refresh the comparison.",
                  }),
                );
          }),
        ),
    }),
    diffFileContents: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:review:diff-file-contents",
      tag: WS_METHODS.reviewGetDiffFileContents,
      scheduler: diffFileScheduler,
      concurrency: {
        mode: "singleFlight",
        key: ({ environmentId, input }) =>
          JSON.stringify([
            environmentId,
            input.cwd,
            input.sourceKind,
            input.baseRef,
            input.headRef,
            input.oldPath,
            input.newPath,
            input.changeType,
          ]),
      },
    }),
  };
}
