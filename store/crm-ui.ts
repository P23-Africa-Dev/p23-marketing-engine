"use client";

import { create } from "zustand";

export type ComposerTab = "note" | "call" | "email" | "follow_up";

interface CrmUiState {
  selectedLeadIds: string[];
  composerTabIntent: ComposerTab | null;
  composerFocusNonce: number;
  setSelectedLeadIds: (ids: string[]) => void;
  toggleLeadSelection: (id: string) => void;
  clearLeadSelection: () => void;
  requestComposerFocus: (tab: ComposerTab) => void;
  clearComposerIntent: () => void;
}

export const useCrmUiStore = create<CrmUiState>((set) => ({
  selectedLeadIds: [],
  composerTabIntent: null,
  composerFocusNonce: 0,
  setSelectedLeadIds: (ids) => set({ selectedLeadIds: ids }),
  toggleLeadSelection: (id) =>
    set((state) => {
      const exists = state.selectedLeadIds.includes(id);
      return {
        selectedLeadIds: exists
          ? state.selectedLeadIds.filter((item) => item !== id)
          : [...state.selectedLeadIds, id],
      };
    }),
  clearLeadSelection: () => set({ selectedLeadIds: [] }),
  requestComposerFocus: (tab) =>
    set((state) => ({
      composerTabIntent: tab,
      composerFocusNonce: state.composerFocusNonce + 1,
    })),
  clearComposerIntent: () => set({ composerTabIntent: null }),
}));
