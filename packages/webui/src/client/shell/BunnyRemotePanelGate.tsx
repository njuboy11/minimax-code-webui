// Bunny 设置 → 远程: the reused 接入 IM panel, mounted only on a host that can serve it.
//
// The panel says a failed read as a toast, in the runtime's own words. A host that carries no
// channel bridge refuses every read, so mounting the panel there greets the reader with an
// English refusal beside a create button that cannot work. The gate reads once first: a host
// that cannot list bots is answered in the dialog's own words, and the panel is mounted only
// once the list has actually been read — or when there are rows to keep on screen, because a
// later failed read is the panel's own news and not a reason to take its list away.
import { useEffect, useSyncExternalStore, type ComponentProps, type ReactElement } from "react";

import { ChannelConnectPanel } from "../features/channel/ui/ChannelConnectPanel.public.js";
import { FeedbackBusy, FeedbackEmpty } from "../ui/feedback.js";

/** What the tab says when this connection has no channel bridge to read. */
export const WEBUI_BUNNY_REMOTE_UNAVAILABLE = "当前连接没有可用的渠道面板";

export function BunnyRemotePanelGate({
  owner,
}: {
  readonly owner: ComponentProps<typeof ChannelConnectPanel>["owner"];
}): ReactElement {
  const snapshot = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getSnapshot);
  useEffect(() => {
    void owner.load();
  }, [owner]);
  // The panel is mounted once the host has answered, or while it still has rows to show: a
  // later failed read is the panel's own news, and not a reason to take its list away.
  if (snapshot.status === "ready" || snapshot.connections.length > 0) {
    return <ChannelConnectPanel owner={owner} />;
  }
  if (snapshot.status === "error") {
    return <FeedbackEmpty title={WEBUI_BUNNY_REMOTE_UNAVAILABLE} testId="bunny-remote-unavailable" />;
  }
  return <FeedbackBusy label="正在读取渠道面板" testId="bunny-remote-loading" />;
}
