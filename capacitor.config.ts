import type { CapacitorConfig } from "@capacitor/cli";

// iOS / Android アプリは、デプロイ済みの Web アプリをネイティブシェルで表示する。
// Web に加えた機能はそのままアプリにも反映される。接続先は `cap sync` のときに
// 環境変数 CAP_SERVER_URL で指定する(公開リポジトリには書かない)。
const url = process.env.CAP_SERVER_URL;

const config: CapacitorConfig = {
  appId: "me.yohaku.todo",
  appName: "よはく",
  webDir: "native/www",
  backgroundColor: "#f5f3f0",
  server: {
    url,
    cleartext: false,
    errorPath: "index.html",
  },
};

export default config;
