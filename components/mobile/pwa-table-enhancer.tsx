"use client";

import { useEffect } from "react";

const GRID_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg>`;
const LIST_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" x2="21" y1="6" y2="6"/><line x1="8" x2="21" y1="12" y2="12"/><line x1="8" x2="21" y1="18" y2="18"/><line x1="3" x2="3.01" y1="6" y2="6"/><line x1="3" x2="3.01" y1="12" y2="12"/><line x1="3" x2="3.01" y1="18" y2="18"/></svg>`;

function getTableHeaders(table: HTMLTableElement): string[] {
  const headerRow = table.querySelector("thead tr");
  if (!headerRow) return [];
  return Array.from(headerRow.children).map((cell) => (cell.textContent ?? "").replace(/\s+/g, " ").trim());
}

function labelTableCells(table: HTMLTableElement) {
  const headers = getTableHeaders(table);
  if (headers.length === 0) return;
  const rows = table.querySelectorAll<HTMLTableRowElement>("tbody > tr");
  rows.forEach((row) => {
    const cells = Array.from(row.children).filter((c): c is HTMLTableCellElement => c.tagName === "TD");
    // Full-width empty state row
    if (cells.length === 1 && cells[0].hasAttribute("colspan")) {
      row.dataset.pwaEmptyRow = "true";
      return;
    }
    delete row.dataset.pwaEmptyRow;
    cells.forEach((cell, idx) => {
      const label = headers[idx] ?? "";
      if (cell.dataset.pwaLabel !== label) {
        cell.dataset.pwaLabel = label;
      }
    });
  });
}

function findToolbarHost(table: HTMLTableElement): HTMLElement {
  const parent = table.parentElement;
  if (!parent) return table;
  const style = window.getComputedStyle(parent);
  if (style.overflowX === "auto" || style.overflowX === "scroll") {
    return parent;
  }
  return table;
}

function syncToolbarState(toolbar: HTMLElement, mode: "grid" | "list") {
  const gridBtn = toolbar.querySelector<HTMLButtonElement>("[data-mode='grid']");
  const listBtn = toolbar.querySelector<HTMLButtonElement>("[data-mode='list']");
  if (gridBtn) {
    gridBtn.setAttribute("aria-pressed", String(mode === "grid"));
    gridBtn.dataset.active = mode === "grid" ? "true" : "false";
  }
  if (listBtn) {
    listBtn.setAttribute("aria-pressed", String(mode === "list"));
    listBtn.dataset.active = mode === "list" ? "true" : "false";
  }
}

function attachToolbar(table: HTMLTableElement) {
  const host = findToolbarHost(table);
  const prev = host.previousElementSibling;
  if (prev instanceof HTMLElement && prev.dataset.pwaTableToolbar === "true") {
    syncToolbarState(prev, (table.dataset.pwaTableMode as "grid" | "list") || "grid");
    return;
  }

  const toolbar = document.createElement("div");
  toolbar.dataset.pwaTableToolbar = "true";
  toolbar.className = "p23-pwa-table-toolbar";

  const label = document.createElement("span");
  label.className = "p23-pwa-table-toolbar-label";
  label.textContent = "View";

  const group = document.createElement("div");
  group.className = "p23-pwa-table-toggle";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Table layout");

  const makeBtn = (mode: "grid" | "list", text: string, svg: string) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.mode = mode;
    btn.className = "p23-pwa-table-toggle-btn";
    btn.innerHTML = `${svg}<span>${text}</span>`;
    btn.addEventListener("click", () => {
      table.dataset.pwaTableMode = mode;
      syncToolbarState(toolbar, mode);
    });
    return btn;
  };

  group.appendChild(makeBtn("grid", "Grid", GRID_ICON_SVG));
  group.appendChild(makeBtn("list", "List", LIST_ICON_SVG));

  toolbar.appendChild(label);
  toolbar.appendChild(group);

  host.parentElement?.insertBefore(toolbar, host);
  syncToolbarState(toolbar, (table.dataset.pwaTableMode as "grid" | "list") || "grid");
}

function enhanceTables(root: HTMLElement) {
  const tables = root.querySelectorAll<HTMLTableElement>("table");
  tables.forEach((table) => {
    if (table.dataset.pwaTableCustom === "true") return;
    if (!table.querySelector("thead") || !table.querySelector("tbody")) return;
    // Skip hidden desktop-only tables (e.g. inside `hidden md:block`)
    if (window.getComputedStyle(table).display === "none" || table.closest(".hidden")) return;

    if (table.dataset.pwaTable !== "true") {
      table.dataset.pwaTable = "true";
      if (!table.dataset.pwaTableMode) {
        table.dataset.pwaTableMode = "grid";
      }
    }

    labelTableCells(table);
    attachToolbar(table);
  });
}

/**
 * Global PWA table enhancer (mounted once inside MobileShell, never active on desktop/web):
 * Converts tables rendered inside the PWA to a 2-column card Grid view by default,
 * and injects a Grid / List toggle bar above each table while keeping all React rows,
 * buttons, and click handlers natively intact.
 */
export function PwaTableEnhancer() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".p23-mobile-app main");
    if (!root) return;

    let rafId = 0;
    const scheduleEnhance = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        enhanceTables(root);
      });
    };

    enhanceTables(root);

    const observer = new MutationObserver(scheduleEnhance);
    observer.observe(root, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return null;
}
