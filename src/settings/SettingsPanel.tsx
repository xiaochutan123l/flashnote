import { useEffect, useState } from "react";
import type { AppSettings } from "../application/ports";
import { useServices } from "../application/services-context";

const collapseDelays = [
  { value: 1_000, label: "1 秒" },
  { value: 3_000, label: "3 秒" },
  { value: 5_000, label: "5 秒" },
  { value: 10_000, label: "10 秒" },
];

export function SettingsPanel({ onClose }: { onClose(): void }) {
  const { desktop } = useServices();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void desktop.getSettings().then(setSettings).catch((cause) => {
      setError(cause instanceof Error ? cause.message : String(cause));
    });
  }, [desktop]);

  async function updateSettings(action: () => Promise<AppSettings>) {
    if (!settings) return;
    try {
      setSettings(await action());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="settings-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <p className="eyebrow">偏好设置</p>
            <h2 id="settings-title">保持简单，也保持顺手</h2>
          </div>
          <button className="icon-button close-button" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </header>
        <div className="settings-row settings-row--stacked">
          <div>
            <strong>灵感入口</strong>
            <p>收纳模式不会在启动时额外弹出灵感条；独立模式保留 1.0 的使用方式。</p>
          </div>
          <div className="entry-mode-options" aria-label="灵感入口方式">
            <button
              className={settings?.captureEntryMode === "attached" ? "is-active" : ""}
              disabled={!settings}
              onClick={() =>
                void updateSettings(() => desktop.setCaptureEntryMode("attached"))
              }
            >
              收纳到今日专注
            </button>
            <button
              className={settings?.captureEntryMode === "standalone" ? "is-active" : ""}
              disabled={!settings}
              onClick={() =>
                void updateSettings(() => desktop.setCaptureEntryMode("standalone"))
              }
            >
              独立悬浮条
            </button>
          </div>
        </div>
        {settings?.captureEntryMode === "standalone" ? (
          <div className="settings-row">
            <div>
              <strong>独立灵感条始终显示</strong>
              <p>常驻桌面；是否折叠以及等待多久由下方设置决定。</p>
            </div>
            <button
              className={`switch ${settings.keepCaptureBarVisible ? "is-on" : ""}`}
              role="switch"
              aria-checked={settings.keepCaptureBarVisible}
              onClick={() =>
                void updateSettings(() =>
                  desktop.setKeepCaptureBarVisible(
                    !settings.keepCaptureBarVisible,
                  ),
                )
              }
            >
              <span />
            </button>
          </div>
        ) : null}
        <div className="settings-row">
          <div>
            <strong>灵感输入离开后收起</strong>
            <p>
              {settings?.captureEntryMode === "attached"
                ? "鼠标和焦点离开后收回今日专注；保存后也会自动隐藏。"
                : "鼠标离开且输入框失焦后开始倒计时，与保存动作无关。"}
            </p>
          </div>
          <button
            className={`switch ${settings?.autoCollapseCaptureBar ? "is-on" : ""}`}
            role="switch"
            aria-checked={settings?.autoCollapseCaptureBar ?? false}
            disabled={!settings}
            onClick={() =>
              void updateSettings(() =>
                desktop.setAutoCollapseCaptureBar(
                  !settings!.autoCollapseCaptureBar,
                ),
              )
            }
          >
            <span />
          </button>
        </div>
        <div className="settings-row settings-row--stacked">
          <div>
            <strong>浮窗折叠等待时间</strong>
            <p>同时用于灵感悬浮条和今日专注浮窗；重新移入会取消倒计时。</p>
          </div>
          <div className="delay-options" aria-label="折叠等待时间">
            {collapseDelays.map((delay) => (
              <button
                key={delay.value}
                className={
                  settings?.captureBarCollapseDelayMs === delay.value
                    ? "is-active"
                    : ""
                }
                disabled={
                  !settings ||
                  (!settings.autoCollapseCaptureBar &&
                    !settings.autoCollapseFocusWindow)
                }
                onClick={() =>
                  void updateSettings(() =>
                    desktop.setCaptureBarCollapseDelay(delay.value),
                  )
                }
              >
                {delay.label}
              </button>
            ))}
          </div>
        </div>
        <div className="settings-row settings-row--stacked">
          <div>
            <strong>今日专注浮窗大小</strong>
            <p>紧凑模式减少占用；标准模式适合当天事项较多的情况。</p>
          </div>
          <div className="entry-mode-options" aria-label="今日专注浮窗大小">
            <button
              className={settings?.focusWindowSize === "compact" ? "is-active" : ""}
              disabled={!settings}
              onClick={() =>
                void updateSettings(() => desktop.setFocusWindowSize("compact"))
              }
            >
              紧凑
            </button>
            <button
              className={settings?.focusWindowSize === "standard" ? "is-active" : ""}
              disabled={!settings}
              onClick={() =>
                void updateSettings(() => desktop.setFocusWindowSize("standard"))
              }
            >
              标准
            </button>
          </div>
        </div>
        <div className="settings-row">
          <div>
            <strong>显示计划拖动柄</strong>
            <p>开启后显示六点手柄，可拖动调整同级计划顺序；默认关闭以避免误操作。</p>
          </div>
          <button
            className={`switch ${settings?.showPlanDragHandles ? "is-on" : ""}`}
            role="switch"
            aria-checked={settings?.showPlanDragHandles ?? false}
            disabled={!settings}
            onClick={() =>
              void updateSettings(() =>
                desktop.setShowPlanDragHandles(!settings!.showPlanDragHandles),
              )
            }
          >
            <span />
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>灵感输入条始终置顶</strong>
            <p>无论采用哪种入口，都保持在其他窗口上方。</p>
          </div>
          <button
            className={`switch ${settings?.captureBarAlwaysOnTop ? "is-on" : ""}`}
            role="switch"
            aria-checked={settings?.captureBarAlwaysOnTop ?? false}
            disabled={!settings}
            onClick={() =>
              void updateSettings(() =>
                desktop.setCaptureBarAlwaysOnTop(
                  !settings!.captureBarAlwaysOnTop,
                ),
              )
            }
          >
            <span />
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>今日专注浮窗始终显示</strong>
            <p>启动后恢复今日专注浮窗，随时看见当前要回到的事情。</p>
          </div>
          <button
            className={`switch ${settings?.keepFocusWindowVisible ? "is-on" : ""}`}
            role="switch"
            aria-checked={settings?.keepFocusWindowVisible ?? false}
            disabled={!settings}
            onClick={() =>
              void updateSettings(() =>
                desktop.setKeepFocusWindowVisible(
                  !settings!.keepFocusWindowVisible,
                ),
              )
            }
          >
            <span />
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>今日专注离开后折叠</strong>
            <p>鼠标和键盘焦点离开后，只显示当前专注条目。</p>
          </div>
          <button
            className={`switch ${settings?.autoCollapseFocusWindow ? "is-on" : ""}`}
            role="switch"
            aria-checked={settings?.autoCollapseFocusWindow ?? false}
            disabled={!settings}
            onClick={() =>
              void updateSettings(() =>
                desktop.setAutoCollapseFocusWindow(
                  !settings!.autoCollapseFocusWindow,
                ),
              )
            }
          >
            <span />
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>记住浮窗位置</strong>
            <p>恢复今日专注和独立灵感条的位置；收纳模式会自动贴近今日专注。</p>
          </div>
          <button
            className={`switch ${settings?.rememberCaptureBarPosition ? "is-on" : ""}`}
            role="switch"
            aria-checked={settings?.rememberCaptureBarPosition ?? false}
            disabled={!settings}
            onClick={() =>
              void updateSettings(() =>
                desktop.setRememberCaptureBarPosition(
                  !settings!.rememberCaptureBarPosition,
                ),
              )
            }
          >
            <span />
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>登录时启动</strong>
            <p>启动后台服务，并按上面的入口方式恢复需要常驻的浮窗。</p>
          </div>
          <button
            className={`switch ${settings?.launchAtLogin ? "is-on" : ""}`}
            role="switch"
            aria-checked={settings?.launchAtLogin ?? false}
            disabled={!settings}
            onClick={() =>
              void updateSettings(() =>
                desktop.setLaunchAtLogin(!settings!.launchAtLogin),
              )
            }
          >
            <span />
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>呼出悬浮条</strong>
            <p>第一版使用固定快捷键，后续可在此自定义。</p>
          </div>
          <kbd>⌘ / Ctrl · ⇧ · Space</kbd>
        </div>
        {error ? <p className="inline-error">{error}</p> : null}
      </section>
    </div>
  );
}
