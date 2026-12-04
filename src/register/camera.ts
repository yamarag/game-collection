/**
 * カメラで読み取れるか。PC 版（Tauri）では使わない：macOS でカメラを使うには Info.plist の
 * NSCameraUsageDescription が要り、ないとアプリが止まるおそれがあるため（P4 の計画で確定）
 */
export function canUseCamera(): boolean {
  if (typeof window === "undefined" || "__TAURI_INTERNALS__" in window) return false;
  return typeof navigator.mediaDevices?.getUserMedia === "function";
}

/** 指で操作する端末か（最初の探し方をカメラにするかどうか） */
export function prefersCamera(): boolean {
  return canUseCamera() && window.matchMedia?.("(pointer: coarse)").matches === true;
}

export function getBackCameraStream(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
  });
}
