"use client";

/**
 * Captures `beforeinstallprompt` as early as possible (imported once from the
 * root layout) so the install prompt is available to any component later.
 * Ported from The Factory agent PWA.
 */

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

let capturedPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    capturedPrompt = event as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener("appinstalled", () => {
    capturedPrompt = null;
    installed = true;
    notify();
  });
}

export function getCapturedInstallPrompt(): BeforeInstallPromptEvent | null {
  return capturedPrompt;
}

export function wasInstalledThisSession(): boolean {
  return installed;
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function clearCapturedInstallPrompt(): void {
  capturedPrompt = null;
  notify();
}
