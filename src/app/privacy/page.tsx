import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "プライバシーポリシー | よはく" };

const SECTIONS: [string, string[]][] = [
  [
    "取得する情報",
    [
      "メールアドレス、表示名、パスワード(元の文字列は保存せず、ハッシュ値のみ)",
      "入力したタスク・メモ・コメント・添付ファイル・設定",
      "タスクに指定した場所の名称と座標。現在地は、近くに来たことを知らせるために端末内で使い、サーバーには継続して送りません(現在地を場所として登録した場合はその座標を保存します)",
    ],
  ],
  ["利用目的", ["サービスの提供と本人確認のためだけに使います。広告や行動分析には使いません。"]],
  [
    "外部への送信",
    [
      "データの保管と配信に Cloudflare を使います。",
      "住所検索を使うと、入力した検索語が OpenStreetMap(Nominatim)に送られます。",
      "Google カレンダー、Slack、Webhook、メール取り込みは、利用者が設定した場合にのみ、必要な内容を送受信します。",
      "共有ワークスペースの内容と表示名は、そのメンバーに表示されます。",
    ],
  ],
  [
    "Cookie と端末内の保存",
    ["ログイン状態の維持に Cookie を、表示の好みと通知済みの記録に端末内の保存領域を使います。"],
  ],
  [
    "削除",
    [
      "アプリまたは Web の「設定」→「アカウントを削除」で、いつでも本人がアカウントとデータを削除できます。",
      "削除後も、データベースの復元機能により最大 30 日間はバックアップに残ることがあります。",
    ],
  ],
];

export default function Privacy() {
  return (
    <main className="max-w-2xl mx-auto px-6 pt-[calc(3rem+env(safe-area-inset-top))] pb-12 text-sm leading-7">
      <Link href="/" className="inline-block mb-6 text-ink-faint hover:underline">アプリに戻る</Link>
      <h1 className="text-2xl mb-8">プライバシーポリシー</h1>
      {SECTIONS.map(([title, items]) => (
        <section key={title} className="mb-6">
          <h2 className="text-base mb-2">{title}</h2>
          <ul className="list-disc pl-5 text-ink-soft">
            {items.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-ink-faint">お問い合わせは<Link href="/support" className="text-accent underline">サポート</Link>へ。</p>
    </main>
  );
}
