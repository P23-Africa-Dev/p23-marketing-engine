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
        <div className="inline-flex max-w-full items-center gap-2 self-start rounded-lg bg-gray-100 px-2.5 py-1 text-[12px] text-gray-700">
          <Paperclip size={12} />
          <span className="truncate max-w-[220px]">{file.name}</span>
          <button type="button" aria-label="Remove attachment" onClick={() => setFile(null)} className="cursor-pointer text-gray-500 hover:text-gray-800">
            <X size={12} />
          </button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <button
          type="button"
          aria-label="Attach a file"
          onClick={() => fileRef.current?.click()}
          className="mb-1 rounded-full p-2 text-gray-500 hover:bg-gray-100 hover:text-[#022228] cursor-pointer"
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
          className="max-h-32 min-h-[38px] flex-1 resize-none rounded-2xl border border-gray-200 px-3.5 py-2 text-[13px] focus:border-[#16A34A] focus:outline-none"
        />
        <button
          type="button"
          aria-label="Send"
          onClick={() => void submit()}
          disabled={sending || (!text.trim() && !file)}
          className="mb-0.5 rounded-full bg-[#16A34A] p-2.5 text-white hover:bg-[#128C3E] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
        </button>
      </div>
    </div>
  );
}
