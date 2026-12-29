// iOS / Android アプリ(Capacitor)内でだけ使う端末機能。ブラウザでは isNativeApp() が false。
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { planNotifications } from "./notificationPlan";
import { arrayBufferToBase64 } from "./base64";
import type { Task } from "./types";

export const isNativeApp = () => Capacitor.isNativePlatform();

export async function deviceNotificationPermission(): Promise<string> {
  return (await LocalNotifications.checkPermissions()).display;
}

export async function requestDeviceNotificationPermission(): Promise<string> {
  return (await LocalNotifications.requestPermissions()).display;
}

/** 表示中のワークスペースの予約通知を、現在のタスクに合わせて作り直す。 */
export async function syncDeviceNotifications(workspaceId: string, tasks: Task[]): Promise<void> {
  const plan = planNotifications(tasks);
  let permission = await deviceNotificationPermission();
  if (permission.startsWith("prompt") && plan.length) {
    permission = await requestDeviceNotificationPermission();
  }
  if (permission !== "granted") return;
  const { notifications } = await LocalNotifications.getPending();
  const stale = notifications.filter((n) => n.extra?.workspaceId === workspaceId);
  if (stale.length) await LocalNotifications.cancel({ notifications: stale });
  if (!plan.length) return;
  await LocalNotifications.schedule({
    notifications: plan.map((n) => ({
      id: n.id,
      title: "よはく",
      body: n.body,
      schedule: { at: n.at, allowWhileIdle: true },
      extra: { workspaceId },
    })),
  });
}

export async function notifyNow(body: string): Promise<void> {
  if ((await deviceNotificationPermission()) !== "granted") return;
  await LocalNotifications.schedule({
    notifications: [{ id: Date.now() % 2147483647, title: "よはく", body }],
  });
}

export async function cancelDeviceNotifications(): Promise<void> {
  if (!isNativeApp()) return;
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications });
}

/** アプリ内ではファイルのダウンロードができないため、共有シートで保存・送信する。 */
export async function shareFile(url: string, name: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("ファイルを取得できませんでした");
  const { uri } = await Filesystem.writeFile({
    path: name.replace(/[/\\]/g, "_"),
    data: arrayBufferToBase64(await res.arrayBuffer()),
    directory: Directory.Cache,
  });
  // 共有シートを閉じた(キャンセルした)場合の例外は無視する
  await Share.share({ files: [uri] }).catch(() => {});
}
