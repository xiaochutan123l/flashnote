import { useCallback, useEffect, useState } from "react";
import { useServices } from "../application/services-context";
import type { Task, TaskFilter } from "../domain/task";

export function useTasks(filter: TaskFilter = "all") {
  const { tasks: taskService } = useServices();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setTasks(await taskService.list(filter));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, [filter, taskService]);

  useEffect(() => {
    void refresh();
    let dispose: (() => void) | undefined;
    void taskService.subscribe(() => void refresh()).then((unsubscribe) => {
      dispose = unsubscribe;
    });
    return () => dispose?.();
  }, [refresh, taskService]);

  return { tasks, loading, error, refresh };
}
