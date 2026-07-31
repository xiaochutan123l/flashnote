import {
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { PlanningService } from "../application/planning-service";
import { useServices } from "../application/services-context";
import type { PlanItem } from "../domain/planning";
import {
  PLAN_DESCRIPTION_LIMIT,
  localDayKey,
} from "../domain/planning";
import {
  CheckIcon,
  ChevronIcon,
  CollapseAllIcon,
  DetailsIcon,
  EditIcon,
  MoveIcon,
  PlanIcon,
  PlusIcon,
  TrashIcon,
} from "../shared/icons";
import { useTodayPlanning } from "./use-planning";

const EXPANDED_PLANS_KEY = "flashnote.plan.expanded";

interface TreeRow {
  item: PlanItem;
  depth: number;
  hasChildren: boolean;
  visible: boolean;
}

export function PlansPage() {
  const { planning, desktop } = useServices();
  const day = localDayKey();
  const { plans, focusItems, loading, error } = useTodayPlanning(day);
  const [title, setTitle] = useState("");
  const [childParentId, setChildParentId] = useState<string | null>(null);
  const [childTitle, setChildTitle] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [expandedIds, setExpandedIds] = useState(loadExpandedPlans);
  const [detailIds, setDetailIds] = useState<Set<string>>(() => new Set());
  const [showDragHandles, setShowDragHandles] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [dropAfter, setDropAfter] = useState(false);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [moveParentId, setMoveParentId] = useState("");
  const [toast, setToast] = useState<{
    message: string;
    undo?: () => void;
  } | null>(null);

  const rows = useMemo(
    () => flattenPlanTree(plans, expandedIds),
    [expandedIds, plans],
  );
  const branchIds = useMemo(
    () => rows.filter((row) => row.hasChildren).map((row) => row.item.id),
    [rows],
  );
  const selectedIds = useMemo(
    () =>
      new Set(
        focusItems.flatMap((item) => (item.planItemId ? [item.planItemId] : [])),
      ),
    [focusItems],
  );
  const allClosed =
    branchIds.every((id) => !expandedIds.has(id)) && detailIds.size === 0;

  useEffect(() => {
    localStorage.setItem(EXPANDED_PLANS_KEY, JSON.stringify([...expandedIds]));
  }, [expandedIds]);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    const refresh = () =>
      desktop.getSettings().then((settings) => {
        setShowDragHandles(settings.showPlanDragHandles);
      });
    void refresh();
    void desktop.subscribeSettingsChange(refresh).then((unsubscribe) => {
      dispose = unsubscribe;
    });
    return () => dispose?.();
  }, [desktop]);

  async function createRoot(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    await planning.createPlanItem(title);
    setTitle("");
  }

  async function createChild(event: FormEvent) {
    event.preventDefault();
    if (!childParentId || !childTitle.trim()) return;
    await planning.createPlanItem(childTitle, childParentId);
    setExpandedIds((current) => new Set(current).add(childParentId));
    setChildParentId(null);
    setChildTitle("");
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editingId || !editingTitle.trim()) return;
    await planning.updatePlanItem(editingId, editingTitle);
    setEditingId(null);
    setEditingTitle("");
  }

  function toggleBranch(id: string) {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleDetails(id: string) {
    setDetailIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (allClosed && branchIds.length) {
      setExpandedIds(new Set(branchIds));
      return;
    }
    setExpandedIds(new Set());
    setDetailIds(new Set());
    setChildParentId(null);
    setEditingId(null);
  }

  function openMoveDialog(item: PlanItem) {
    setMovingId(item.id);
    setMoveParentId(item.parentId ?? "");
  }

  async function moveWithUndo(
    item: PlanItem,
    parentId: string | null,
    position: number,
  ) {
    const oldSiblings = plans
      .filter((candidate) => candidate.parentId === item.parentId)
      .sort((left, right) => left.position - right.position);
    const oldPosition = oldSiblings.findIndex((candidate) => candidate.id === item.id);
    await planning.movePlanItem(item.id, parentId, position);
    setToast({
      message: "计划已移动",
      undo: () => {
        void planning.movePlanItem(
          item.id,
          item.parentId,
          Math.max(oldPosition, 0),
        );
        setToast(null);
      },
    });
    window.setTimeout(() => setToast(null), 4_200);
  }

  async function dropAt(target: PlanItem) {
    if (!draggingId || draggingId === target.id) return;
    const dragged = plans.find((item) => item.id === draggingId);
    if (!dragged || dragged.parentId !== target.parentId) return;
    const remaining = plans
      .filter(
        (item) => item.parentId === target.parentId && item.id !== dragged.id,
      )
      .sort((left, right) => left.position - right.position);
    const targetIndex = remaining.findIndex((item) => item.id === target.id);
    await moveWithUndo(
      dragged,
      target.parentId,
      Math.max(targetIndex + (dropAfter ? 1 : 0), 0),
    );
    setDraggingId(null);
    setDropTargetId(null);
    setDropAfter(false);
  }

  const movingItem = plans.find((item) => item.id === movingId) ?? null;
  const invalidMoveTargets = movingItem
    ? collectDescendantIds(plans, movingItem.id)
    : new Set<string>();
  const moveCandidates = plans.filter(
    (item) => item.id !== movingId && !invalidMoveTargets.has(item.id),
  );

  return (
    <>
    <section className="main-content">
      <header className="inbox-header">
        <div>
          <p className="eyebrow">长期计划</p>
          <h1>把复杂的事拆小</h1>
          <p>折叠项目看清全局，需要推进时再展开层级或选入今天。</p>
        </div>
        {rows.length ? (
          <button className="secondary-button plan-collapse-all" onClick={toggleAll}>
            <CollapseAllIcon />
            {allClosed && branchIds.length ? "全部展开" : "全部折叠"}
          </button>
        ) : null}
      </header>

      <form className="plan-create-form" onSubmit={createRoot}>
        <PlanIcon />
        <input
          value={title}
          maxLength={120}
          placeholder="新建一个长期计划或项目…"
          onChange={(event) => setTitle(event.target.value)}
        />
        <button type="submit" disabled={!title.trim()}>添加</button>
      </form>

      {error ? <p className="inline-error">{error}</p> : null}
      <div className="plan-tree">
        {loading ? <p className="state-message">正在读取计划…</p> : null}
        {!loading && rows.length === 0 ? (
          <div className="empty-state">
            <span><PlanIcon /></span>
            <h2>还没有长期计划</h2>
            <p>先写下一个想完成的结果，再逐层拆成可以行动的小事项。</p>
          </div>
        ) : null}
        {rows.map(({ item, depth, hasChildren, visible }) => (
          <div key={item.id} hidden={!visible}>
            <div
              className={`plan-row ${item.completedAt ? "is-completed" : ""} ${
                dropTargetId === item.id ? "is-drop-target" : ""
              } ${dropTargetId === item.id && dropAfter ? "is-drop-after" : ""}`}
              style={{ paddingLeft: `${10 + Math.min(depth, 6) * 24}px` }}
              onContextMenu={(event) => {
                event.preventDefault();
                openMoveDialog(item);
              }}
              onDragOver={(event) => {
                const dragged = plans.find((candidate) => candidate.id === draggingId);
                if (dragged?.parentId !== item.parentId || dragged.id === item.id) return;
                event.preventDefault();
                setDropTargetId(item.id);
                const bounds = event.currentTarget.getBoundingClientRect();
                setDropAfter(event.clientY > bounds.top + bounds.height / 2);
              }}
              onDragLeave={() => {
                if (dropTargetId === item.id) setDropTargetId(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                void dropAt(item);
              }}
            >
              {showDragHandles ? (
                <button
                  className="plan-drag-handle"
                  draggable
                  title="拖动调整同级顺序"
                  aria-label={`拖动“${item.title}”调整顺序`}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", item.id);
                    setDraggingId(item.id);
                  }}
                  onDragEnd={() => {
                    setDraggingId(null);
                    setDropTargetId(null);
                    setDropAfter(false);
                  }}
                >
                  <span />
                </button>
              ) : null}
              {hasChildren ? (
                <button
                  className={`plan-expand ${expandedIds.has(item.id) ? "is-expanded" : ""}`}
                  aria-label={expandedIds.has(item.id) ? "折叠子项目" : "展开子项目"}
                  aria-expanded={expandedIds.has(item.id)}
                  onClick={() => toggleBranch(item.id)}
                >
                  <ChevronIcon />
                </button>
              ) : (
                <span className="plan-expand-placeholder" />
              )}
              <button
                className="plan-check"
                aria-label={item.completedAt ? "恢复计划" : "完成计划"}
                onClick={() =>
                  void planning.setPlanItemCompleted(item.id, !item.completedAt)
                }
              >
                {item.completedAt ? <CheckIcon /> : null}
              </button>
              {editingId === item.id ? (
                <form className="plan-inline-edit" onSubmit={saveEdit}>
                  <input
                    autoFocus
                    value={editingTitle}
                    maxLength={120}
                    onChange={(event) => setEditingTitle(event.target.value)}
                    onBlur={() => setEditingId(null)}
                  />
                </form>
              ) : (
                <div className="plan-row-copy">
                  <span className="plan-row-title">{item.title}</span>
                  {item.description && !detailIds.has(item.id) ? (
                    <span className="plan-row-preview">{item.description}</span>
                  ) : null}
                </div>
              )}
              <div className="plan-row-actions">
                <button
                  className={detailIds.has(item.id) ? "is-active" : ""}
                  title="编辑详情"
                  aria-label={`编辑“${item.title}”的详情`}
                  aria-pressed={detailIds.has(item.id)}
                  onClick={() => toggleDetails(item.id)}
                >
                  <DetailsIcon />
                </button>
                <button
                  title="添加子事项"
                  onClick={() => {
                    setChildParentId(item.id);
                    setChildTitle("");
                    setExpandedIds((current) => new Set(current).add(item.id));
                  }}
                >
                  <PlusIcon />
                </button>
                <button
                  title="编辑标题"
                  onClick={() => {
                    setEditingId(item.id);
                    setEditingTitle(item.title);
                  }}
                >
                  <EditIcon />
                </button>
                <button title="移动到其他项目" onClick={() => openMoveDialog(item)}>
                  <MoveIcon />
                </button>
                <button
                  className="plan-add-today"
                  disabled={selectedIds.has(item.id) || Boolean(item.completedAt)}
                  onClick={() => void planning.addPlanItemToDay(item.id, day)}
                >
                  {selectedIds.has(item.id) ? "已在今天" : "加入今天"}
                </button>
                <button
                  className="is-danger"
                  title="删除计划及其子事项"
                  onClick={() => {
                    if (window.confirm(`删除“${item.title}”及其所有子事项？`)) {
                      void planning.deletePlanItem(item.id);
                    }
                  }}
                >
                  <TrashIcon />
                </button>
              </div>
            </div>

            <PlanDescriptionEditor
              item={item}
              open={detailIds.has(item.id)}
              depth={depth}
              planning={planning}
            />

            {childParentId === item.id ? (
              <form
                className="plan-child-form"
                style={{ paddingLeft: `${18 + Math.min(depth + 1, 6) * 24}px` }}
                onSubmit={createChild}
              >
                <span>↳</span>
                <input
                  autoFocus
                  value={childTitle}
                  maxLength={120}
                  placeholder={`“${item.title}”的子事项`}
                  onChange={(event) => setChildTitle(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setChildParentId(null);
                  }}
                />
                <button type="submit">添加</button>
              </form>
            ) : null}
          </div>
        ))}
      </div>
    </section>
    {movingItem ? (
      <div className="modal-backdrop" onMouseDown={() => setMovingId(null)}>
        <section
          className="plan-move-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="plan-move-title"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <p className="eyebrow">调整项目层级</p>
          <h2 id="plan-move-title">移动“{movingItem.title}”</h2>
          <p>选择新的所属项目；该事项的所有子项目会一起移动。</p>
          <label>
            移动到
            <select
              value={moveParentId}
              onChange={(event) => setMoveParentId(event.target.value)}
            >
              <option value="">顶层</option>
              {moveCandidates.map((item) => (
                <option key={item.id} value={item.id}>
                  {planPathLabel(plans, item)}
                </option>
              ))}
            </select>
          </label>
          <footer>
            <button className="secondary-button" onClick={() => setMovingId(null)}>
              取消
            </button>
            <button
              className="primary-button"
              onClick={() => {
                const parentId = moveParentId || null;
                const position = plans.filter(
                  (item) => item.parentId === parentId && item.id !== movingItem.id,
                ).length;
                void moveWithUndo(movingItem, parentId, position).then(() => {
                  if (parentId) {
                    setExpandedIds((current) => new Set(current).add(parentId));
                  }
                  setMovingId(null);
                });
              }}
            >
              移动
            </button>
          </footer>
        </section>
      </div>
    ) : null}
    {toast ? (
      <div className="toast" role="status">
        {toast.message}
        {toast.undo ? <button onClick={toast.undo}>撤销</button> : null}
      </div>
    ) : null}
    </>
  );
}

function PlanDescriptionEditor({
  item,
  open,
  depth,
  planning,
}: {
  item: PlanItem;
  open: boolean;
  depth: number;
  planning: PlanningService;
}) {
  const [draft, setDraft] = useState(item.description);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const savedRef = useRef(item.description);

  useEffect(() => {
    if (item.description === savedRef.current) return;
    savedRef.current = item.description;
    setDraft(item.description);
  }, [item.description]);

  useEffect(() => {
    if (draft.trim() === savedRef.current) return;
    setSaveState("saving");
    setError(null);
    const timeout = window.setTimeout(() => {
      void planning
        .updatePlanDescription(item.id, draft)
        .then((updated) => {
          savedRef.current = updated.description;
          setSaveState("saved");
          window.setTimeout(() => setSaveState("idle"), 1_200);
        })
        .catch((cause) => {
          setSaveState("idle");
          setError(cause instanceof Error ? cause.message : String(cause));
        });
    }, 650);
    return () => window.clearTimeout(timeout);
  }, [draft, item.id, planning]);

  return (
    <div
      className="plan-description"
      hidden={!open}
      style={{ marginLeft: `${54 + Math.min(depth, 6) * 24}px` }}
    >
      <div>
        <strong>详情</strong>
        <span>
          {error ??
            (saveState === "saving"
              ? "保存中…"
              : saveState === "saved"
                ? "已自动保存"
                : "停止输入后自动保存")}
        </span>
      </div>
      <textarea
        value={draft}
        maxLength={PLAN_DESCRIPTION_LIMIT}
        placeholder="补充背景、思路、验收标准或下一步…"
        onChange={(event) => setDraft(event.target.value)}
      />
      <small>{[...draft].length} / {PLAN_DESCRIPTION_LIMIT}</small>
    </div>
  );
}

function flattenPlanTree(
  items: PlanItem[],
  expandedIds: Set<string>,
): TreeRow[] {
  const children = new Map<string | null, PlanItem[]>();
  for (const item of items) {
    const siblings = children.get(item.parentId) ?? [];
    siblings.push(item);
    children.set(item.parentId, siblings);
  }

  const rows: TreeRow[] = [];
  const visit = (parentId: string | null, depth: number, visible: boolean) => {
    for (const item of children.get(parentId) ?? []) {
      const itemChildren = children.get(item.id) ?? [];
      rows.push({
        item,
        depth,
        visible,
        hasChildren: itemChildren.length > 0,
      });
      visit(item.id, depth + 1, visible && expandedIds.has(item.id));
    }
  };
  visit(null, 0, true);
  return rows;
}

function loadExpandedPlans(): Set<string> {
  try {
    const value = JSON.parse(localStorage.getItem(EXPANDED_PLANS_KEY) ?? "[]");
    return new Set(Array.isArray(value) ? value.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function collectDescendantIds(items: PlanItem[], parentId: string): Set<string> {
  const descendants = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of items) {
      if (
        item.parentId &&
        (item.parentId === parentId || descendants.has(item.parentId)) &&
        !descendants.has(item.id)
      ) {
        descendants.add(item.id);
        changed = true;
      }
    }
  }
  return descendants;
}

function planPathLabel(items: PlanItem[], item: PlanItem): string {
  const parts = [item.title];
  let parentId = item.parentId;
  while (parentId) {
    const parent = items.find((candidate) => candidate.id === parentId);
    if (!parent) break;
    parts.unshift(parent.title);
    parentId = parent.parentId;
  }
  return parts.join(" / ");
}
