"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import { emojiUrl, hasEmojiChar, splitEmojis, textToHtml, EMOJI_IMG_CLASS } from "@/lib/emoji";
import { cn } from "@/lib/utils";

export type EmojiEditableHandle = {
  insertEmoji: (emoji: string, unified: string) => void;
  replaceMention: (name: string) => void;
  focus: () => void;
};

type DomRead = { text: string; caret: number | null };

function measure(node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) return (node.nodeValue ?? "").length;
  if (!(node instanceof HTMLElement)) return 0;
  if (node.tagName === "BR") return 1;
  if (node.tagName === "IMG") return (node.dataset.emoji ?? "").length;
  let n = node.tagName === "DIV" || node.tagName === "P" ? 1 : 0;
  node.childNodes.forEach((c) => {
    n += measure(c);
  });
  return n;
}

function readDom(root: HTMLElement): DomRead {
  const sel = window.getSelection();
  let anchorNode: Node | null = null;
  let anchorOff = 0;
  if (sel && sel.rangeCount > 0) {
    const r = sel.getRangeAt(0);
    if (root.contains(r.startContainer)) {
      anchorNode = r.startContainer;
      anchorOff = r.startOffset;
    }
  }
  let text = "";
  let caret: number | null = null;
  let firstBlock = true;

  function visit(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const v = node.nodeValue ?? "";
      if (anchorNode === node) caret = text.length + Math.min(anchorOff, v.length);
      text += v;
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (anchorNode === node) {
      let extra = 0;
      Array.from(node.childNodes)
        .slice(0, anchorOff)
        .forEach((c) => {
          extra += measure(c);
        });
      caret = text.length + extra;
    }
    if (node.tagName === "BR") {
      text += "\n";
      return;
    }
    if (node.tagName === "IMG") {
      text += node.dataset.emoji ?? "";
      return;
    }
    if (node.tagName === "DIV" || node.tagName === "P") {
      if (firstBlock) firstBlock = false;
      else text += "\n";
      if (node.childNodes.length === 1 && (node.firstChild as HTMLElement | null)?.tagName === "BR") return;
    }
    node.childNodes.forEach(visit);
  }
  root.childNodes.forEach(visit);
  return { text, caret };
}

function setCaretOffset(root: HTMLElement, offset: number) {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  let pos = 0;
  let placed = false;

  function walk(node: Node): boolean {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = (node.nodeValue ?? "").length;
      if (offset <= pos + len) {
        range.setStart(node, offset - pos);
        range.collapse(true);
        return true;
      }
      pos += len;
      return false;
    }
    if (node instanceof HTMLElement) {
      if (node.tagName === "IMG") {
        const len = (node.dataset.emoji ?? "").length || 1;
        if (offset <= pos + len) {
          const parent = node.parentNode ?? root;
          const idx = Array.prototype.indexOf.call(parent.childNodes, node);
          range.setStart(parent, offset === pos ? idx : idx + 1);
          range.collapse(true);
          return true;
        }
        pos += len;
        return false;
      }
      if (node.tagName === "BR") {
        pos += 1;
        return false;
      }
    }
    for (const c of Array.from(node.childNodes)) {
      if (walk(c)) return true;
    }
    return false;
  }

  for (const c of Array.from(root.childNodes)) {
    if (walk(c)) {
      placed = true;
      break;
    }
  }
  if (!placed) {
    range.selectNodeContents(root);
    range.collapse(false);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

function needsRebuild(root: HTMLElement): boolean {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ALL);
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (hasEmojiChar(node.nodeValue ?? "")) return true;
    } else if (node instanceof HTMLElement && node.tagName !== "IMG") {
      return true;
    }
    node = walker.nextNode();
  }
  return false;
}

const EmojiEditable = forwardRef<
  EmojiEditableHandle,
  {
    value: string;
    onChange: (text: string, uptoCaret: string) => void;
    onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
    placeholder?: string;
    height?: number | null;
    minHeight?: number;
    maxHeight?: number;
    autoFocus?: boolean;
    className?: string;
  }
>(function EmojiEditable(
  { value, onChange, onKeyDown, placeholder, height, minHeight, maxHeight, autoFocus, className },
  ref
) {
  const rootRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);
  const lastNotified = useRef<string | null>(null);
  const savedRange = useRef<Range | null>(null);

  const notify = useCallback(
    (text: string, caret: number | null) => {
      lastNotified.current = text;
      onChange(text, caret == null ? text : text.slice(0, caret));
    },
    [onChange]
  );

  const syncFromDom = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const { text, caret } = readDom(root);
    if (text === "") {
      if (root.innerHTML !== "") root.innerHTML = "";
    } else if (needsRebuild(root)) {
      root.innerHTML = textToHtml(text);
      setCaretOffset(root, caret ?? text.length);
    }
    notify(text, caret);
  }, [notify]);

  useEffect(() => {
    function onSelChange() {
      const sel = window.getSelection();
      const root = rootRef.current;
      if (!root || !sel || sel.rangeCount === 0) return;
      const r = sel.getRangeAt(0);
      if (root.contains(r.startContainer)) savedRange.current = r.cloneRange();
    }
    document.addEventListener("selectionchange", onSelChange);
    return () => document.removeEventListener("selectionchange", onSelChange);
  }, []);

  useEffect(() => {
    if (value === lastNotified.current) return;
    lastNotified.current = value;
    const root = rootRef.current;
    if (root) root.innerHTML = textToHtml(value);
  }, [value]);

  useEffect(() => {
    if (!autoFocus || !rootRef.current) return;
    rootRef.current.focus();
    setCaretOffset(rootRef.current, (lastNotified.current ?? "").length);
  }, [autoFocus]);

  function currentRange(): Range {
    const root = rootRef.current!;
    const sel = window.getSelection()!;
    let range = savedRange.current;
    if (!range || !root.contains(range.startContainer)) {
      range = document.createRange();
      range.selectNodeContents(root);
      range.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(range);
    return range;
  }

  function insertFragmentAtCaret(build: () => { frag: DocumentFragment; last: Node | null }) {
    const root = rootRef.current;
    if (!root) return;
    root.focus();
    const sel = window.getSelection();
    if (!sel) return;
    const range = currentRange();
    range.deleteContents();
    const { frag, last } = build();
    range.insertNode(frag);
    if (last) {
      range.setStartAfter(last);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    savedRange.current = range.cloneRange();
    syncFromDom();
  }

  function insertTextAtCaret(text: string) {
    insertFragmentAtCaret(() => {
      const frag = document.createDocumentFragment();
      let last: Node | null = null;
      for (const p of splitEmojis(text)) {
        if (p.kind === "emoji" && p.unified) {
          const img = document.createElement("img");
          img.src = emojiUrl(p.unified);
          img.alt = p.value;
          img.dataset.emoji = p.value;
          img.draggable = false;
          img.className = EMOJI_IMG_CLASS;
          frag.appendChild(img);
          last = img;
        } else {
          const tn = document.createTextNode(p.value);
          frag.appendChild(tn);
          last = tn;
        }
      }
      return { frag, last };
    });
  }

  useImperativeHandle(ref, () => ({
    insertEmoji(emoji: string, unified: string) {
      insertFragmentAtCaret(() => {
        const frag = document.createDocumentFragment();
        const img = document.createElement("img");
        img.src = emojiUrl(unified);
        img.alt = emoji;
        img.dataset.emoji = emoji;
        img.draggable = false;
        img.className = EMOJI_IMG_CLASS;
        frag.appendChild(img);
        return { frag, last: img };
      });
    },
    replaceMention(name: string) {
      const root = rootRef.current;
      if (!root) return;
      const { text, caret } = readDom(root);
      const c = caret ?? text.length;
      const before = text.slice(0, c).replace(/@[^\s@]{0,20}$/, `@${name} `);
      const next = before + text.slice(c);
      root.innerHTML = textToHtml(next);
      root.focus();
      setCaretOffset(root, before.length);
      notify(next, before.length);
    },
    focus() {
      rootRef.current?.focus();
    },
  }));

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    if (e.key === "Enter" && e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      insertTextAtCaret("\n");
    }
  }

  return (
    <div
      ref={rootRef}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      data-placeholder={placeholder}
      onInput={() => {
        if (!composingRef.current) syncFromDom();
      }}
      onCompositionStart={() => {
        composingRef.current = true;
      }}
      onCompositionEnd={() => {
        composingRef.current = false;
        syncFromDom();
      }}
      onPaste={(e) => {
        e.preventDefault();
        const text = e.clipboardData.getData("text/plain");
        if (text) insertTextAtCaret(text);
      }}
      onKeyDown={handleKeyDown}
      style={{
        height: height ?? undefined,
        minHeight: height == null ? (minHeight ?? 66) : undefined,
        maxHeight: height == null ? (maxHeight ?? 128) : undefined,
        overflowY: "auto",
      }}
      className={cn(
        "w-full whitespace-pre-wrap break-words bg-transparent px-1 py-1 text-sm text-zinc-900 outline-none",
        "empty:before:text-zinc-400 empty:before:content-[attr(data-placeholder)] dark:text-zinc-100 dark:empty:before:text-zinc-500",
        className
      )}
    />
  );
});

export default EmojiEditable;
