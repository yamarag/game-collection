import { decodeCsv, parseCsv, parseCsvRecords } from "./csv";

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

test("UTF-8（BOM なし）を読む", () => {
  expect(decodeCsv(bytes("タイトル\n星"))).toBe("タイトル\n星");
});

test("正しい UTF-8 に置換文字（U+FFFD）そのものがあっても UTF-8 として読む", () => {
  expect(decodeCsv(bytes("Title,Platform\nGame\uFFFD,DS\n"))).toBe(
    "Title,Platform\nGame\uFFFD,DS\n",
  );
});

test("UTF-8 の BOM を外す", () => {
  expect(decodeCsv(bytes("\uFEFFタイトル\n星"))).toBe("タイトル\n星");
});

// 「タイトル,ds/3ds\r\n星のカービィ,DS\r\n」を Shift_JIS にしたもの（iconv -t SHIFT_JIS で作った）
const SHIFT_JIS_SAMPLE = "835e83438367838b2c64732f3364730d0a90af82cc834a815b837283422c44530d0a";

test("Shift_JIS の見本を読む", () => {
  const sample = new Uint8Array(SHIFT_JIS_SAMPLE.match(/../g)!.map((h) => parseInt(h, 16)));
  expect(decodeCsv(sample.buffer)).toBe("タイトル,ds/3ds\r\n星のカービィ,DS\r\n");
});

test("UTF-8 に壊れたバイトが1つあっても、Shift_JIS にせず UTF-8 として読む", () => {
  const head = new TextEncoder().encode("タイトル,機種\n星のカービィ,DS\n");
  const tail = new TextEncoder().encode("月,3DS\n");
  const broken = new Uint8Array([...head, 0xff, ...tail]);
  expect(decodeCsv(broken.buffer)).toBe("タイトル,機種\n星のカービィ,DS\n�月,3DS\n");
});

// 「ﾊｻﾊｻﾊｻﾊﾞ,PS\r\n」を Shift_JIS にしたもの。半角カナの2バイトずつが UTF-8 の2バイト文字としても読める
const HALF_WIDTH_SAMPLE = "cabbcabbcabbcade2c50530d0a";

test("UTF-8 としても一部読める半角カナの Shift_JIS は、Shift_JIS として読む", () => {
  const sample = new Uint8Array(HALF_WIDTH_SAMPLE.match(/../g)!.map((h) => parseInt(h, 16)));
  expect(decodeCsv(sample.buffer)).toBe("ﾊｻﾊｻﾊｻﾊﾞ,PS\r\n");
});

test("囲んだ値の中のカンマ・改行・二重の引用符", () => {
  expect(parseCsv('a,b\n"x, y","1行目\n2行目"\n"say ""hi""",z')).toEqual([
    ["a", "b"],
    ["x, y", "1行目\n2行目"],
    ['say "hi"', "z"],
  ]);
});

test("CRLF と末尾の改行、空の行を除く", () => {
  expect(parseCsv("a,b\r\n1,2\r\n,\r\n\r\n")).toEqual([
    ["a", "b"],
    ["1", "2"],
  ]);
});

test("CR だけの改行も行の区切りにする", () => {
  expect(parseCsv("a,b\r1,2")).toEqual([
    ["a", "b"],
    ["1", "2"],
  ]);
});

test("値の前後の空白を消す", () => {
  expect(parseCsv(" a , b ")).toEqual([["a", "b"]]);
});

test("末尾が空の値も列として残す", () => {
  expect(parseCsv("a,b,c\n1,,")).toEqual([
    ["a", "b", "c"],
    ["1", "", ""],
  ]);
});

test("空の行を除いても、ファイルでの行番号を持つ（囲んだ値の中の改行は数えない）", () => {
  expect(parseCsvRecords('a\n\n1\n"x\ny"\n,\n2\n')).toEqual([
    { rowNumber: 1, values: ["a"] },
    { rowNumber: 3, values: ["1"] },
    { rowNumber: 4, values: ["x\ny"] },
    { rowNumber: 6, values: ["2"] },
  ]);
});
