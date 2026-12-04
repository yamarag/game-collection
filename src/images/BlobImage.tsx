import { useEffect, useRef, type ComponentProps } from "react";

/** 端末のファイル（縮小前の写真など）を出す。一時的な URL は使わなくなったら解放する */
export function BlobImage({ blob, ...props }: { blob: Blob } & Omit<ComponentProps<"img">, "src">) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <img ref={ref} {...props} />;
}
