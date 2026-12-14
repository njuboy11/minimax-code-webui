// Bunny 设置 → 远程: the gate in front of the reused 接入 IM panel.
//
// The claims are asserted through `renderToStaticMarkup` — this package has no jsdom — so the
// branches are pinned as markup: a host that refuses the read is answered in the dialog's own
// words and the panel is never mounted to toast the runtime's English refusal, a read in flight
// says so, and a host that answered gets the panel itself.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createWebuiChannelOwner } from "../../src/client/features/channel/application/channel-owner.js";
import type { ChannelPort } from "../../src/client/features/channel/contracts/channel-port.js";
import {
  BunnyRemotePanelGate,
  WEBUI_BUNNY_REMOTE_UNAVAILABLE,
} from "../../src/client/shell/BunnyRemotePanelGate.js";

const PANEL_MARK = 'data-webui-component="channel-connect-panel"';

/** The gate as the reader sees it, once the owner's own read has settled (or not started). */
async function gate(port: ChannelPort, read = true): Promise<string> {
  const owner = createWebuiChannelOwner({ port });
  if (read) await owner.load();
  return renderToStaticMarkup(createElement(BunnyRemotePanelGate, { owner }));
}

describe("the Bunny 远程 gate", () => {
  it("answers a host that refuses the read in the dialog's own words", async () => {
    const markup = await gate({
      listChannelConnections: () =>
        Promise.reject(new Error("runtime host does not expose the channel bridge")),
    });
    expect(markup).toContain(WEBUI_BUNNY_REMOTE_UNAVAILABLE);
    expect(markup).not.toContain(PANEL_MARK);
  });

  it("answers an unwired transport the same way", async () => {
    const markup = await gate({});
    expect(markup).toContain(WEBUI_BUNNY_REMOTE_UNAVAILABLE);
    expect(markup).not.toContain(PANEL_MARK);
  });

  it("says a read in flight, and mounts no panel that could toast a refusal", async () => {
    const markup = await gate({}, false);
    expect(markup).toContain("正在读取渠道面板");
    expect(markup).not.toContain(PANEL_MARK);
  });

  it("mounts the panel once the host has answered", async () => {
    const markup = await gate({
      listChannelConnections: async () => ({ connections: [] }),
    });
    expect(markup).toContain(PANEL_MARK);
    expect(markup).not.toContain(WEBUI_BUNNY_REMOTE_UNAVAILABLE);
  });
});
