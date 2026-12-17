"use client";

import { useRef, useState } from "react";
import { Loader2, Paperclip, Send, X } from "lucide-react";

const ACCEPT =
  "image/jpeg,image/png,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt";

/** Free-form reply box (only shown while the 24-hour window is open). */
export function WhatsAppComposer({
  sending,
  onSendText,
  onSendFile,
}: {
  sending?: boolean;
  onSendText: (body: string) => Promise<unknown> | void;
  onSendFile: (file: File, caption: string) => Promise<unknown> | void;
}) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const canSend = !sending && (Boolean(text.trim()) || Boolean(file));

  async function submit() {
    if (sending) return;
    try {
      if (file) {
        await onSendFile(file, text.trim());
        setFile(null);
        setText("");
        return;
      }
      if (!text.trim()) return;
      await onSendText(text.trim());
      setText("");
    } catch {
      // The caller already showed the error; keep the draft so it can be retried.
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      {file && (
        <div className="inline-flex max-w-full items-center gap-2 self-start rounded-full border border-[#2ae9c9]/45 bg-[#e6fbf7] px-3 py-1 text-[12px] font-medium text-[#0b6b5c]">
          <Paperclip size={12} />
          <span className="truncate max-w-[220px]">{file.name}</span>
          <button
            type="button"
            aria-label="Remove attachment"
            onClick={() => setFile(null)}
            className="cursor-pointer rounded-full p-0.5 text-[#0b6b5c] hover:bg-black/10"
          >
            <X size={12} />
          </button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <button
          type="button"
          aria-label="Attach a file"
          onClick={() => fileRef.current?.click()}
          className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#09232d]/12 bg-[#f4f7f8] text-[#475569] hover:border-[#0d9488]/40 hover:bg-[#e6fbf7] hover:text-[#0b6b5c] active:scale-95 transition-all cursor-pointer"
        >
          <Paperclip size={16} />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          rows={1}
          maxLength={4096}
          placeholder={file ? "Add a caption (optional)" : "Type a message"}
          aria-label="WhatsApp message"
          className="max-h-28 min-h-[40px] flex-1 resize-none rounded-2xl border border-[#09232d]/12 bg-[#f4f7f8] px-4 py-2.5 text-[13px] text-[#09232d] placeholder:text-[#64748b] transition-all focus:border-[#0d9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2ae9c9]/30"
        />
        <button
          type="button"
          aria-label="Send"
          onClick={() => void submit()}
          disabled={!canSend}
          className={`mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-all active:scale-95 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
            canSend
              ? "bg-[#16a34a] text-white shadow-[0_6px_14px_-4px_rgba(22,163,74,0.55)] hover:bg-[#128C3E]"
              : "bg-slate-200 text-slate-500"
          }`}
        >
          {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
        </button>
      </div>
    </div>
  );
}
