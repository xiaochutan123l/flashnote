import { FormEvent, useState } from "react";
import type { Capture } from "../domain/capture";
import {
  CheckIcon,
  EditIcon,
  SparkIcon,
  TodayIcon,
  TrashIcon,
} from "../shared/icons";

interface CaptureRowProps {
  capture: Capture;
  mode: "unclassified" | "idea" | "archive";
  onUpdate(id: string, content: string): Promise<void>;
  onConvertToTask?(capture: Capture): Promise<void>;
  onSaveAsIdea?(capture: Capture): Promise<void>;
  onArchive?(capture: Capture): Promise<void>;
  onRestore?(capture: Capture): Promise<void>;
  onDelete(capture: Capture): Promise<void>;
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const today = new Date();
  return new Intl.DateTimeFormat("zh-CN", {
    ...(date.toDateString() === today.toDateString()
      ? {}
      : { month: "numeric", day: "numeric" }),
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function CaptureRow({
  capture,
  mode,
  onUpdate,
  onConvertToTask,
  onSaveAsIdea,
  onArchive,
  onRestore,
  onDelete,
}: CaptureRowProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(capture.content);

  async function submit(event: FormEvent) {
    event.preventDefault();
    await onUpdate(capture.id, draft);
    setEditing(false);
  }

  return (
    <article className={`capture-row capture-row--${mode}`}>
      <span className="capture-row__icon" aria-hidden="true">
        <SparkIcon />
      </span>
      <div className="capture-row__content">
        {editing ? (
          <form onSubmit={submit} className="capture-row__edit-form">
            <input
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setDraft(capture.content);
                  setEditing(false);
                }
              }}
              maxLength={500}
              aria-label="编辑记录"
            />
            <button type="submit">保存</button>
          </form>
        ) : (
          <p onDoubleClick={() => setEditing(true)}>{capture.content}</p>
        )}
        <div className="capture-row__meta">
          <time dateTime={new Date(capture.createdAt).toISOString()}>
            {formatTime(capture.createdAt)}
          </time>
          {mode === "idea" ? <span className="capture-kind is-idea">灵感</span> : null}
        </div>
      </div>
      <div className="capture-row__actions">
        {mode === "unclassified" ? (
          <>
            <button
              className="triage-button is-task"
              onClick={() => void onConvertToTask?.(capture)}
            >
              <TodayIcon /> 转为 Todo
            </button>
            <button
              className="triage-button"
              onClick={() => void onSaveAsIdea?.(capture)}
            >
              <SparkIcon /> 存为灵感
            </button>
          </>
        ) : null}
        {mode === "idea" ? (
          <button className="text-button" onClick={() => void onArchive?.(capture)}>
            <CheckIcon /> 归档
          </button>
        ) : null}
        {mode === "archive" ? (
          <button className="text-button" onClick={() => void onRestore?.(capture)}>
            恢复
          </button>
        ) : null}
        <button
          className="icon-button"
          onClick={() => setEditing(true)}
          aria-label="编辑"
          title="编辑"
        >
          <EditIcon />
        </button>
        <button
          className="icon-button icon-button--danger"
          onClick={() => void onDelete(capture)}
          aria-label="删除"
          title="删除"
        >
          <TrashIcon />
        </button>
      </div>
    </article>
  );
}
