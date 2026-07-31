import type { TaskGateway } from "./ports";
import type { TaskFilter } from "../domain/task";
import { validateTaskTitle } from "../domain/task";

/** Keeps Todo workflows independent from raw captures and long-term plans. */
export class TaskService {
  constructor(private readonly gateway: TaskGateway) {}

  create(title: string) {
    return this.gateway.create(validateTaskTitle(title));
  }

  createFromCapture(captureId: string) {
    return this.gateway.createFromCapture(captureId);
  }

  list(filter: TaskFilter = "all") {
    return this.gateway.list(filter);
  }

  update(id: string, title: string) {
    return this.gateway.update(id, validateTaskTitle(title));
  }

  setCompleted(id: string, completed: boolean) {
    return this.gateway.setCompleted(id, completed);
  }

  delete(id: string) {
    return this.gateway.delete(id);
  }

  restore(id: string) {
    return this.gateway.restore(id);
  }

  undoConversion(id: string) {
    return this.gateway.undoConversion(id);
  }

  subscribe(listener: () => void) {
    return this.gateway.subscribe(listener);
  }
}
