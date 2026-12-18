"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  clearCapturedInstallPrompt,
  getCapturedInstallPrompt,
  subscribeInstallPrompt,
  wasInstalledThisSession,
} from "@/lib/pwa/install-prompt-store";
import { isIosDevice } from "@/lib/pwa/device";
import { isStandaloneMode } from "@/lib/pwa/standalone";

/**
 * Install state for the P23 PWA.
 * - `canPrompt`: the browser offered a native install prompt (Android/Chrome/Edge/Samsung).
 * - `needsIosInstructions`: iOS Safari, where install is manual (Share → Add to Home Screen).
 * - `isInstalled`: running as the installed app, or installed during this session.
 */
export function usePwaInstall() {
  const prompt = useSyncExternalStore(
    subscribeInstallPrompt,
    getCapturedInstallPrompt,
    () => null,
  );
  const installedNow = useSyncExternalStore(
    subscribeInstallPrompt,
    wasInstalledThisSession,
    () => false,
  );

  const [env, setEnv] = useState({ standalone: false, ios: false, ready: false });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only install state after mount
    setEnv({ standalone: isStandaloneMode(), ios: isIosDevice(), ready: true });
  }, []);

  const promptInstall = useCallback(async (): Promise<boolean> => {
    const event = getCapturedInstallPrompt();
    if (!event) return false;
    try {
      await event.prompt();
      const { outcome } = await event.userChoice;
      return outcome === "accepted";
    } catch {
      return false;
    } finally {
      clearCapturedInstallPrompt();
    }
  }, []);

  const isInstalled = env.standalone || installedNow;

  return {
    ready: env.ready,
    isInstalled,
    isIos: env.ios,
    canPrompt: Boolean(prompt) && !isInstalled,
    needsIosInstructions: env.ios && !isInstalled,
    promptInstall,
  };
}
