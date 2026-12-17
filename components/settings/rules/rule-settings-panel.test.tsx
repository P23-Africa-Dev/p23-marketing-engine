import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RuleField, RuleSettingsData } from "@/hooks/use-rule-settings";
import { RuleSettingsPanel } from "./rule-settings-panel";
import { formatRuleValue } from "./rule-field-editors";

const save = vi.fn();
const reset = vi.fn();
let data: RuleSettingsData;

vi.mock("@/hooks/use-rule-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-rule-settings")>()),
  useRuleSettings: () => ({ data, isLoading: false, error: null, refetch: vi.fn() }),
  useRuleChanges: () => ({ data: [], isLoading: false, error: null }),
  useSaveRuleGroup: () => ({ mutate: save, isPending: false }),
  useResetRuleGroup: () => ({ mutate: reset, isPending: false }),
}));

vi.mock("@/components/settings/settings-section-card", () => ({
  SettingsSectionCard: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <section aria-label={title}>{children}</section>
  ),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const hint = { what: "What it is.", how: "What changing it does." };

function field(f: Partial<RuleField> & Pick<RuleField, "key" | "type" | "label" | "value">): RuleField {
  return { hint, default: f.value, customised: false, ...f } as RuleField;
}

beforeEach(() => {
  vi.clearAllMocks();
  data = {
    canEdit: true,
    groups: [
      {
        id: "hot_leads",
        title: "Hot leads & scoring",
        description: "When a lead counts as hot.",
        icon: "flame",
        recalc: [{ task: "hot_flags", label: "Re-flagging hot leads", state: "idle", at: null, message: null }],
        lastChange: null,
        fields: [
          field({
            key: "reporting.hot_leads.flag_score",
            type: "int",
            label: "Fit score that makes a lead hot",
            value: 80,
            unit: "points",
            min: 1,
            max: 100,
          }),
          field({
            key: "customers.intake.budget_routes.discovery_above",
            type: "money",
            label: "Discovery call above",
            value: 2500,
          }),
          field({ key: "customers.intake.enabled", type: "bool", label: "Create CRM leads from the website", value: true }),
          field({
            key: "analytics.own_hosts",
            type: "list",
            label: "P23's own domains",
            value: ["p23africa.com"],
            itemPattern: "^[a-z0-9.\\-]+$",
            customised: true,
            default: ["p23africa.com", "localhost"],
          }),
          field({
            key: "reporting.hot_leads.temperatures",
            type: "number_map",
            label: "Temperature bands",
            value: { Hot: 80, Warm: 60 },
            keys: [
              { key: "Hot", label: "Hot from" },
              { key: "Warm", label: "Warm from" },
            ],
          }),
        ],
      },
    ],
  };
});

function unlock() {
  fireEvent.click(screen.getByRole("button", { name: /Unlock to edit/ }));
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByRole("checkbox"));
  fireEvent.click(within(dialog).getByRole("button", { name: /^Unlock$/ }));
}

describe("RuleSettingsPanel", () => {
  it("opens locked, and unlocking needs the warning acknowledged", () => {
    render(<RuleSettingsPanel groupId="hot_leads" />);
    expect(screen.getByTestId("rules-locked")).toBeTruthy();
    expect((screen.getByLabelText("Fit score that makes a lead hot") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Unlock to edit/ }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("re-flagging hot leads");
    const confirm = within(dialog).getByRole("button", { name: /^Unlock$/ }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep locked" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((screen.getByLabelText("Fit score that makes a lead hot") as HTMLInputElement).disabled).toBe(true);

    unlock();
    expect((screen.getByLabelText("Fit score that makes a lead hot") as HTMLInputElement).disabled).toBe(false);
  });

  it("locking again discards edits", () => {
    render(<RuleSettingsPanel groupId="hot_leads" />);
    unlock();
    fireEvent.change(screen.getByLabelText("Fit score that makes a lead hot"), { target: { value: "70" } });
    fireEvent.click(screen.getByRole("button", { name: /Discard and lock/ }));
    const input = screen.getByLabelText("Fit score that makes a lead hot") as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(input.value).toBe("80");
  });

  it("draws every field with its ⓘ hint, including the default", () => {
    render(<RuleSettingsPanel groupId="hot_leads" />);
    for (const f of data.groups[0].fields) {
      const row = screen.getByTestId(`rule-field-${f.key}`);
      expect(within(row).getByText(f.label)).toBeTruthy();
      const icon = within(row).getByTestId(`info-hint-${f.key}`);
      fireEvent.mouseEnter(icon);
      const tip = screen.getByTestId(`info-hint-tip-${f.key}`);
      expect(tip.textContent).toContain("What it is.");
      expect(tip.textContent).toContain("Default:");
      fireEvent.mouseLeave(icon);
    }
    expect(within(screen.getByTestId("rule-field-analytics.own_hosts")).getByText("Customised")).toBeTruthy();
  });

  it("saves only the rules that changed, and marks them unsaved until then", () => {
    render(<RuleSettingsPanel groupId="hot_leads" />);
    unlock();
    const saveButton = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Fit score that makes a lead hot"), { target: { value: "70" } });
    fireEvent.click(screen.getByRole("switch", { name: "Create CRM leads from the website" }));
    expect(screen.getAllByText("Unsaved")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Review 2 changes" }));
    expect(save).not.toHaveBeenCalled();
    const review = screen.getByTestId("rules-review");
    expect(review.textContent).toContain("80 points");
    expect(review.textContent).toContain("70 points");
    expect(review.textContent).toContain("re-flagging hot leads");
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    expect(save).toHaveBeenCalledWith(
      { group: "hot_leads", values: { "reporting.hot_leads.flag_score": 70, "customers.intake.enabled": false } },
      expect.anything(),
    );
  });

  it("adds list entries, refusing characters the rule doesn't allow", () => {
    render(<RuleSettingsPanel groupId="hot_leads" />);
    unlock();
    const input = screen.getByLabelText("Add to P23's own domains");
    fireEvent.change(input, { target: { value: "bad domain!" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText(/has characters that aren't allowed/)).toBeTruthy();

    fireEvent.change(input, { target: { value: "p23.africa" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("p23.africa")).toBeTruthy();
  });

  it("restores defaults only after confirming", () => {
    render(<RuleSettingsPanel groupId="hot_leads" />);
    unlock();
    fireEvent.click(screen.getByRole("button", { name: /Reset to defaults/ }));
    expect(reset).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Restore defaults" }));
    expect(reset).toHaveBeenCalledWith("hot_leads", expect.anything());
  });

  it("is read-only for non-admins, and says why", () => {
    data.canEdit = false;
    render(<RuleSettingsPanel groupId="hot_leads" />);
    expect(screen.getByText(/Only admins can change these rules/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Unlock to edit/ })).toBeNull();
    expect((screen.getByLabelText("Fit score that makes a lead hot") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByLabelText("Add to P23's own domains")).toBeNull();
  });

  it("shows a running recalculation", () => {
    data.groups[0].recalc[0].state = "running";
    render(<RuleSettingsPanel groupId="hot_leads" />);
    expect(screen.getByRole("status").textContent).toContain("Re-flagging hot leads");
  });
});

describe("formatRuleValue", () => {
  it("formats each kind of value for the default note and change log", () => {
    expect(formatRuleValue({ type: "money" }, 2500)).toBe("£2,500.00");
    expect(formatRuleValue({ type: "int", unit: "days" }, 45)).toBe("45 days");
    expect(formatRuleValue({ type: "bool" }, false)).toBe("Off");
    expect(formatRuleValue({ type: "list" }, ["a", "b", "c", "d", "e"])).toBe("a, b, c, d +1 more");
    expect(formatRuleValue({ type: "number_map", keys: [{ key: "Hot", label: "Hot from" }] }, { Hot: 80 })).toBe("Hot from 80");
  });
});
