import { readDb, updateDb, newId } from "@/lib/db";
import { currentUser, canEdit, isMember, jsonError } from "@/lib/auth";
import { notifyUserSlack } from "@/lib/slack";
import { logActivity } from "@/lib/activity";
import { syncTaskToGoogle } from "@/lib/gcal";
import { dispatchWebhooks } from "@/lib/webhook";
import { backgroundTask } from "@/lib/runtime";
import { sanitizeRichText } from "@/lib/richText.server";
import { RICH_TEXT_MAX_INPUT_LENGTH } from "@/lib/richTextConfig";
import type { Task } from "@/lib/types";

function cleanDuration(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 5 && v <= 1440
    ? v
    : null;
}

// dueAt の何分前に通知するか。既定は [0](期日ちょうど)。最大5件・30日前まで
function cleanReminders(v: unknown): number[] {
  if (!Array.isArray(v)) return [0];
  const nums = v.filter(
    (x): x is number =>
      typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 43200
  );
  const uniq = [...new Set(nums)].sort((a, b) => a - b).slice(0, 5);
  return uniq.length ? uniq : [0];
}

export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return jsonError("ログインが必要です", 401);
  const workspaceId = new URL(req.url).searchParams.get("workspaceId") ?? "";
  const db = await readDb();
  const ws = db.workspaces.find((w) => w.id === workspaceId);
  if (!ws || !isMember(ws, user.id)) {
    return jsonError("ワークスペースが見つかりません", 404);
  }
  const tasks = db.tasks
    .filter((t) => t.workspaceId === workspaceId)
    .sort((a, b) => a.order - b.order);

  const commentCounts: Record<string, number> = {};
  for (const c of db.comments) {
    if (c.workspaceId !== workspaceId) continue;
    commentCounts[c.taskId] = (commentCounts[c.taskId] ?? 0) + 1;
  }

  return Response.json({ tasks, commentCounts });
}

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return jsonError("ログインが必要です", 401);
  const body = await req.json().catch(() => ({}));
  const title = String(body.title ?? "").trim();
  const workspaceId = String(body.workspaceId ?? "");
  if (!title) return jsonError("タイトルを入力してください", 400);
  if (typeof body.note === "string" && body.note.length > RICH_TEXT_MAX_INPUT_LENGTH) {
    return jsonError("メモが長すぎます", 400);
  }

  const now = new Date().toISOString();
  let slackNotify: Promise<void> | null = null;
  type Result = "notfound" | "forbidden" | Task;
  const result = await updateDb<Result>((db) => {
    const ws = db.workspaces.find((w) => w.id === workspaceId);
    if (!ws || !isMember(ws, user.id)) return "notfound";
    if (!canEdit(ws, user.id)) return "forbidden";

    let parentId: string | null = null;
    let folderId: string | null =
      typeof body.folderId === "string" ? body.folderId : null;
    if (typeof body.parentId === "string") {
      const parent = db.tasks.find(
        (x) => x.id === body.parentId && x.workspaceId === workspaceId
      );
      // 1階層のみ許可: 親自身が親を持つ場合はサブタスク化しない
      if (parent && !parent.parentId) {
        parentId = parent.id;
        folderId = parent.folderId; // 子は親のフォルダに従う
      }
    }

    // セクションは指定フォルダに属するものだけ有効
    let sectionId: string | null = null;
    if (typeof body.sectionId === "string" && folderId) {
      const section = db.sections.find(
        (x) => x.id === body.sectionId && x.folderId === folderId
      );
      if (section) sectionId = section.id;
    }

    const t: Task = {
      id: newId(),
      workspaceId,
      folderId,
      sectionId,
      parentId,
      title,
      note: typeof body.note === "string" ? sanitizeRichText(body.note) : "",
      completed: false,
      completedAt: null,
      priority: [0, 1, 2, 3].includes(body.priority) ? body.priority : 0,
      tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
      dueAt: typeof body.dueAt === "string" ? body.dueAt : null,
      deadlineAt: typeof body.deadlineAt === "string" ? body.deadlineAt : null,
      reminders: cleanReminders(body.reminders),
      repeat: ["daily", "weekly", "monthly", "monthly-weekday"].includes(body.repeat)
        ? body.repeat
        : null,
      weekday:
        typeof body.weekday === "number" && body.weekday >= 0 && body.weekday <= 6
          ? body.weekday
          : null,
      weekOfMonth:
        typeof body.weekOfMonth === "number" ? body.weekOfMonth : null,
      location:
        body.location && typeof body.location.lat === "number"
          ? {
              label: String(body.location.label ?? ""),
              lat: body.location.lat,
              lng: body.location.lng,
              radius: Number(body.location.radius) || 300,
            }
          : null,
      assigneeId:
        typeof body.assigneeId === "string" && isMember(ws, body.assigneeId)
          ? body.assigneeId
          : null,
      durationMinutes: cleanDuration(body.durationMinutes),
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
      order: db.tasks.filter((x) => x.workspaceId === workspaceId).length,
    };
    db.tasks.push(t);
    if (t.assigneeId && t.assigneeId !== user.id) {
      slackNotify = notifyUserSlack(db, t.assigneeId, `👤 「${t.title}」があなたに割り当てられました`);
    }
    logActivity(db, {
      workspaceId,
      taskId: t.id,
      actorId: user.id,
      type: "task.create",
      detail: `「${t.title}」を作成`,
    });
    return t;
  });

  if (result === "notfound") return jsonError("ワークスペースが見つかりません", 404);
  if (result === "forbidden") return jsonError("閲覧のみの権限では追加できません", 403);
  if (slackNotify) await backgroundTask(slackNotify);
  await backgroundTask(syncTaskToGoogle(user.id, result).catch(() => {}));
  await backgroundTask(
    readDb()
      .then((db) => dispatchWebhooks(db, result.workspaceId, "task.create", result))
      .catch(() => {})
  );
  return Response.json({ task: result });
}
