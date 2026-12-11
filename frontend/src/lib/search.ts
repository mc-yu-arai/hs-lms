// 一覧の絞り込み用の検索ユーティリティ。
// 取得済みの一覧を画面側でその場で絞り込む(サーバーへの問い合わせは行わない)。

// 検索用に文字列をそろえる。
// - 全角/半角、互換文字を統一(NFKC): "ＬＰＩ" と "LPIC"、半角カナと全角カナ
// - 大文字/小文字を区別しない
// - カタカナはひらがなに統一: "セキュリティ" を "せきゅりてぃ" でも探せる
// - 空白(全角含む)をすべて取り除く: "山田 太郎" と "山田太郎" のどちらでも一致する
export function normalizeForSearch(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/\s+/g, "");
}

// 空白で区切った語が、対象の文字列のすべてに含まれていれば一致(AND検索)。
// fields は検索対象の項目(氏名・メール・部署など)。null/undefined は無視する。
// キーワードが空なら常に一致
export function matchesKeyword(keyword: string, fields: Array<string | null | undefined>): boolean {
  const tokens = keyword
    .normalize("NFKC")
    .split(/\s+/)
    .map(normalizeForSearch)
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return true;

  // 項目の間に区切りを入れずに連結する。姓と名が別の項目でも、「山田太郎」と続けて入力して一致させるため
  const haystack = fields.map((f) => normalizeForSearch(f ?? "")).join("");
  return tokens.every((token) => haystack.includes(token));
}

export function filterByKeyword<T>(items: T[], keyword: string, pickFields: (item: T) => Array<string | null | undefined>): T[] {
  if (keyword.trim().length === 0) return items;
  return items.filter((item) => matchesKeyword(keyword, pickFields(item)));
}
