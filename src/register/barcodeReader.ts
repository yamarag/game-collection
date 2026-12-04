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
  const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
  if (opts.wasmBinary) {
    prepareZXingModule({ overrides: { wasmBinary: opts.wasmBinary } });
  } else {
    const { default: wasmUrl } = await import("zxing-wasm/reader/zxing_reader.wasm?url");
    prepareZXingModule({
      overrides: {
        locateFile: (path: string, prefix: string) =>
          path.endsWith(".wasm") ? wasmUrl : prefix + path,
      },
    });
  }
  return wrap(new BarcodeDetector({ formats: FORMATS as never[] }) as unknown as Detector);
}
