"use client";

import { useState } from "react";
import { api } from "@/hooks/useData";
import { cancelDeviceNotifications } from "@/lib/native";
import { inputClass } from "./ui";

export default function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/account", "DELETE", { password });
      await cancelDeviceNotifications().catch(() => {});
      localStorage.clear();
      location.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "削除に失敗しました");
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 text-xs">
      <div className="flex flex-wrap gap-4 text-ink-faint">
        <a href="/privacy" className="hover:underline">プライバシーポリシー</a>
        <a href="/support" className="hover:underline">サポート</a>
        <button type="button" onClick={() => setOpen((v) => !v)} className="hover:text-danger">
          アカウントを削除
        </button>
      </div>
      {open && (
        <form onSubmit={remove} className="mt-3 rounded-xl border border-danger/40 p-3 space-y-2">
          <p className="leading-5 text-ink-soft">
            タスク・コメントなどのデータを削除します。元に戻せません。
            他のメンバーがいるワークスペースは、そのメンバーに引き継がれます。
          </p>
          <input
            type="password"
            className={inputClass}
            placeholder="確認のためパスワードを入力"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && <p className="text-danger">{error}</p>}
          <button type="submit" disabled={!password || busy} className="text-danger disabled:opacity-40">
            完全に削除する
          </button>
        </form>
      )}
    </div>
  );
}
