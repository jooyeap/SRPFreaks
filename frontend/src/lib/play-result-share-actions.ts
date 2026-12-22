/**
 * 공유 동작(D130)에 쓰는 브라우저 기능 확인과 변환. 서버로 보내는 것은 없다.
 * 왜 따로 두는가: 지원 여부 판단(버튼을 숨길지)을 화면 코드에서 떼어 테스트하려고.
 */

/** 캔버스를 PNG 파일 데이터로 바꾼다. 실패하면 던진다. */
export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))), "image/png");
  });
}

/** 파일 공유(Web Share API)를 쓸 수 있는가. 지원하지 않으면 `공유` 버튼을 숨긴다. */
export function canShareImageFile(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function" || typeof navigator.canShare !== "function") {
    return false;
  }
  try {
    return navigator.canShare({ files: [new File([], "share.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}

/** 이미지를 클립보드에 PNG로 넣을 수 있는가. 지원하지 않으면 `이미지 복사` 버튼을 숨긴다. */
export function canCopyImage(): boolean {
  return typeof navigator !== "undefined" && typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function";
}

/** 글을 클립보드에 넣을 수 있는가. */
export function canCopyText(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function";
}

/**
 * 이미지를 클립보드에 복사한다. Blob을 약속(Promise)째로 넘기는 이유: Safari는 사용자가 누른 직후에만 쓰기를 허락해서,
 * 이미지 만들기를 기다린 뒤에 호출하면 막히기 때문이다.
 */
export async function copyImageToClipboard(blob: Promise<Blob>): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

/** 사용자가 공유 창을 닫은 경우(AbortError)인가. 이때는 실패 안내를 띄우지 않는다. */
export function isShareCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
