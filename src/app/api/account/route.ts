import { cookies } from "next/headers";
import { updateDb } from "@/lib/db";
import { UID_COOKIE, currentUser, jsonError } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { deleteAccount } from "@/lib/account";

// アカウント削除。誤操作や端末の置き忘れに備えてパスワードの再入力を求める。
export async function DELETE(req: Request) {
  const user = await currentUser();
  if (!user) return jsonError("ログインが必要です", 401);
  const body = await req.json().catch(() => ({}));
  const password = String(body.password ?? "");
  if (!user.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
    return jsonError("パスワードが正しくありません", 403);
  }
  await updateDb((db) => deleteAccount(db, user.id));
  (await cookies()).delete(UID_COOKIE);
  return Response.json({ ok: true });
}
