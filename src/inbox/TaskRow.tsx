import { FormEvent, useState } from "react";
import type { Task } from "../domain/task";
import { CheckIcon, EditIcon, TodayIcon, TrashIcon } from "../shared/icons";

export function TaskRow({
  task,
  inToday,
  archived = false,
  onUpdate,
  onToggle,
  onAddToday,
  onDelete,
}: {
  task: Task;
  inToday: boolean;
  archived?: boolean;
  onUpdate(id: string, title: string): Promise<void>;
  onToggle(task: Task): Promise<void>;
  onAddToday(task: Task): Promise<void>;
  onDelete(task: Task): Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task.title);

  async function submit(event: FormEvent) {
    event.preventDefault();
    await onUpdate(task.id, draft);
    setEditing(false);
  }

  return (
    <article className={`task-row ${task.completedAt ? "is-completed" : ""}`}>
      <button
        className="task-check"
        aria-label={task.completedAt ? "恢复 Todo" : "完成 Todo"}
        onClick={() => void onToggle(task)}
      >
        {task.completedAt ? <CheckIcon /> : null}
      </button>
      <div className="task-row__content">
        {editing ? (
          <form className="capture-row__edit-form" onSubmit={submit}>
            <input
              autoFocus
              value={draft}
              maxLength={500}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setEditing(false);
              }}
            />
            <button type="submit">保存</button>
          </form>
        ) : (
          <p onDoubleClick={() => setEditing(true)}>{task.title}</p>
        )}
        <span className="capture-kind is-task">Todo</span>
      </div>
      <div className="capture-row__actions">
        {!archived ? (
          <button
            className="triage-button is-task"
            disabled={inToday}
            onClick={() => void onAddToday(task)}
          >
            <TodayIcon /> {inToday ? "已在今天" : "加入今天"}
          </button>
        ) : null}
        <button
          className="icon-button"
          title="编辑"
          aria-label="编辑"
          onClick={() => setEditing(true)}
        >
          <EditIcon />
        </button>
        <button
          className="icon-button icon-button--danger"
          title="删除"
          aria-label="删除"
          onClick={() => void onDelete(task)}
        >
          <TrashIcon />
        </button>
      </div>
    </article>
  );
}
