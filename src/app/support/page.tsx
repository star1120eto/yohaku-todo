import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "サポート | よはく" };
// 連絡先は公開リポジトリに書かず、実行時の環境変数から表示する
export const dynamic = "force-dynamic";

export default function Support() {
  const email = process.env.SUPPORT_EMAIL;
  return (
    <main className="max-w-2xl mx-auto px-6 pt-[calc(3rem+env(safe-area-inset-top))] pb-12 text-sm leading-7">
      <Link href="/" className="inline-block mb-6 text-ink-faint hover:underline">アプリに戻る</Link>
      <h1 className="text-2xl mb-6">サポート</h1>
      <p className="mb-4">
        {email ? (
          <>
            お問い合わせ:{" "}
            <a href={`mailto:${email}`} className="text-accent underline">{email}</a>
          </>
        ) : (
          "お問い合わせは、このサービスに招待した運営者へご連絡ください。"
        )}
      </p>
      <h2 className="text-base mb-2">アカウントとデータの削除</h2>
      <p className="mb-6 text-ink-soft">
        ログイン後、「設定」→「アカウントを削除」から削除できます。ログインできない場合は、上記の連絡先へ
        登録したメールアドレスをお知らせください。
      </p>
      <Link href="/privacy" className="text-accent underline">プライバシーポリシー</Link>
    </main>
  );
}
