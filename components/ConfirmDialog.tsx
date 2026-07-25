"use client";

import { useEffect, useState } from "react";
import Button from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";

type ConfirmOptions = {
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
};

type PendingConfirm = ConfirmOptions & { resolve: (v: boolean) => void };

const listeners = new Set<(p: PendingConfirm) => void>();

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const pending: PendingConfirm = { ...options, resolve };
    listeners.forEach((l) => l(pending));
  });
}

export function ConfirmHost() {
  const [current, setCurrent] = useState<PendingConfirm | null>(null);

  useEffect(() => {
    const listener = (p: PendingConfirm) => {
      setCurrent((prev) => {
        prev?.resolve(false);
        return p;
      });
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  function close(v: boolean) {
    current?.resolve(v);
    setCurrent(null);
  }

  return (
    <Dialog
      open={!!current}
      onClose={() => close(false)}
      title={current?.title ?? ""}
      width="sm"
      zIndex={100}
    >
      {current?.description && (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">{current.description}</p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => close(false)}>
          {current?.cancelText ?? "取消"}
        </Button>
        <Button variant={current?.danger ? "danger" : "primary"} autoFocus onClick={() => close(true)}>
          {current?.confirmText ?? "确定"}
        </Button>
      </div>
    </Dialog>
  );
}
