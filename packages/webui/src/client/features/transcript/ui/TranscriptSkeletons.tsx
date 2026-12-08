// TranscriptSkeletons — the first-paint placeholder shown when the transcript
// viewport is still loading history: `chat-skeleton` for ongoing sessions and
// `greeting-skeleton` for fresh / no-history cases.
//
// The transcript owns bubble alignment, column width and spacing. The shared
// skeleton owns every bar's visual style and loading pulse.
//
// The content column below MUST track `.webui-session-layout .message-list`'s
// `max-width` in `transcript.css`. These skeletons stand in for the message
// list while history loads, so a wider skeleton makes the transcript jump
// sideways when the real content lands. Both read the same width axis
// (`--webui-chat-content-width`, declared on `.webui-session-layout`), with
// the same fallback, so a drag or a window resize moves them together.
// `webui-w0-css-structure.test.ts` asserts the two stay in lockstep.
//
// Only transcript layout stays local; loading appearance stays shared.

import type { CSSProperties } from "react";
import { WebuiInline, WebuiStack } from "../../../ui/layout-primitives.js";
import { WebuiSkeleton, WebuiSkeletonGroup } from "../../../ui/page.js";

/**
 * The fallback of the shared width axis, which `.message-list` writes the same
 * way. Kept as a named constant so the coupling is visible at the call sites
 * and the guard test can assert against it directly.
 */
export const SKELETON_CONTENT_MAX_WIDTH_PX = 736;

/** The width axis the transcript column and these skeletons both read. */
const SKELETON_CONTENT_MAX_WIDTH = `var(--webui-chat-content-width, ${SKELETON_CONTENT_MAX_WIDTH_PX}px)`;

export function ChatSkeleton(): React.JSX.Element {
  return (
    <WebuiStack className="flex-1 overflow-hidden" data-testid="chat-skeleton">
      <WebuiStack
        style={{ maxWidth: SKELETON_CONTENT_MAX_WIDTH }}
      >
        <WebuiInline justify="end">
          <WebuiSkeleton />
        </WebuiInline>
        <WebuiStack className="mt-5">
          <WebuiSkeletonGroup rows={8} />
          <WebuiStack gap="small" className="mt-2">
            <WebuiSkeletonGroup rows={4} />
          </WebuiStack>
        </WebuiStack>
      </WebuiStack>
    </WebuiStack>
  );
}

export function GreetingSkeleton(): React.JSX.Element {
  return (
    <WebuiStack className="flex-1 overflow-hidden" data-testid="greeting-skeleton">
      <WebuiStack
        className="mx-auto"
        style={{ maxWidth: SKELETON_CONTENT_MAX_WIDTH }}
      >
        <WebuiSkeleton />
        <WebuiStack className="mt-4">
          <WebuiSkeletonGroup rows={8} />
          <WebuiStack gap="small" className="mt-2">
            <WebuiSkeletonGroup rows={4} />
          </WebuiStack>
        </WebuiStack>
      </WebuiStack>
    </WebuiStack>
  );
}
