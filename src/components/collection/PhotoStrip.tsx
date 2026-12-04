import { useState } from "react";
import type { Photo } from "@/collection/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ImageUrls } from "@/images/useImageUrls";

// 状態の写真を小さく並べ、押すと元画像を出す。写真がなければ何も出さない
export function PhotoStrip({ photos, urls }: { photos: Photo[]; urls: ImageUrls }) {
  const [open, setOpen] = useState<number | null>(null);
  if (photos.length === 0) return null;
  const shown = open === null ? null : photos[open];
  const shownUrl = shown ? urls.get(shown.imageKey)?.original : undefined;

  return (
    <>
      <ul aria-label="写真" className="flex flex-wrap gap-2">
        {photos.map((photo, i) => {
          const url = urls.get(photo.imageKey)?.thumb;
          return (
            <li key={photo.id}>
              <button
                type="button"
                aria-label={`写真${i + 1}を大きく見る`}
                disabled={!url}
                onClick={() => setOpen(i)}
                className="block size-14 overflow-hidden rounded-[8px] bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default"
              >
                {url && (
                  <img
                    src={url}
                    alt={`写真${i + 1}`}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <Dialog open={open !== null} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent
          showCloseButton={false}
          className="max-h-[calc(100dvh-2rem)] gap-4 rounded-[18px] p-[18px] sm:max-w-[min(900px,calc(100vw-2rem))]"
        >
          <DialogHeader>
            <DialogTitle className="text-[17px]">写真{open === null ? "" : open + 1}</DialogTitle>
            <DialogDescription className="sr-only">状態の写真の元画像</DialogDescription>
          </DialogHeader>
          {shownUrl && (
            <img
              src={shownUrl}
              alt={`写真${(open ?? 0) + 1}`}
              className="max-h-[calc(100dvh-10rem)] w-full rounded-[10px] object-contain"
            />
          )}
          <DialogFooter className="mx-0 mb-0 border-0 bg-transparent p-0">
            <Button
              variant="outline"
              className="h-10 rounded-[10px] px-4"
              onClick={() => setOpen(null)}
            >
              閉じる
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
