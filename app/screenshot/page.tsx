"use client";

import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import ScreenshotCropper from "@/components/ScreenshotCropper";

export default function ScreenshotPage() {
  const [imgUrl, setImgUrl] = useState<string | null>(null);

  useEffect(() => {
    let url: string | null = null;
    invoke<ArrayBuffer>("get_screenshot")
      .then((buf) => {
        const blob = new Blob([buf], { type: "image/png" });
        url = URL.createObjectURL(blob);
        setImgUrl(url);
      })
      .catch(() => {});
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  if (!imgUrl) return <div className="fixed inset-0 bg-black" />;

  return (
    <ScreenshotCropper
      imgUrl={imgUrl}
      onConfirm={(rect) =>
        void invoke("confirm_screenshot", {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
        })
      }
      onCancel={() => void invoke("cancel_screenshot")}
    />
  );
}
