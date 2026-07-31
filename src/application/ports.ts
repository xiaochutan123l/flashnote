import type {
  Capture,
  CaptureCategory,
  CaptureFilter,
  CaptureStatus,
} from "../domain/capture";
import type { Task, TaskFilter } from "../domain/task";
import type {
  DailyNote,
  DailyRecord,
  FocusItem,
  PlanItem,
} from "../domain/planning";

/**
 * Port implemented by the Tauri adapter in production and an in-browser adapter
 * during UI development. UI modules never depend on SQLite or Tauri directly.
 */
export interface CaptureGateway {
  create(content: string): Promise<Capture>;
  list(filter: CaptureFilter): Promise<Capture[]>;
  update(id: string, content: string): Promise<Capture>;
  classify(id: string, category: CaptureCategory): Promise<Capture>;
  setStatus(id: string, status: CaptureStatus): Promise<Capture>;
  delete(id: string): Promise<void>;
  restore(id: string): Promise<Capture>;
  subscribe(listener: () => void): Promise<() => void>;
}

export interface TaskGateway {
  create(title: string): Promise<Task>;
  createFromCapture(captureId: string): Promise<Task>;
  list(filter: TaskFilter): Promise<Task[]>;
  update(id: string, title: string): Promise<Task>;
  setCompleted(id: string, completed: boolean): Promise<Task>;
  delete(id: string): Promise<void>;
  restore(id: string): Promise<Task>;
  undoConversion(id: string): Promise<void>;
  subscribe(listener: () => void): Promise<() => void>;
}

export interface PlanningGateway {
  createPlanItem(title: string, parentId: string | null): Promise<PlanItem>;
  listPlanItems(): Promise<PlanItem[]>;
  updatePlanItem(id: string, title: string): Promise<PlanItem>;
  updatePlanDescription(id: string, description: string): Promise<PlanItem>;
  setPlanItemCompleted(id: string, completed: boolean): Promise<PlanItem>;
  deletePlanItem(id: string): Promise<void>;
  movePlanItem(
    id: string,
    parentId: string | null,
    position: number,
  ): Promise<PlanItem>;
  addPlanItemToDay(planItemId: string, day: string): Promise<FocusItem>;
  addTaskToDay(taskId: string, day: string): Promise<FocusItem>;
  listFocusItems(day: string): Promise<FocusItem[]>;
  setCurrentFocusItem(id: string): Promise<FocusItem>;
  setFocusItemCompleted(id: string, completed: boolean): Promise<FocusItem>;
  removeFocusItem(id: string): Promise<void>;
  getDailyNote(day: string): Promise<DailyNote | null>;
  saveDailyNote(day: string, content: string): Promise<DailyNote | null>;
  listDailyRecords(): Promise<DailyRecord[]>;
  subscribe(listener: () => void): Promise<() => void>;
}

export interface AppSettings {
  launchAtLogin: boolean;
  shortcut: string;
  keepCaptureBarVisible: boolean;
  autoCollapseCaptureBar: boolean;
  captureBarCollapseDelayMs: number;
  captureBarAlwaysOnTop: boolean;
  rememberCaptureBarPosition: boolean;
  keepFocusWindowVisible: boolean;
  autoCollapseFocusWindow: boolean;
  captureEntryMode: CaptureEntryMode;
  focusWindowSize: FocusWindowSize;
  showPlanDragHandles: boolean;
}

export type CaptureBarMode = "expanded" | "collapsed";
export type FocusWindowMode = "expanded" | "collapsed";
export type MainView = "inbox" | "today" | "plans" | "history";
export type CaptureEntryMode = "attached" | "standalone";
export type FocusWindowSize = "compact" | "standard";

/** OS/window operations are isolated so presentation code remains testable. */
export interface DesktopGateway {
  hideCaptureBar(): Promise<void>;
  showCaptureBar(): Promise<void>;
  openInbox(): Promise<void>;
  getSettings(): Promise<AppSettings>;
  setLaunchAtLogin(enabled: boolean): Promise<AppSettings>;
  setKeepCaptureBarVisible(enabled: boolean): Promise<AppSettings>;
  setAutoCollapseCaptureBar(enabled: boolean): Promise<AppSettings>;
  setCaptureBarCollapseDelay(delayMs: number): Promise<AppSettings>;
  setCaptureBarAlwaysOnTop(enabled: boolean): Promise<AppSettings>;
  setRememberCaptureBarPosition(enabled: boolean): Promise<AppSettings>;
  setCaptureBarMode(mode: CaptureBarMode): Promise<void>;
  startCaptureBarDrag(): Promise<void>;
  showFocusWindow(): Promise<void>;
  hideFocusWindow(): Promise<void>;
  setFocusWindowMode(mode: FocusWindowMode): Promise<void>;
  startFocusWindowDrag(): Promise<void>;
  openMainView(view: MainView): Promise<void>;
  setKeepFocusWindowVisible(enabled: boolean): Promise<AppSettings>;
  setAutoCollapseFocusWindow(enabled: boolean): Promise<AppSettings>;
  setCaptureEntryMode(mode: CaptureEntryMode): Promise<AppSettings>;
  setFocusWindowSize(size: FocusWindowSize): Promise<AppSettings>;
  setShowPlanDragHandles(enabled: boolean): Promise<AppSettings>;
  subscribeCaptureBarActivation(listener: () => void): Promise<() => void>;
  subscribeFocusWindowActivation(listener: () => void): Promise<() => void>;
  subscribeMainNavigation(listener: (view: MainView) => void): Promise<() => void>;
  subscribeSettingsChange(listener: () => void): Promise<() => void>;
}
