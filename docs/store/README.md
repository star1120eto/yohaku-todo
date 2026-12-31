# ストア公開の手順と掲載情報

アプリはデプロイ済みの Web アプリをネイティブシェルで表示します。画面や機能の変更は Web をデプロイすれば
アプリにも反映されます。ネイティブ側(通知・共有・アイコンなど)を変えたときだけ、再ビルドと再提出が必要です。

## 1. 先に済ませること

1. 最新の `main` を本番へデプロイする(`npm ci && npm run cf:deploy`)。
2. サポート連絡先を設定する: `npx wrangler secret put SUPPORT_EMAIL --name yohaku-todo`
3. 審査用アカウントのメールアドレスを `ALLOWED_EMAILS` に追加し、そのアドレスでアカウントを作っておく。

## 2. アプリをビルドする

GitHub の Actions → **Mobile apps** → *Run workflow* で、`app_url` に本番の URL を入力します。

| 成果物 | 内容 |
| --- | --- |
| `android` | `app-release.aab`(Play 提出用)と `app-debug.apk`(実機の動作確認用) |
| `ios` | 署名なしの `xcarchive`。Apple の鍵を登録すると、署名して App Store Connect へ直接アップロードします |

公開リポジトリの成果物は、GitHub にログインしていれば誰でもダウンロードできます。

## 3. 署名の設定(初回のみ)

リポジトリの Settings → Secrets and variables → Actions に登録します。

### Android

```bash
keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000
base64 < upload.keystore   # この出力を ANDROID_KEYSTORE_BASE64 に登録
```

`ANDROID_KEYSTORE_PASSWORD` `ANDROID_KEY_ALIAS`(`upload`)`ANDROID_KEY_PASSWORD` も登録します。
`upload.keystore` はリポジトリに入れず、安全な場所に保管してください。

### iOS

Apple Developer Program(年額)に登録し、Identifiers で Bundle ID `me.yohaku.todo` を登録してから、App Store Connect でアプリを作成します。
App Store Connect → ユーザーとアクセス → 統合 → API キーを「Admin」権限で発行し(配布用の署名をクラウドで行うために必要)、
`ASC_KEY_ID` `ASC_ISSUER_ID` `ASC_KEY_P8_BASE64`(`base64 < AuthKey_XXXX.p8`)`APPLE_TEAM_ID` を登録します。

## 4. 掲載情報

- **アプリ名:** よはく
- **サブタイトル / 短い説明:** 余白を大切にする、静かな ToDo
- **カテゴリ:** 仕事効率化
- **キーワード(iOS):** ToDo,タスク,予定,リマインダー,チェックリスト,共有,カレンダー
- **説明:**

> よはくは、静かで見やすい ToDo アプリです。
> 「企画書を出す 明日 15:00 #仕事」のように書くだけで、日時・タグ・優先度が設定されます。
> ・日付、曜日、時刻の指定と繰り返し
> ・期日と締切の通知
> ・リスト、ボード、カレンダー表示
> ・ワークスペースを共有して、担当者やコメントをやり取り
> ・ブラウザ版と同じデータを利用

- **プライバシーポリシー URL:** `<本番URL>/privacy`
- **サポート URL:** `<本番URL>/support`
- **アカウント削除の URL(Google Play):** `<本番URL>/support`
- **画像:** `docs/store/screenshots/`(iPhone 6.7 インチ、iPad 13 インチ、Android、フィーチャーグラフィック)。
  Play のアイコンは `public/icon-512.png`。

## 5. データの申告(App Privacy / Data safety)

| データ | 収集 | 用途 | 第三者への共有 |
| --- | --- | --- | --- |
| メールアドレス・名前 | あり(アカウントに紐づく) | アプリの機能 | なし |
| ユーザーが作成した内容(タスク・コメント・添付) | あり | アプリの機能 | なし |
| 位置情報 | タスクに場所を登録した場合のみ | アプリの機能 | なし |
| 広告・解析・トラッキング | なし | - | - |

通信は暗号化されます。ユーザーはアプリ内からデータを削除できます。

## 6. 審査への注意

- 招待制のままだと審査担当者が登録できません。審査メモに審査用アカウントのメールアドレスとパスワードを記載してください。
- App Store は「Web サイトを表示するだけ」のアプリを却下することがあります(ガイドライン 4.2)。
  審査メモには、端末の予約通知と共有シートでの書き出しに対応していることを記載してください。
  一般公開ではなく限られた人に配る場合は、TestFlight や限定公開(Unlisted)も選べます。
- Google Play の新しい個人アカウントは、公開前にテスター 12 人以上で 14 日間のクローズドテストが必要です。
