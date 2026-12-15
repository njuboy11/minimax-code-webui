// Published message renderer for a second transcript view.
//
// The shell renders its transcript through `SessionTranscript`; the workbench's
// task tab reads a task conversation in the side panel through this wrapper,
// keeping the single message renderer (user bubble, process disclosure,
// duration, markdown body) shared instead of duplicating it.
import type { ComponentProps, ReactElement } from "react";

import { MessageItem as InternalMessageItem } from "./MessageItem.js";

export type WebuiTranscriptMessageItemProps = ComponentProps<typeof InternalMessageItem>;

export function WebuiTranscriptMessageItem(
  props: WebuiTranscriptMessageItemProps,
): ReactElement {
  return <InternalMessageItem {...props} />;
}
