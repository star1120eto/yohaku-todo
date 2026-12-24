// リッチテキスト(メモ・コメント)の共通設定と、DOM に依存しない純粋な文字列処理。
// jsdom や DOMPurify には依存しないため、クライアント/サーバーどちらからでも安全に import できる。

/** 保存・表示を許可するタグ。 */
export const RICH_TEXT_ALLOWED_TAGS = [
  "p",
  "br",
  "strong",
  "em",
  "s",
  "ul",
  "ol",
  "li",
  "a",
] as const;

/** 保存・表示を許可する属性。 */
export const RICH_TEXT_ALLOWED_ATTR = ["href", "target", "rel"] as const;

/** リンクとして許可するプロトコル。https のみ(http/mailto/tel/javascript: 等は弾く)。 */
export const RICH_TEXT_ALLOWED_URI_REGEXP = /^https:/i;

/**
 * メモ・コメント1件として受け付ける生の入力(HTMLタグを含む)の最大文字数。
 * サニタイズ(DOM構築・走査)の前にこの長さで拒否する。
 */
export const RICH_TEXT_MAX_INPUT_LENGTH = 100_000;

// エディタ/サニタイザーの出力は、常にブロック要素で始まり、ブロック要素で終わる。
const HTML_START_RE = /^\s*<(?:p|ul|ol)(?:\s[^<>]*)?>/i;
const HTML_END_RE = /<\/(?:p|ul|ol)>\s*$/i;

/**
 * 文字列がこのアプリの保存形式(HTML)かどうか。
 * 「資料は<br>で改行」のような、タグに似た語句を含むだけの既存のプレーンテキストを
 * HTML扱いすると内容が壊れるため、全体がブロック要素で囲まれている場合のみ HTML とみなす。
 */
export function looksLikeHtml(raw: string): boolean {
  return HTML_START_RE.test(raw) && HTML_END_RE.test(raw);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * 既存の保存済みプレーンテキスト(改行のみで装飾のない文字列)を、
 * リッチテキストエディタ/ビューアーが解釈できる最小限の HTML に変換する。
 * 空行は `<p><br></p>` として段落の空行を保つ。
 */
export function plainTextToHtml(text: string): string {
  if (!text) return "";
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => {
      const escaped = escapeHtml(line);
      return `<p>${escaped || "<br>"}</p>`;
    })
    .join("");
}

/**
 * 表示・保存済みかを問わない文字列を、常に HTML として扱えるよう正規化する。
 * すでに HTML なら(サニタイズ前提で)そのまま、プレーンテキストなら `plainTextToHtml` する。
 */
export function normalizeRichText(raw: string): string {
  if (!raw) return "";
  return looksLikeHtml(raw) ? raw : plainTextToHtml(raw);
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    // 二重デコードを避けるため &amp; は最後に戻す
    .replace(/&amp;/g, "&");
}

/**
 * HTML からタグを取り除いたプレーンテキストを取り出す(検索・カレンダー連携など、
 * セキュリティ上重要ではない用途向けの簡易実装)。厳密な HTML パースは行わない。
 * 改行を含む空白はすべて1つの半角スペースに畳み込む(1行のテキストが欲しい用途向け)。
 */
export function stripTags(html: string): string {
  if (!html) return "";
  // 既存のプレーンテキストは、タグに似た語句も本文の一部なので取り除かない
  if (!looksLikeHtml(html)) return html.replace(/\s+/g, " ").trim();
  const noTags = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(noTags).replace(/\s+/g, " ").trim();
}

/**
 * HTML からタグを取り除いたプレーンテキストを取り出す(CSV連携など、段落の改行を
 * 保ちたい用途向け)。`<p>` `<li>` `<div>` の終わりと `<br>` を改行として残す。
 */
export function htmlToTextLines(html: string): string {
  if (!html) return "";
  if (!looksLikeHtml(html)) return html.trim();
  const withBreaks = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|div)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(withBreaks)
    .split("\n")
    .map((line) => line.replace(/[^\S\n]+/g, " ").trim())
    .join("\n")
    .trim();
}

/** リッチテキストの内容が実質的に空(タグのみ・空文字)かどうか。 */
export function isEmptyRichText(html: string): boolean {
  return stripTags(html).length === 0;
}
