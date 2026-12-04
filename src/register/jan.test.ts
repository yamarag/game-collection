import { normalizeJanInput, toJan } from "./jan";

test.each([
  ["ean_13", "4902370548495", "4902370548495"],
  ["ean_8", "49123456", "49123456"],
  ["upc_a", "045496590420", "0045496590420"],
])("toJan(%s, %s)", (format, value, jan) => {
  expect(toJan(format, value)).toBe(jan);
});

test.each([
  ["ean_13", "4902370548494"], // チェックディジットが合わない（読み違い）
  ["ean_8", "49123457"],
  ["upc_a", "045496590421"],
  ["qr_code", "4902370548495"],
  ["ean_13", "490237054849"],
  ["ean_13", "490237054849X"],
])("toJan(%s, %s) は null", (format, value) => {
  expect(toJan(format, value)).toBeNull();
});

test.each([
  ["４９０２３７０５４８４９５", "4902370548495"],
  [" 4902370-548495 ", "4902370548495"],
  ["4902370ー548495", "4902370548495"],
  ["49123456", "49123456"],
  ["4902370548494", "4902370548494"], // 手で打った番号はチェックディジットを確かめずに探す
  ["123", null],
  ["", null],
  ["abcdefghijklm", null],
])("normalizeJanInput(%s)", (text, jan) => {
  expect(normalizeJanInput(text)).toBe(jan);
});
