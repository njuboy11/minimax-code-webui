// The notification settings page.
//
// Three switches the official desktop settings page carries under 通知, kept as
// browser-local preferences: 桌面通知 (task completion, errors, permission
// requests, agent reminders), 子 Agent 和后台任务进度通知, and 浏览器通知 — the
// WebUI's channel, which needs the site-level Notification permission.
//
// When the browser has blocked notifications the page says so with the
// official copy and leaves the channel switch off until the site permission is
// restored; a test button proves the channel end to end.

import { useState, type ReactElement } from "react";

import { SettingsDivider, SettingsPage, SettingsRow, SettingsSection } from "../../../ui/settings-layout.js";
import { WebuiButton } from "../../../ui/button.js";
import { ToggleSwitch as Switch } from "../../../ui/ToggleSwitch.js";
import { useWebuiBrowserCapabilities } from "../../../bindings/browser-capabilities.js";
import {
  readWebuiNotificationPreferences,
  requestWebuiBrowserNotificationPermission,
  showWebuiBrowserNotification,
  webuiBrowserNotificationPermission,
  writeWebuiNotificationPreference,
  type WebuiBrowserNotificationPermission,
  type WebuiNotificationPreferenceKey,
} from "../../../platform/notification-preferences.js";

function permissionLabel(permission: WebuiBrowserNotificationPermission): string {
  switch (permission) {
    case "granted":
      return "已允许";
    case "denied":
      return "已阻止";
    case "unsupported":
      return "当前浏览器不支持通知";
    default:
      return "尚未授权";
  }
}

export function NotificationsSettings(): ReactElement {
  const { storage } = useWebuiBrowserCapabilities();
  const [preferences, setPreferences] = useState(() => readWebuiNotificationPreferences(storage));
  const [permission, setPermission] = useState<WebuiBrowserNotificationPermission>(() =>
    webuiBrowserNotificationPermission(),
  );
  const [blocked, setBlocked] = useState(() => webuiBrowserNotificationPermission() === "denied");
  const [message, setMessage] = useState("");

  const write = (key: WebuiNotificationPreferenceKey, value: boolean): void => {
    writeWebuiNotificationPreference(key, value, storage);
    setPreferences((current) => ({ ...current, [key]: value }));
  };

  const toggleDesktop = (next: boolean): void => {
    write("desktop", next);
    setMessage("");
  };

  const toggleBackgroundProgress = (next: boolean): void => {
    write("backgroundProgress", next);
    setMessage("");
  };

  const toggleBrowser = (next: boolean): void => {
    setMessage("");
    if (!next) {
      write("browser", false);
      setBlocked(false);
      return;
    }
    const current = webuiBrowserNotificationPermission();
    setPermission(current);
    if (current === "unsupported") {
      setBlocked(false);
      setMessage("当前浏览器不支持通知。");
      return;
    }
    if (current === "denied") {
      setBlocked(true);
      return;
    }
    if (current === "granted") {
      setBlocked(false);
      write("browser", true);
      return;
    }
    void requestWebuiBrowserNotificationPermission().then((result) => {
      setPermission(result);
      if (result === "granted") {
        setBlocked(false);
        write("browser", true);
      } else if (result === "denied") {
        setBlocked(true);
      } else {
        setMessage("尚未授予通知权限。");
      }
    });
  };

  const sendTest = (): void => {
    const current = webuiBrowserNotificationPermission();
    setPermission(current);
    if (!preferences.desktop || !preferences.browser) {
      setMessage("请先开启桌面通知和浏览器通知。");
      return;
    }
    if (current === "denied") {
      setBlocked(true);
      setMessage("");
      return;
    }
    if (current !== "granted") {
      setMessage("尚未授予通知权限。");
      return;
    }
    const shown = showWebuiBrowserNotification(
      { title: "测试通知", body: "任务有新进展，点击查看", tag: "webui-notification-test" },
      { ignorePreferences: true, storage },
    );
    setMessage(shown ? "已发送测试通知。" : "发送测试通知失败，请检查浏览器通知权限。");
  };

  return (
    <SettingsPage testId="notification-settings">
      <SettingsSection title="通知" testId="notification-section">
        <SettingsRow
          title="桌面通知"
          description="任务完成、出错、需要权限审批，或 Agent 主动提醒时，发送系统通知"
          testId="notification-desktop-row"
        >
          <Switch
            checked={preferences.desktop}
            onChange={toggleDesktop}
            label="桌面通知"
            testId="notification-desktop-switch"
          />
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow
          title="子 Agent 和后台任务进度通知"
          description="还有子 Agent 或后台任务在运行时，它们每次回报后主对话回复完也发送通知。关闭后，中间进度不通知，全部完成后通知一次。你自己发的消息，回复完照常通知。"
          testId="notification-background-progress-row"
        >
          <Switch
            checked={preferences.backgroundProgress}
            onChange={toggleBackgroundProgress}
            label="子 Agent 和后台任务进度通知"
            testId="notification-background-progress-switch"
          />
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow
          title="浏览器通知"
          description={`当前权限：${permissionLabel(permission)}`}
          testId="notification-browser-row"
          body={
            blocked ? (
              <p className="webui-notification-blocked" data-testid="notification-browser-blocked">
                浏览器已阻止本站的通知。请在浏览器的网站设置里允许通知，再回来开启。
              </p>
            ) : null
          }
        >
          <div className="webui-notification-control" data-webui-notification-permission={permission}>
            <Switch
              checked={preferences.browser}
              onChange={toggleBrowser}
              label="浏览器通知"
              testId="notification-browser-switch"
            />
          </div>
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow
          title="测试通知"
          description="发送一条测试通知，确认当前浏览器能收到通知"
          testId="notification-test-row"
          body={
            message ? (
              <p className="webui-notification-status" data-testid="notification-test-status" role="status">
                {message}
              </p>
            ) : null
          }
        >
          <WebuiButton
            variant="secondary"
            size="compact"
            type="button"
            data-testid="notification-test-button"
            onClick={sendTest}
          >
            发送测试通知
          </WebuiButton>
        </SettingsRow>
      </SettingsSection>
      <p className="webui-notification-hint" data-testid="notification-settings-hint">
        收不到通知？请检查系统通知权限及勿扰设置。
      </p>
    </SettingsPage>
  );
}
