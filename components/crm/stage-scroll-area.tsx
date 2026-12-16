"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

type StageScrollAreaProps = {
  /** Stage colour; the thumb is a faint tint of it. */
  color: string;
  className?: string;
  children: ReactNode;
  "data-testid"?: string;
};

const MIN_THUMB = 28;

/**
 * Scrolls like a normal list (wheel, trackpad, touch, keyboard) but has no
 * native scrollbar, so it takes no width and the cards stay centred. A 3px
 * thumb in the stage colour floats in the column's side padding; it fades in
 * only while the pointer is over the column or the list is moving, and can be
 * dragged.
 */
export function StageScrollArea({ color, className = "", children, ...rest }: StageScrollAreaProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ top: number; height: number } | null>(null);
  const [active, setActive] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const drag = useRef<{ startY: number; startScroll: number } | null>(null);

  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const { scrollHeight, clientHeight, scrollTop } = el;
    if (scrollHeight <= clientHeight + 1) {
      setThumb(null);
      return;
    }
    const height = Math.max(MIN_THUMB, (clientHeight / scrollHeight) * clientHeight);
    const top = (scrollTop / (scrollHeight - clientHeight)) * (clientHeight - height);
    setThumb({ top, height });
  }, []);

  const flash = useCallback(() => {
    setActive(true);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setActive(false), 900);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // Cards added (load more, moves) change the content height, not the box.
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
      clearTimeout(idleTimer.current);
    };
  }, [measure]);

  const onThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startY: e.clientY, startScroll: el.scrollTop };
  };

  const onThumbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el || !drag.current || !thumb) return;
    const track = el.clientHeight - thumb.height;
    if (track <= 0) return;
    const ratio = (el.scrollHeight - el.clientHeight) / track;
    el.scrollTop = drag.current.startScroll + (e.clientY - drag.current.startY) * ratio;
  };

  const endDrag = () => {
    drag.current = null;
  };

  return (
    <div className="group/stage relative">
      <div
        ref={scrollRef}
        onScroll={() => {
          measure();
          flash();
        }}
        className={`no-scrollbar overflow-y-auto overscroll-contain ${className}`}
        {...rest}
      >
        {children}
      </div>

      {thumb && (
        <div
          aria-hidden="true"
          data-testid={rest["data-testid"] ? `${rest["data-testid"]}-thumb` : undefined}
          onPointerDown={onThumbPointerDown}
          onPointerMove={onThumbPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className={`absolute -right-[3.5px] w-[3px] rounded-full cursor-grab active:cursor-grabbing transition-opacity duration-300 ${
            active ? "opacity-60" : "opacity-0 group-hover/stage:opacity-45 hover:!opacity-80"
          }`}
          style={{ top: thumb.top, height: thumb.height, backgroundColor: color }}
        />
      )}
    </div>
  );
}
