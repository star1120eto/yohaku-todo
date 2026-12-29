#!/usr/bin/env bash
# 手動実行の入力値から接続先を読み、以降のステップへ CAP_SERVER_URL として渡す。
# ログに残さないよう、env ではなくイベントファイルから読んで伏せ字にする。
set -euo pipefail
url=$(jq -r '.inputs.app_url // empty' "$GITHUB_EVENT_PATH")
# PR でのビルド確認には、実在しないダミーを使う
url=${url:-https://example.invalid}
[[ "$url" == https://* ]] || { echo "app_url は https:// で始めてください" >&2; exit 1; }
echo "::add-mask::$url"
echo "CAP_SERVER_URL=$url" >> "$GITHUB_ENV"
