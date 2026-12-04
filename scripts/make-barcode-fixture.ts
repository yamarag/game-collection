// バーコードの読み取りのテストに使う見本画像を作る（一度だけ手で動かす。CI では動かさない）
//   bun scripts/make-barcode-fixture.ts
import { readFileSync, writeFileSync } from "node:fs";
import { prepareZXingModule, writeBarcode } from "zxing-wasm/full";

const JAN = "4902370548495";
const out = `tests/fixtures/barcodes/ean13-${JAN}.png`;

// wasm は CDN から読まず、手元の node_modules から渡す
const wasm = readFileSync("node_modules/zxing-wasm/dist/full/zxing_full.wasm");
prepareZXingModule({
  overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) },
});

const { image, error } = await writeBarcode(JAN, { format: "EAN13", scale: 3 });
if (!image) throw new Error(`見本画像を作れませんでした: ${error}`);
writeFileSync(out, new Uint8Array(await image.arrayBuffer()));
console.log(`${out} を作りました`);
