// スプレッドシートから書き出した CSV を読む

/**
 * バイト列を文字列にする。BOM があれば UTF-8。なければ UTF-8 として厳密に読む。読めなければ、
 * UTF-8 で3バイトの文字（日本語の文字は U+0800 以上）が読めないバイトより多ければ UTF-8
 * （壊れたバイトが混じっただけ）、そうでなければ Shift_JIS（Excel の CSV）として読む。
 * Shift_JIS の日本語が UTF-8 の3バイトの文字として読めることはほとんどない
 * （半角カナは2バイトの文字としてなら読めることがあるので、それは数えない）
 */
export function decodeCsv(bytes: ArrayBuffer): string {
  const head = new Uint8Array(bytes, 0, Math.min(3, bytes.byteLength));
  if (head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(bytes.slice(3));
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    const utf8 = new TextDecoder("utf-8").decode(bytes);
    let broken = 0;
    let readable = 0;
    for (const c of utf8) {
      if (c === "\uFFFD") broken++;
      else if (c.charCodeAt(0) >= 0x800) readable++;
    }
    return readable > broken ? utf8 : new TextDecoder("shift_jis").decode(bytes);
  }
}

/** CSV の1行。rowNumber はファイル（スプレッドシート）での行番号で、1から数える */
export type CsvRecord = { rowNumber: number; values: string[] };

/** parseCsvRecords の値だけ */
export function parseCsv(text: string): string[][] {
  return parseCsvRecords(text).map((r) => r.values);
}

/**
 * RFC 4180 の CSV を行と値に分ける。`"` で囲んだ値の中のカンマ・改行・`""` を扱う。
 * 値の前後の空白は消し、すべての値が空の行は除く（行番号は除いた行も数える）
 */
export function parseCsvRecords(text: string): CsvRecord[] {
  const rows: CsvRecord[] = [];
  let rowNumber = 0;
  let row: string[] = [];
  let value = "";
  let quoted = false;

  const endValue = () => {
    row.push(value.trim());
    value = "";
  };
  const endRow = () => {
    endValue();
    rowNumber++;
    if (row.some((v) => v !== "")) rows.push({ rowNumber, values: row });
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        value += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      endValue();
    } else if (c === "\r" || c === "\n") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else {
      value += c;
    }
  }
  if (value !== "" || row.length > 0) endRow();
  return rows;
}
