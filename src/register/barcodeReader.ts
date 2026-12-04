import { toJan } from "./jan";

export interface BarcodeReader {
  /** 読めた JAN（チェックディジットが合うもの）。読めなければ空 */
  detect(source: ImageBitmapSource | Blob): Promise<string[]>;
}

const FORMATS = ["ean_13", "ean_8", "upc_a"];

type Detector = {
  detect(source: ImageBitmapSource | Blob): Promise<{ format: string; rawValue: string }[]>;
};
type DetectorClass = {
  new (opts: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};

function wrap(detector: Detector): BarcodeReader {
  return {
    async detect(source) {
      const found = await detector.detect(source);
      const jans = found.map((b) => toJan(b.format, b.rawValue)).filter((j) => j !== null);
      return [...new Set(jans)];
    },
  };
}

/**
 * 標準の BarcodeDetector が EAN-13 に対応していればそれを、なければ（iPhone の Safari・Chrome）
 * barcode-detector の ponyfill（zxing-cpp の WebAssembly 版）を使う。
 * wasm は CDN から読まず、ビルドに含めた自前のファイルを読む。wasmBinary はテスト用
 */
export async function createBarcodeReader(
  opts: { wasmBinary?: ArrayBuffer } = {},
): Promise<BarcodeReader> {
  const native = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (!opts.wasmBinary && native) {
    const supported = await native.getSupportedFormats().catch(() => [] as string[]);
    if (supported.includes("ean_13")) {
      return wrap(new native({ formats: FORMATS.filter((f) => supported.includes(f)) }));
    }
  }
  const { BarcodeDetector, prepareZXingModule, purgeZXingModule } =
    await import("barcode-detector/ponyfill");
  const locate = opts.wasmBinary
    ? { wasmBinary: opts.wasmBinary }
    : await import("zxing-wasm/reader/zxing_reader.wasm?url").then(({ default: wasmUrl }) => ({
        locateFile: (path: string, prefix: string) =>
          path.endsWith(".wasm") ? wasmUrl : prefix + path,
      }));
  // ここで読み込んでおく。読み込めない（電波が弱いなど）ときは失敗を返し、画面は理由を出す。
  // 失敗した読み込みは残すと次も失敗し続けるので、捨てて次にやり直せるようにする
  try {
    await prepareZXingModule({ overrides: locate, fireImmediately: true });
  } catch (error) {
    purgeZXingModule();
    throw error;
  }
  return wrap(new BarcodeDetector({ formats: FORMATS as never[] }) as unknown as Detector);
}
