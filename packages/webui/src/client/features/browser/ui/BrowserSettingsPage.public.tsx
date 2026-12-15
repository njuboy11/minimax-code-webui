// The browser settings page.
//
// The four switches and the bridge installation key used to hang under the
// browser panel, in the tool area. They are settings, and a setting that lives
// in a panel is a setting nobody finds without opening that panel first — so
// they moved to the Settings page, where the rest of the person's preferences
// already live.
//
// The page belongs to the browser business and is published, because the
// browser family owns the vocabulary: what a surface is, what Full CDP widens,
// and what the bridge key pairs with. The settings page mounts this; it does
// not restate what a switch means, because a second copy of that copy is a
// second answer to the same question.
//
// The owner is the browser family's, and it is the same owner the panel reads:
// a switch moved here reaches the panel in the tool area without the panel
// re-reading the host.

import { useCallback, useEffect, useState, type ReactElement } from "react";

import { SettingsPage, SettingsRow, SettingsSection } from "../../../ui/settings-layout.js";
import { WebuiButton, WebuiButtonLink } from "../../../ui/button.js";
import { WebuiSegmentedControl } from "../../../ui/segmented-control.js";
import {
  readWebuiLinkOpenPreference,
  writeWebuiLinkOpenPreference,
  type WebuiLinkOpenDestination,
} from "../../../platform/link-open-preferences.js";
import { WebuiDialog, WebuiDialogActions } from "../../../ui/dialog.js";
import { useWebuiPortSlice } from "../../../bindings/port-slices-context.js";
import { useWebuiBrowserCapabilities } from "../../../bindings/browser-capabilities.js";
import { useWebuiToast } from "../../../ui/toast.js";
import {
  useWebuiBrowserAuthorization,
  useWebuiBrowserAuthorizationState,
} from "../bindings/use-browser-authorization.public.js";
import type { WebuiBrowserAuthorizationToggle } from "../contracts/browser-port.js";
import type { WebuiBridgeBrowserSurface } from "../../../../shared/contracts/browser.js";
import {
  BrowserAuthorizationSwitches,
  BrowserInstallationKey,
} from "./BrowserAuthorizationSwitches.public.js";

const BRIDGE_EXTENSION_ROWS: readonly {
  readonly surface: WebuiBridgeBrowserSurface;
  readonly title: string;
}[] = [
  { surface: "chrome", title: "Google Chrome" },
  { surface: "edge", title: "Microsoft Edge" },
];

type ExtensionProbeState =
  | { readonly kind: "idle" }
  | { readonly kind: "loading" }
  | { readonly kind: "connected"; readonly targets: number }
  | { readonly kind: "disconnected" }
  | { readonly kind: "error"; readonly detail: string };

const INITIAL_PROBES: Readonly<Record<WebuiBridgeBrowserSurface, ExtensionProbeState>> = {
  chrome: { kind: "idle" },
  edge: { kind: "idle" },
};

function describeExtensionProbe(probe: ExtensionProbeState, authorized: boolean): string {
  if (!authorized) return "未授权：打开上方开关后才能连接扩展。";
  switch (probe.kind) {
    case "idle":
    case "loading":
      return "正在检测扩展连接…";
    case "connected":
      return probe.targets > 0
        ? `扩展已连接，发现 ${probe.targets} 个标签页。`
        : "扩展已连接，暂无打开的标签页。";
    case "disconnected":
      return "扩展未连接：请在浏览器中打开并配对扩展，然后点「刷新状态」。";
    case "error":
      return `检测失败：${probe.detail}`;
  }
}

function extensionErrorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { readonly code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return "";
}

export function BrowserSettingsPage(): ReactElement {
  const owner = useWebuiBrowserAuthorization();
  const state = useWebuiBrowserAuthorizationState();
  const port = useWebuiPortSlice("browser");
  const toast = useWebuiToast();
  const { dom, storage: browserStorage } = useWebuiBrowserCapabilities();
  const [linkWeb, setLinkWeb] = useState<WebuiLinkOpenDestination>(() =>
    readWebuiLinkOpenPreference("web", browserStorage),
  );
  const [linkLocal, setLinkLocal] = useState<WebuiLinkOpenDestination>(() =>
    readWebuiLinkOpenPreference("local", browserStorage),
  );
  const linkOpenOptions: readonly { readonly value: WebuiLinkOpenDestination; readonly label: string }[] = [
    { value: "embedded", label: "内置浏览器" },
    { value: "system", label: "系统默认浏览器" },
  ];
  // The package is the host's, and the host knows where it is: the port builds
  // the URL because only it knows the token the route checks.
  const packageUrl = port?.browserExtensionPackageUrl?.();

  // The read is the owner's, and it is asked for once per mount: a second
  // caller re-reads the same answer rather than keeping a second copy of it.
  useEffect(() => {
    void owner?.load();
  }, [owner]);

  const onChange = useCallback(
    (toggle: WebuiBrowserAuthorizationToggle): void => {
      void owner?.toggle(toggle);
    },
    [owner],
  );

  // Absent until a read lands. A switch with no baseline is disabled rather
  // than rendered off: an off switch says the host says so, and here nobody
  // has said anything yet.
  const authorization = state?.status === "ready" ? state.authorization : undefined;
  const disabled = state === undefined || !state.canWrite || state.pending;
  const [probes, setProbes] = useState(INITIAL_PROBES);
  const [probeEpoch, setProbeEpoch] = useState(0);
  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const [uninstalling, setUninstalling] = useState(false);

  /* A bridged surface answers whether an extension session is live by listing
   * its targets: the runtime refuses with `browser_provider_unavailable` when
   * no paired extension is connected and with `browser_surface_not_authorized`
   * when the switch is off. That refusal is the status probe — no second
   * bridge endpoint is invented for it. */
  useEffect(() => {
    const listTargets = port?.listBrowserTargets;
    if (!listTargets || !authorization) return undefined;
    let cancelled = false;
    for (const { surface } of BRIDGE_EXTENSION_ROWS) {
      if (!authorization[surface]) {
        setProbes((current) => ({ ...current, [surface]: { kind: "idle" } }));
        continue;
      }
      setProbes((current) => ({ ...current, [surface]: { kind: "loading" } }));
      void Promise.resolve(listTargets({ surface })).then((result) => {
        if (cancelled) return;
        setProbes((current) => ({
          ...current,
          [surface]: { kind: "connected", targets: result.targets.length },
        }));
      }).catch((error: unknown) => {
        if (cancelled) return;
        const code = extensionErrorCode(error);
        if (code === "browser_provider_unavailable" || code === "browser_extension_disconnected") {
          setProbes((current) => ({ ...current, [surface]: { kind: "disconnected" } }));
          return;
        }
        setProbes((current) => ({
          ...current,
          [surface]: {
            kind: "error",
            detail: error instanceof Error ? error.message : String(error),
          },
        }));
      });
    }
    return () => { cancelled = true; };
  }, [port, authorization?.chrome, authorization?.edge, probeEpoch]);

  const canUninstall = state !== undefined && state.canWrite && !state.pending && !uninstalling;

  /* Uninstalling the extension from this host cannot delete files out of the
   * person's browser. What the host does own is the pairing: switching each
   * bridge surface off makes the runtime revoke that surface's credential,
   * close the live extension session and refuse the old credential from then
   * on. The confirmation says exactly that, and points at the browser's own
   * extensions page for the half the browser owns. */
  const uninstallExtension = async (): Promise<void> => {
    if (!owner) return;
    setUninstalling(true);
    try {
      await owner.toggle({ surface: "chrome", enabled: false });
      await owner.toggle({ surface: "edge", enabled: false });
      const failure = owner.getSnapshot().error;
      if (failure) toast.error(`卸载失败：${failure}`);
      else {
        toast.success(
          "浏览器扩展连接已卸载：本机配对凭证已撤销，扩展授权已关闭。请在 chrome://extensions 中移除扩展程序。",
        );
      }
      setProbeEpoch((current) => current + 1);
    } catch (error) {
      toast.error(`卸载失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setUninstalling(false);
      setConfirmUninstall(false);
    }
  };

  return (
    <SettingsPage testId="content-body">
      <BrowserAuthorizationSwitches
        authorization={authorization}
        onChange={onChange}
        disabled={disabled}
      />
      <BrowserInstallationKey
        readKey={state?.canReadInstallationKey && owner ? owner.readInstallationKey : undefined}
      />
      <SettingsSection
        title="浏览器扩展状态"
        testId="browser-extension-status"
        hint="扩展通过本机桥接连接；状态表示当前是否有已配对的扩展在线。"
      >
        {BRIDGE_EXTENSION_ROWS.map((row) => {
          const authorized = authorization?.[row.surface] === true;
          const probe = probes[row.surface];
          const connected = authorized && probe.kind === "connected";
          return (
            <SettingsRow
              key={row.surface}
              title={row.title}
              description={describeExtensionProbe(probe, authorized)}
              testId={`browser-extension-status-${row.surface}-row`}
            >
              <div className="webui-browser-extension-status-cell">
                <span
                  className={`webui-browser-extension-badge${connected ? " is-connected" : ""}`}
                  data-testid={`browser-extension-status-${row.surface}`}
                  data-webui-extension-state={connected ? "connected" : authorized ? "disconnected" : "off"}
                >
                  {connected ? "已连接" : authorized ? "未连接" : "未开启"}
                </span>
                <WebuiButton
                  variant="secondary"
                  size="compact"
                  data-testid={`browser-extension-refresh-${row.surface}`}
                  disabled={!authorized || state === undefined}
                  onClick={() => setProbeEpoch((current) => current + 1)}
                >
                  刷新状态
                </WebuiButton>
              </div>
            </SettingsRow>
          );
        })}
        <SettingsRow
          title="卸载浏览器扩展"
          description="撤销本机保存的 Chrome / Edge 桥接凭证并关闭浏览器授权；扩展程序本身需要你前往 chrome://extensions 手动移除。"
          testId="browser-extension-uninstall-row"
        >
          <WebuiButton
            variant="danger"
            size="compact"
            data-testid="browser-extension-uninstall"
            disabled={!canUninstall}
            onClick={() => setConfirmUninstall(true)}
          >
            卸载扩展
          </WebuiButton>
        </SettingsRow>
      </SettingsSection>
      <BrowserExtensionPackage packageUrl={packageUrl} />
      <SettingsSection
        title="链接"
        testId="link-open-section"
        hint="对话里的链接从哪里打开；选择内置浏览器时会打开右侧浏览器标签页。"
      >
        <SettingsRow
          title="网页链接打开位置"
          description="公开网页链接默认打开位置"
          testId="link-open-web-row"
        >
          <WebuiSegmentedControl
            options={linkOpenOptions}
            value={linkWeb}
            onChange={(value) => setLinkWeb(writeWebuiLinkOpenPreference("web", value, browserStorage))}
            ariaLabel="网页链接打开位置"
            mode="radio"
            testId="link-open-web"
            itemTestIdPrefix="link-open-web-option"
          />
        </SettingsRow>
        <SettingsRow
          title="本地链接打开位置"
          description="本地开发页面默认打开位置"
          testId="link-open-local-row"
        >
          <WebuiSegmentedControl
            options={linkOpenOptions}
            value={linkLocal}
            onChange={(value) => setLinkLocal(writeWebuiLinkOpenPreference("local", value, browserStorage))}
            ariaLabel="本地链接打开位置"
            mode="radio"
            testId="link-open-local"
            itemTestIdPrefix="link-open-local-option"
          />
        </SettingsRow>
      </SettingsSection>
      {confirmUninstall ? (
        <WebuiDialog
          id="browser-extension-uninstall-dialog"
          open
          title="确认卸载浏览器扩展？"
          description="将撤销本机保存的 Chrome 与 Edge 桥接配对凭证并关闭浏览器授权，正在连接的扩展会立即断开。浏览器里的扩展程序本身不会被删除，如需删除请前往 chrome://extensions。"
          onClose={() => {
            if (!uninstalling) setConfirmUninstall(false);
          }}
          portalTarget={dom.portalTarget()}
          width="compact"
          role="alertdialog"
          testId="browser-extension-uninstall-dialog"
          footer={<WebuiDialogActions>
            <WebuiButton
              variant="secondary"
              size="dialog"
              disabled={uninstalling}
              onClick={() => setConfirmUninstall(false)}
            >
              取消
            </WebuiButton>
            <WebuiButton
              variant="danger"
              size="dialog"
              data-testid="browser-extension-uninstall-confirm"
              disabled={uninstalling}
              onClick={() => {
                void uninstallExtension();
              }}
            >
              {uninstalling ? "卸载中…" : "卸载"}
            </WebuiButton>
          </WebuiDialogActions>}
        />
      ) : null}
    </SettingsPage>
  );
}

/**
 * The extension package, as the settings page offers it.
 *
 * The browser will not install an extension for the person: a store install
 * needs their own click, and an unpacked install needs developer mode and a
 * folder they pick. What the host can do is hand them the package this build
 * produces, so the extension they load is one this build can talk to — a
 * mismatch between the two reads like a network timeout and costs an
 * afternoon.
 *
 * The link opens in a new tab on purpose. A download that succeeds leaves the
 * page alone, and one that fails opens the host's own refusal beside it
 * rather than replacing the settings the person was reading.
 */
function BrowserExtensionPackage({
  packageUrl,
}: {
  readonly packageUrl?: string;
}): ReactElement {
  return (
    <SettingsSection
      title="浏览器扩展包"
      testId="browser-extension-package"
      hint="扩展由你手动加载，浏览器不会替人安装。"
    >
      <SettingsRow
        title="下载最新扩展包"
        description={
          packageUrl
            ? "下载这个构建对应的扩展包，解压后在浏览器的扩展管理页用「加载已解压的扩展程序」加载它。换个目录加载会改变扩展的身份，需要用新的安装密钥重新配对。"
            : "当前运行时没有随附浏览器扩展，没有可下载的扩展包。"
        }
        testId="browser-extension-package-row"
      >
        {packageUrl ? (
          <WebuiButtonLink
            href={packageUrl}
            download
            target="_blank"
            rel="noreferrer"
            variant="secondary"
            size="compact"
            data-testid="browser-extension-package-download"
          >
            下载最新扩展包
          </WebuiButtonLink>
        ) : (
          <span data-testid="browser-extension-package-unavailable">不可用</span>
        )}
      </SettingsRow>
    </SettingsSection>
  );
}
