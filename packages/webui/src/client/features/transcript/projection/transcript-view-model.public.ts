// Published read model for a second transcript view.
//
// The workbench's task tab renders a task conversation beside the main
// conversation. It derives its view through the transcript's own projector
// (the same one the main transcript uses) rather than re-implementing grouping,
// durations or live merging, and publishes that projector so another business
// may read its own page and stream through the one projection.
import { projectWebuiTranscriptView as projectTranscriptView } from "./transcript-view-model.js";

export type WebuiTranscriptViewInput = Parameters<typeof projectTranscriptView>[0];
export type WebuiTranscriptView = ReturnType<typeof projectTranscriptView>;

export function projectWebuiTranscriptView(
  input: WebuiTranscriptViewInput,
): WebuiTranscriptView {
  return projectTranscriptView(input);
}
