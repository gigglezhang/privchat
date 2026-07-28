"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { MergedContent, MergedMessageItem } from "@/lib/types";
import Avatar from "@/components/Avatar";
import Lightbox from "@/components/Lightbox";
import { Dialog } from "@/components/ui/Dialog";
import { renderEmojis } from "@/lib/emoji";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatTime(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function ItemContent({ item }: { item: MergedMessageItem }) {
  const [lightbox, setLightbox] = useState(false);
  const att = item.attachments[0];

  if (item.type === "image" && att) {
    return (
      <>
        <button onClick={() => setLightbox(true)} className="block cursor-zoom-in">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={att.url} alt={att.fileName} className="max-w-56 max-h-56 rounded-lg object-cover" loading="lazy" />
        </button>
        {lightbox && <Lightbox url={att.url} name={att.fileName} onClose={() => setLightbox(false)} />}
      </>
    );
  }

  if (item.type === "audio" && att) {
    return <audio controls src={att.url} className="h-8 max-w-56" />;
  }

  if (item.type === "video" && att) {
    return <video controls preload="metadata" src={att.url} className="max-w-56 max-h-56 rounded-lg bg-black" />;
  }

  if (item.type === "file" && att) {
    return (
      <a href={att.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 hover:underline">
        <span className="text-lg">📄</span>
        <span>
          <span className="block max-w-48 truncate text-sm">{att.fileName}</span>
          <span className="text-xs opacity-70">{formatSize(att.size)}</span>
        </span>
      </a>
    );
  }

  return <p className="whitespace-pre-wrap break-words">{renderEmojis(item.content)}</p>;
}

export default function MergedMessagesDialog({
  content,
  onClose,
}: {
  content: string;
  onClose: () => void;
}) {
  const data = useMemo<MergedContent | null>(() => {
    try {
      return JSON.parse(content) as MergedContent;
    } catch {
      return null;
    }
  }, [content]);

  if (!data) return null;

  return createPortal(
    <Dialog open onClose={onClose} title={data.title} width="lg">
      <div className="flex flex-col gap-4">
        {data.messages.map((item, i) => (
          <div key={i} className="flex gap-3">
            <Avatar name={item.senderName} avatarUrl={item.senderAvatarUrl} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{item.senderName}</span>
                <span className="text-xs text-zinc-400 dark:text-zinc-500">{formatTime(item.createdAt)}</span>
              </div>
              <div className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">
                <ItemContent item={item} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </Dialog>,
    document.body
  );
}
