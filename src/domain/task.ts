export type TaskFilter = "all" | "active" | "completed";

export interface Task {
  id: string;
  title: string;
  sourceCaptureId: string | null;
  position: number;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export const TASK_TITLE_LIMIT = 500;

export function validateTaskTitle(title: string): string {
  const normalized = title.trim().replace(/\s+/g, " ");
  if (!normalized) throw new Error("请输入 Todo 内容");
  if ([...normalized].length > TASK_TITLE_LIMIT) {
    throw new Error(`Todo 不能超过 ${TASK_TITLE_LIMIT} 个字符`);
  }
  return normalized;
}
