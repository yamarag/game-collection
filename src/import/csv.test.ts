import { readFileSync } from "node:fs";
import path from "node:path";
import { decodeCsv, parseCsv } from "./csv";

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

test("UTF-8（BOM なし）を読む", () => {
  expect(decodeCsv(bytes("タイトル\n星"))).toBe("タイトル\n星");
});

test("UTF-8 の BOM を外す", () => {
  expect(decodeCsv(bytes("﻿タイトル\n星"))).toBe("タイトル\n星");
});

test("Shift_JIS の見本を読む", () => {
  const file = readFileSync(
    path.resolve(import.meta.dirname, "../test/fixtures/import/shift_jis.csv"),
  );
  const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  expect(decodeCsv(buffer as ArrayBuffer)).toBe("タイトル,ds/3ds\r\n星のカービィ,DS\r\n");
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
