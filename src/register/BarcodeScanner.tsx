import { useEffect, useRef, useState } from "react";
import { createBarcodeReader, type BarcodeReader } from "./barcodeReader";
import { getBackCameraStream } from "./camera";

const INTERVAL_MS = 200;

// 読み取りの仕組み（wasm）の準備は1回だけにする。失敗したら、次に開いたときにやり直す
let sharedReader: Promise<BarcodeReader> | null = null;
const defaultReader = () =>
  (sharedReader ??= createBarcodeReader().catch((error: unknown) => {
    sharedReader = null;
    throw error;
  }));

/**
 * 背面カメラの映像からバーコードを読む。読み違いを減らすため、同じ値を2回続けて読めたときだけ採用する。
 * 採用したらカメラを止めて onDetected を呼ぶ。reader と getStream はテスト用
 */
export function BarcodeScanner({
  onDetected,
  reader,
  getStream = getBackCameraStream,
}: {
  onDetected: (jan: string) => void;
  reader?: Promise<BarcodeReader>;
  getStream?: () => Promise<MediaStream>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const onDetectedRef = useRef(onDetected);
  useEffect(() => {
    onDetectedRef.current = onDetected;
  });

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      active = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };

    void (async () => {
      try {
        stream = await getStream();
      } catch {
        if (active) setFailed(true);
        return;
      }
      if (!active) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        void Promise.resolve(video.play()).catch(() => {});
      }
      let detector: BarcodeReader;
      try {
        detector = await (reader ?? defaultReader());
      } catch {
        if (active) setFailed(true);
        stop();
        return;
      }
      let last: string | null = null;
      const tick = async () => {
        if (!active) return;
        let found: string[] = [];
        // 映像の準備がまだなら、detect は空を返すか例外を投げるので、次の回にまた試す
        try {
          if (video) found = await detector.detect(video);
        } catch {
          found = [];
        }
        if (!active) return;
        const value = found[0] ?? null;
        if (value && value === last) {
          stop();
          onDetectedRef.current(value);
          return;
        }
        last = value;
        timer = setTimeout(() => void tick(), INTERVAL_MS);
      };
      timer = setTimeout(() => void tick(), INTERVAL_MS);
    })();

    return stop;
  }, [getStream, reader]);

  return (
    <div className="grid gap-2">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[14px] bg-black">
        <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
        {!failed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[12%] top-1/2 h-[34%] -translate-y-1/2 rounded-[10px] border-2 border-white/85 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]"
          />
        )}
        {failed && (
          <p
            role="alert"
            className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white"
          >
            カメラを使えません。番号で探してください。
          </p>
        )}
      </div>
      {!failed && (
        <p className="text-center text-[13px] text-muted-foreground">
          バーコードを枠に合わせてください
        </p>
      )}
    </div>
  );
}
