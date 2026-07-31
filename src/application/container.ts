import { CaptureService } from "./capture-service";
import { PlanningService } from "./planning-service";
import { TaskService } from "./task-service";
import type { DesktopGateway } from "./ports";
import {
  BrowserCaptureGateway,
  BrowserDesktopGateway,
  BrowserPlanningGateway,
  BrowserTaskGateway,
} from "../infrastructure/browser-adapters";
import {
  TauriCaptureGateway,
  TauriDesktopGateway,
  TauriPlanningGateway,
  TauriTaskGateway,
} from "../infrastructure/tauri-adapters";

export interface AppServices {
  captures: CaptureService;
  planning: PlanningService;
  tasks: TaskService;
  desktop: DesktopGateway;
}

function isTauriRuntime(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

/** Composition root: the only place that chooses concrete infrastructure. */
export function createAppServices(): AppServices {
  const tauri = isTauriRuntime();
  const captureGateway = tauri
    ? new TauriCaptureGateway()
    : new BrowserCaptureGateway();
  const desktopGateway = tauri
    ? new TauriDesktopGateway()
    : new BrowserDesktopGateway();
  const planningGateway = tauri
    ? new TauriPlanningGateway()
    : new BrowserPlanningGateway();
  const taskGateway = tauri ? new TauriTaskGateway() : new BrowserTaskGateway();

  return {
    captures: new CaptureService(captureGateway),
    planning: new PlanningService(planningGateway),
    tasks: new TaskService(taskGateway),
    desktop: desktopGateway,
  };
}
