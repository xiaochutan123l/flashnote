import { describe, expect, it } from "vitest";
import tauriConfig from "../src-tauri/tauri.conf.json";

describe("desktop window configuration", () => {
  it("keeps floating windows transparent on macOS and Windows", () => {
    const captureWindow = tauriConfig.app.windows.find(
      (window) => window.label === "capture",
    );

    expect(tauriConfig.app.macOSPrivateApi).toBe(true);
    expect(captureWindow).toMatchObject({
      transparent: true,
      backgroundColor: "#00000000",
      decorations: false,
      shadow: false,
    });

    const focusWindow = tauriConfig.app.windows.find(
      (window) => window.label === "focus",
    );
    expect(focusWindow).toMatchObject({
      width: 320,
      height: 280,
      minWidth: 320,
      maxWidth: 360,
      minHeight: 60,
      maxHeight: 340,
      transparent: true,
      backgroundColor: "#00000000",
      decorations: false,
      shadow: false,
    });
  });
});
