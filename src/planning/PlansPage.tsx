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
  const { planning } = useServices();
  const day = localDayKey();
  const { plans, focusItems, loading, error } = useTodayPlanning(day);
  const [title, setTitle] = useState("");
  const [childParentId, setChildParentId] = useState<string | null>(null);
  const [childTitle, setChildTitle] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [expandedIds, setExpandedIds] = useState(loadExpandedPlans);
  const [detailIds, setDetailIds] = useState<Set<string>>(() => new Set());

  const rows = useMemo(
    () => flattenPlanTree(plans, expandedIds),
    [expandedIds, plans],
  );
  const branchIds = useMemo(
    () => rows.filter((row) => row.hasChildren).map((row) => row.item.id),
    [rows],
  );
  const selectedIds = useMemo(
    () => new Set(focusItems.map((item) => item.planItemId)),
    [focusItems],
  );
  const allClosed =
    branchIds.every((id) => !expandedIds.has(id)) && detailIds.size === 0;

  useEffect(() => {
    localStorage.setItem(EXPANDED_PLANS_KEY, JSON.stringify([...expandedIds]));
  }, [expandedIds]);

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

  return (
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
              className={`plan-row ${item.completedAt ? "is-completed" : ""}`}
              style={{ paddingLeft: `${10 + Math.min(depth, 6) * 24}px` }}
            >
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
