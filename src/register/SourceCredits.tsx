// 取得元のクレジット表記。候補を出す画面と入力画面の下部に置く。
// Yahoo! は指定の HTML（文言とリンク先を変えない）。楽天の表記はイシュー #23 で規定を確かめる
const LINK = "underline-offset-2 hover:underline";

export function SourceCredits() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {/* Begin Yahoo! JAPAN Web Services Attribution Snippet */}
      <a
        href="https://developer.yahoo.co.jp/sitemap/"
        target="_blank"
        rel="noopener noreferrer"
        className={LINK}
      >
        Webサービス by Yahoo! JAPAN
      </a>
      {/* End Yahoo! JAPAN Web Services Attribution Snippet */}
      <a
        href="https://developers.rakuten.com/"
        target="_blank"
        rel="noopener noreferrer"
        className={LINK}
      >
        Supported by Rakuten Developers
      </a>
      <a href="https://www.igdb.com/" target="_blank" rel="noopener noreferrer" className={LINK}>
        Data from IGDB.com
      </a>
    </div>
  );
}
