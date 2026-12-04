// バーコードの読み取り値と手で打った番号を、JAN（8桁か13桁）に直す

// GTIN のチェックディジット：右から数えて奇数番目（チェックディジットの左隣から）に3を掛ける
function checkDigitOk(digits: string): boolean {
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const fromRight = body.length - i;
    sum += Number(body[i]) * (fromRight % 2 === 1 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
}

/** カメラの読み取り値。チェックディジットが合わないもの（読み違い）は捨て、UPC-A は先頭に 0 を足す */
export function toJan(format: string, rawValue: string): string | null {
  const length = { ean_13: 13, ean_8: 8, upc_a: 12 }[format];
  if (!length || !new RegExp(`^\\d{${length}}$`).test(rawValue)) return null;
  if (!checkDigitOk(rawValue)) return null;
  return format === "upc_a" ? `0${rawValue}` : rawValue;
}

/**
 * 手で打った番号。全角は半角に、空白とハイフンは取り除く（中継役の normalizeJan と同じ決まり）。
 * チェックディジットは確かめない（打った番号はそのまま探す）
 */
export function normalizeJanInput(text: string): string | null {
  const digits = text.normalize("NFKC").replace(/[\s\-ー‐−]/g, "");
  return /^(\d{8}|\d{13})$/.test(digits) ? digits : null;
}
