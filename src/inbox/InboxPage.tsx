import { FormEvent, useEffect, useState } from "react";
import { useServices } from "../application/services-context";
import type { Capture } from "../domain/capture";
import { localDayKey } from "../domain/planning";
import type { Task } from "../domain/task";
import { PlusIcon, SparkIcon } from "../shared/icons";
import { CaptureRow } from "./CaptureRow";
import { TaskRow } from "./TaskRow";
import { useCaptures } from "./use-captures";
import { useTasks } from "./use-tasks";

type InboxSection = "unclassified" | "todo" | "idea" | "archive";

export function InboxPage() {
  const { captures: captureService, tasks: taskService, planning, desktop } =
    useServices();
  const [section, setSection] = useState<InboxSection>("unclassified");
  const [taskTitle, setTaskTitle] = useState("");
  const [toast, setToast] = useState<{
    message: string;
    undo?: () => void;
  } | null>(null);
  const captureState = useCaptures("all");
  const taskState = useTasks("all");
  const [todayTaskIds, setTodayTaskIds] = useState<Set<string>>(() => new Set());
  const day = localDayKey();

  const captures = captureState.captures;
  const tasks = taskState.tasks;
  const unclassified = captures.filter(
    (capture) => capture.status === "inbox" && capture.category === "unclassified",
  );
  const ideas = captures.filter(
    (capture) => capture.status === "inbox" && capture.category === "idea",
  );
  const archivedCaptures = captures.filter(
    (capture) => capture.status === "processed" && capture.category !== "task",
  );
  const activeTasks = tasks.filter((task) => !task.completedAt);
  const completedTasks = tasks.filter((task) => task.completedAt);

  useEffect(() => {
    void planning.listFocusItems(day).then((items) => {
      setTodayTaskIds(
        new Set(items.flatMap((item) => (item.taskId ? [item.taskId] : []))),
      );
    });
  }, [day, planning, taskState.tasks]);

  function showToast(message: string, undo?: () => void) {
    setToast({ message, undo });
    window.setTimeout(() => setToast(null), 4_200);
  }

  async function refresh() {
    await Promise.all([captureState.refresh(), taskState.refresh()]);
  }

  async function createTask(event: FormEvent) {
    event.preventDefault();
    if (!taskTitle.trim()) return;
    await taskService.create(taskTitle);
    setTaskTitle("");
    await taskState.refresh();
  }

  async function convertToTask(capture: Capture) {
    const task = await taskService.createFromCapture(capture.id);
    await refresh();
    showToast("已转为 Todo", () => {
      void taskService.undoConversion(task.id).then(refresh);
      setToast(null);
    });
  }

  async function saveAsIdea(capture: Capture) {
    await captureService.classify(capture.id, "idea");
    await captureState.refresh();
    showToast("已存为灵感", () => {
      void captureService
        .classify(capture.id, "unclassified")
        .then(captureState.refresh);
      setToast(null);
    });
  }

  async function updateCapture(id: string, content: string) {
    await captureService.update(id, content);
    await captureState.refresh();
  }

  async function deleteCapture(capture: Capture) {
    await captureService.delete(capture.id);
    await captureState.refresh();
    showToast("记录已删除", () => {
      void captureService.restore(capture.id).then(captureState.refresh);
      setToast(null);
    });
  }

  async function deleteTask(task: Task) {
    await taskService.delete(task.id);
    await taskState.refresh();
    showToast("Todo 已删除", () => {
      void taskService.restore(task.id).then(taskState.refresh);
      setToast(null);
    });
  }

  async function addTaskToday(task: Task) {
    await planning.addTaskToDay(task.id, day);
    setTodayTaskIds((current) => new Set(current).add(task.id));
    showToast("已加入今日专注");
  }

  const tabs: Array<{ value: InboxSection; label: string; count?: number }> = [
    { value: "unclassified", label: "待整理", count: unclassified.length },
    { value: "todo", label: "Todo", count: activeTasks.length },
    { value: "idea", label: "灵感", count: ideas.length },
    {
      value: "archive",
      label: "归档",
      count: archivedCaptures.length + completedTasks.length,
    },
  ];
  const loading = captureState.loading || taskState.loading;
  const error = captureState.error ?? taskState.error;
  const visibleCount =
    section === "unclassified"
      ? unclassified.length
      : section === "todo"
        ? activeTasks.length
        : section === "idea"
          ? ideas.length
          : archivedCaptures.length + completedTasks.length;

  return (
    <>
      <section className="main-content">
        <header className="inbox-header">
          <div>
            <p className="eyebrow">念头整理</p>
            <h1>先记下来，再决定放哪里</h1>
            <p>记录时不分类，集中整理时再决定行动或保留。</p>
          </div>
          <button className="primary-button" onClick={() => void desktop.showCaptureBar()}>
            <SparkIcon /> 快速记录 <kbd>⌘⇧Space</kbd>
          </button>
        </header>

        <div className="inbox-toolbar">
          <div className="segmented-control triage-tabs" aria-label="整理分类">
            {tabs.map((tab) => (
              <button
                key={tab.value}
                className={section === tab.value ? "is-active" : ""}
                onClick={() => setSection(tab.value)}
              >
                {tab.label}
                {tab.count ? <b>{tab.count}</b> : null}
              </button>
            ))}
          </div>
          <span>共 <strong>{visibleCount}</strong> 条</span>
        </div>

        {section === "todo" ? (
          <form className="todo-create-form" onSubmit={createTask}>
            <PlusIcon />
            <input
              value={taskTitle}
              maxLength={500}
              placeholder="直接添加一个 Todo…"
              onChange={(event) => setTaskTitle(event.target.value)}
            />
            <button disabled={!taskTitle.trim()}>添加</button>
          </form>
        ) : null}

        <div className="capture-list" aria-live="polite">
          {loading ? <p className="state-message">正在读取记录…</p> : null}
          {error ? <p className="state-message state-message--error">{error}</p> : null}
          {!loading && !error && visibleCount === 0 ? (
            <div className="empty-state">
              <span><SparkIcon /></span>
              <h2>{emptyTitle(section)}</h2>
              <p>{emptyDescription(section)}</p>
            </div>
          ) : null}

          {section === "unclassified"
            ? unclassified.map((capture) => (
                <CaptureRow
                  key={capture.id}
                  capture={capture}
                  mode="unclassified"
                  onUpdate={updateCapture}
                  onConvertToTask={convertToTask}
                  onSaveAsIdea={saveAsIdea}
                  onArchive={async (item) => {
                    await captureService.markProcessed(item.id);
                    await captureState.refresh();
                  }}
                  onDelete={deleteCapture}
                />
              ))
            : null}
          {section === "idea"
            ? ideas.map((capture) => (
                <CaptureRow
                  key={capture.id}
                  capture={capture}
                  mode="idea"
                  onUpdate={updateCapture}
                  onArchive={async (item) => {
                    await captureService.markProcessed(item.id);
                    await captureState.refresh();
                  }}
                  onDelete={deleteCapture}
                />
              ))
            : null}
          {section === "todo"
            ? activeTasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  inToday={todayTaskIds.has(task.id)}
                  onUpdate={async (id, title) => {
                    await taskService.update(id, title);
                    await taskState.refresh();
                  }}
                  onToggle={async (item) => {
                    await taskService.setCompleted(item.id, !item.completedAt);
                    await taskState.refresh();
                  }}
                  onAddToday={addTaskToday}
                  onDelete={deleteTask}
                />
              ))
            : null}
          {section === "archive" ? (
            <>
              {completedTasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  archived
                  inToday={todayTaskIds.has(task.id)}
                  onUpdate={async (id, title) => {
                    await taskService.update(id, title);
                    await taskState.refresh();
                  }}
                  onToggle={async (item) => {
                    await taskService.setCompleted(item.id, false);
                    await taskState.refresh();
                  }}
                  onAddToday={addTaskToday}
                  onDelete={deleteTask}
                />
              ))}
              {archivedCaptures.map((capture) => (
                <CaptureRow
                  key={capture.id}
                  capture={capture}
                  mode="archive"
                  onUpdate={updateCapture}
                  onRestore={async (item) => {
                    await captureService.moveToInbox(item.id);
                    await captureState.refresh();
                  }}
                  onDelete={deleteCapture}
                />
              ))}
            </>
          ) : null}
        </div>
      </section>

      {toast ? (
        <div className="toast" role="status">
          {toast.message}
          {toast.undo ? <button onClick={toast.undo}>撤销</button> : null}
        </div>
      ) : null}
    </>
  );
}

function emptyTitle(section: InboxSection): string {
  if (section === "todo") return "没有待完成的 Todo";
  if (section === "idea") return "还没有整理出的灵感";
  if (section === "archive") return "归档还是空的";
  return "没有需要整理的新念头";
}

function emptyDescription(section: InboxSection): string {
  if (section === "todo") return "可以直接添加，或把待整理内容转成 Todo。";
  if (section === "idea") return "把值得保留、但不要求行动的内容放在这里。";
  if (section === "archive") return "完成的 Todo 和已处理记录会保留在这里。";
  return "按下快捷键记下一句话，然后继续当前工作。";
}
