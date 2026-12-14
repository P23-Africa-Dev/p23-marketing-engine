"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DiscardChangesModal } from "@/components/mobile/discard-changes-modal";

const CONFIRM_KEYWORDS =
  /\b(are you sure|cannot be undone|can't be undone|confirm|delete|sign out|log out|logout|suspend|remove|discard)\b/i;

const FORM_FIELD_SELECTOR = "input:not([type='hidden']):not([type='submit']):not([type='button']), textarea, select";

/** Find the modal overlay root (`fixed` + `inset-0` covering the viewport) containing `el`. */
function findModalOverlay(el: Element | null): HTMLElement | null {
  let node: HTMLElement | null = el instanceof HTMLElement ? el : el?.parentElement ?? null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.dataset.pwaSheet === "true" || node.dataset.pwaGuardModal === "true") {
      return null;
    }
    const style = window.getComputedStyle(node);
    if (style.position === "fixed") {
      const rect = node.getBoundingClientRect();
      const coversViewport = rect.width >= window.innerWidth * 0.9 && rect.height >= window.innerHeight * 0.9;
      if (coversViewport) {
        // Walk up if parent is also a full-screen fixed modal container
        let outer = node;
        let parent = outer.parentElement;
        while (parent && parent !== document.body && parent !== document.documentElement) {
          if (parent.dataset.pwaSheet === "true" || parent.dataset.pwaGuardModal === "true") {
            return null;
          }
          const ps = window.getComputedStyle(parent);
          if (ps.position === "fixed") {
            const pr = parent.getBoundingClientRect();
            if (pr.width >= window.innerWidth * 0.9 && pr.height >= window.innerHeight * 0.9) {
              outer = parent;
            }
          }
          parent = parent.parentElement;
        }
        return outer;
      }
    }
    node = node.parentElement;
  }
  return null;
}

/** Find the modal dialog card element inside an overlay so we can distinguish backdrop clicks from card clicks. */
function findDialogCard(overlay: HTMLElement): HTMLElement | null {
  const explicit = overlay.querySelector<HTMLElement>("[role='dialog'], [role='alertdialog']");
  if (explicit && explicit !== overlay) return explicit;

  // Otherwise pick the non-backdrop child with content (usually z-10 or relative/rounded card)
  const children = Array.from(overlay.children).filter((c): c is HTMLElement => c instanceof HTMLElement);
  for (let i = children.length - 1; i >= 0; i--) {
    const child = children[i];
    const text = child.textContent?.trim() ?? "";
    const hasInteractive = child.querySelector("button, input, textarea, select, form") !== null;
    if (text.length > 0 || hasInteractive) {
      return child;
    }
  }
  return null;
}

/** Determine whether a click target is on the modal backdrop (outside the dialog card). */
function isBackdropClick(overlay: HTMLElement, target: Element): boolean {
  if (target === overlay) return true;
  const card = findDialogCard(overlay);
  if (!card) return false;
  if (card.contains(target)) return false;
  // Target is inside overlay but outside the dialog card (e.g. dedicated backdrop div)
  return overlay.contains(target);
}

/** Determine whether an overlay represents a confirmation dialog. */
function isConfirmationOverlay(overlay: HTMLElement): boolean {
  if (
    overlay.dataset.pwaModal === "confirm" ||
    overlay.getAttribute("role") === "alertdialog" ||
    overlay.querySelector("[data-pwa-modal='confirm'], [role='alertdialog']") !== null
  ) {
    return true;
  }

  // Heuristic fallback for confirmation dialogs without explicit attributes:
  // no editable form inputs, short text with confirmation keywords, and >= 2 buttons (e.g. Cancel + Confirm).
  const card = findDialogCard(overlay) ?? overlay;
  const hasFields = card.querySelector(FORM_FIELD_SELECTOR) !== null;
  if (hasFields) return false;

  const buttons = card.querySelectorAll("button");
  if (buttons.length < 2 || buttons.length > 4) return false;

  const text = (card.textContent ?? "").slice(0, 600);
  return CONFIRM_KEYWORDS.test(text);
}

/** Check whether an overlay currently contains a form / editable inputs. */
function isFormOverlay(overlay: HTMLElement): boolean {
  if (overlay.dataset.pwaModal === "form") return true;
  return overlay.querySelector(`form, ${FORM_FIELD_SELECTOR}`) !== null;
}

/** Shake the dialog card briefly to signal that backdrop dismissal is locked. */
function shakeCard(overlay: HTMLElement) {
  const card = findDialogCard(overlay) ?? overlay;
  card.classList.remove("p23-modal-shake");
  // Force reflow so rapid repeated taps replay the animation
  void card.offsetWidth;
  card.classList.add("p23-modal-shake");
  window.setTimeout(() => card.classList.remove("p23-modal-shake"), 340);
}

/** Find the topmost currently open modal overlay in the document (excluding BottomSheet & our own guard modal). */
function findTopmostModalOverlay(): HTMLElement | null {
  const candidates = Array.from(document.querySelectorAll<HTMLElement>("div.fixed, [role='dialog'], [role='alertdialog']"));
  let best: { el: HTMLElement; z: number } | null = null;

  for (const candidate of candidates) {
    const overlay = findModalOverlay(candidate);
    if (!overlay) continue;
    const style = window.getComputedStyle(overlay);
    if (style.display === "none" || style.visibility === "hidden" || style.pointerEvents === "none") continue;
    const z = Number.parseInt(style.zIndex || "0", 10) || 0;
    if (z < 40) continue;
    if (!best || z >= best.z) {
      best = { el: overlay, z };
    }
  }
  return best?.el ?? null;
}

/**
 * Global PWA modal guard (mounted once in MobileShell, never active on desktop/web):
 * 1. Confirmation modals cannot be closed by clicking outside or pressing Escape —
 *    the user must explicitly tap Cancel or Confirm.
 * 2. Form modals that have unsaved edits intercept outside clicks / Escape and
 *    prompt the user with a DiscardChangesModal before closing.
 * 3. Clean (unedited) form modals still close normally on outside click.
 */
export function PwaModalGuard() {
  const dirtyOverlaysRef = useRef(new WeakSet<Element>());
  const bypassRef = useRef(false);
  const pendingDismissRef = useRef<(() => void) | null>(null);
  const pendingOverlayRef = useRef<HTMLElement | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);

  const handleKeepEditing = useCallback(() => {
    setDiscardOpen(false);
    pendingDismissRef.current = null;
    pendingOverlayRef.current = null;
  }, []);

  const handleDiscard = useCallback(() => {
    const overlay = pendingOverlayRef.current;
    const dismiss = pendingDismissRef.current;
    if (overlay) {
      dirtyOverlaysRef.current.delete(overlay);
    }
    setDiscardOpen(false);
    pendingDismissRef.current = null;
    pendingOverlayRef.current = null;

    if (dismiss) {
      bypassRef.current = true;
      window.requestAnimationFrame(() => {
        try {
          dismiss();
        } finally {
          window.setTimeout(() => {
            bypassRef.current = false;
          }, 50);
        }
      });
    }
  }, []);

  useEffect(() => {
    function markDirty(event: Event) {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!target.matches(FORM_FIELD_SELECTOR)) return;
      const overlay = findModalOverlay(target);
      if (!overlay) return;
      dirtyOverlaysRef.current.add(overlay);
    }

    function onClickCapture(event: MouseEvent) {
      if (bypassRef.current) return;
      const target = event.target;
      if (!(target instanceof Element)) return;

      const overlay = findModalOverlay(target);
      if (!overlay) return;
      if (!isBackdropClick(overlay, target)) return;

      // 1. Confirmation modal: never allow backdrop dismissal
      if (isConfirmationOverlay(overlay)) {
        event.stopPropagation();
        event.preventDefault();
        shakeCard(overlay);
        return;
      }

      // 2. Dirty form modal: ask before discarding changes
      if (isFormOverlay(overlay) && dirtyOverlaysRef.current.has(overlay)) {
        event.stopPropagation();
        event.preventDefault();
        pendingOverlayRef.current = overlay;
        pendingDismissRef.current = () => {
          if (target instanceof HTMLElement && document.contains(target)) {
            target.click();
          }
        };
        setDiscardOpen(true);
      }
    }

    function onKeyDownCapture(event: KeyboardEvent) {
      if (event.key !== "Escape" || bypassRef.current) return;
      const overlay = findTopmostModalOverlay();
      if (!overlay) return;

      if (isConfirmationOverlay(overlay)) {
        event.stopPropagation();
        event.preventDefault();
        shakeCard(overlay);
        return;
      }

      if (isFormOverlay(overlay) && dirtyOverlaysRef.current.has(overlay)) {
        event.stopPropagation();
        event.preventDefault();
        pendingOverlayRef.current = overlay;
        pendingDismissRef.current = () => {
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        };
        setDiscardOpen(true);
      }
    }

    // Drag-down-to-close gesture on the top handle/header zone of any non-BottomSheet,
    // non-confirmation modal in the PWA (respects the dirty-form guard!).
    let dragState: {
      overlay: HTMLElement;
      card: HTMLElement;
      startY: number;
      currentDy: number;
      active: boolean;
    } | null = null;

    function onPointerDown(event: PointerEvent) {
      if (event.button !== 0 || bypassRef.current) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      // Don't hijack taps on buttons, inputs, links, or selects
      if (target.closest("button, a, input, textarea, select, label")) return;

      const overlay = findModalOverlay(target);
      if (!overlay || isConfirmationOverlay(overlay)) return;

      const card = findDialogCard(overlay);
      if (!card || !card.contains(target)) return;

      // Only initiate swipe-down from the top 84px handle/header zone (or when scrolled to top)
      const rect = card.getBoundingClientRect();
      const inTopZone = event.clientY - rect.top <= 84;
      if (!inTopZone || card.scrollTop > 2) return;

      dragState = { overlay, card, startY: event.clientY, currentDy: 0, active: false };
    }

    function onPointerMove(event: PointerEvent) {
      if (!dragState) return;
      const dy = event.clientY - dragState.startY;
      if (dy <= 6 && !dragState.active) return;
      dragState.active = true;
      dragState.currentDy = Math.max(0, dy);
      dragState.card.style.transition = "none";
      dragState.card.style.transform = `translateY(${dragState.currentDy}px)`;
    }

    function dismissOverlay(overlay: HTMLElement) {
      // Try clicking the backdrop or close button, or dispatching Escape
      const backdrop = overlay.querySelector<HTMLElement>(":scope > div.fixed") ?? overlay;
      const closeBtn = overlay.querySelector<HTMLElement>("button[aria-label*='Close' i], button[aria-label*='close' i]");

      const runDismiss = () => {
        if (closeBtn && document.contains(closeBtn)) {
          closeBtn.click();
        } else if (backdrop && document.contains(backdrop)) {
          backdrop.click();
        } else {
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        }
      };

      if (isFormOverlay(overlay) && dirtyOverlaysRef.current.has(overlay)) {
        pendingOverlayRef.current = overlay;
        pendingDismissRef.current = runDismiss;
        setDiscardOpen(true);
        return;
      }

      bypassRef.current = true;
      try {
        runDismiss();
      } finally {
        window.setTimeout(() => {
          bypassRef.current = false;
        }, 50);
      }
    }

    function endDrag() {
      if (!dragState) return;
      const { overlay, card, currentDy, active } = dragState;
      dragState = null;
      if (!active) return;

      if (currentDy > 95) {
        card.style.transition = "transform 160ms ease-out";
        card.style.transform = "translateY(0)";
        window.setTimeout(() => {
          card.style.transition = "";
          card.style.transform = "";
        }, 180);
        dismissOverlay(overlay);
      } else {
        card.style.transition = "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";
        card.style.transform = "translateY(0)";
        window.setTimeout(() => {
          card.style.transition = "";
          card.style.transform = "";
        }, 220);
      }
    }

    document.addEventListener("input", markDirty, true);
    document.addEventListener("change", markDirty, true);
    document.addEventListener("click", onClickCapture, true);
    window.addEventListener("keydown", onKeyDownCapture, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);

    return () => {
      document.removeEventListener("input", markDirty, true);
      document.removeEventListener("change", markDirty, true);
      document.removeEventListener("click", onClickCapture, true);
      window.removeEventListener("keydown", onKeyDownCapture, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
    };
  }, []);

  return (
    <DiscardChangesModal
      open={discardOpen}
      onKeepEditing={handleKeepEditing}
      onDiscard={handleDiscard}
    />
  );
}
