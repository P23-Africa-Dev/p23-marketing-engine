"use client";

import { useMemo, useState } from "react";
import { format, isToday, isYesterday, parseISO } from "date-fns";
import {
  ArrowRightLeft,
  CalendarClock,
  FileText,
  Flame,
  Inbox,
  Mail,
  MessageCircle,
  PhoneCall,
  Sparkles,
} from "lucide-react";
import type { ActivityEvent, ActivityEventType } from "@/lib/api/contracts/crm-activity";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { getStageMeta } from "@/lib/crm/stages";

type FilterGroup = "all" | "comms" | "notes" | "system";

const FILTER_PILLS: Array<{ id: FilterGroup; label: string }> = [
  { id: "all", label: "All" },
  { id: "comms", label: "Calls & Messages" },
  { id: "notes", label: "Notes" },
  { id: "system", label: "System & Status" },
];

function matchesFilter(type: ActivityEventType, filter: FilterGroup): boolean {
  if (filter === "all") return true;
  if (filter === "comms") return type === "call" || type === "email" || type === "enquiry" || type === "whatsapp";
  if (filter === "notes") return type === "note" || type === "follow_up";
  return type === "stage_change" || type === "automation_trigger";
}

function getDateGroupLabel(iso: string): string {
  try {
    const d = parseISO(iso);
    if (isToday(d)) return "Today";
    if (isYesterday(d)) return "Yesterday";
    return format(d, "MMM dd, yyyy");
  } catch {
    return "Recent";
  }
}

function formatLocalTime(iso: string): string {
  try {
    return format(parseISO(iso), "h:mm a");
  } catch {
    return "";
  }
}

function EventIcon({ type }: { type: ActivityEventType }) {
  switch (type) {
    case "call":
      return <PhoneCall size={14} className="text-emerald-600" />;
    case "email":
      return <Mail size={14} className="text-blue-600" />;
    case "enquiry":
      return <Inbox size={14} className="text-indigo-600" />;
    case "whatsapp":
      return <MessageCircle size={14} className="text-[#16A34A]" />;
    case "note":
      return <FileText size={14} className="text-slate-600" />;
    case "follow_up":
      return <CalendarClock size={14} className="text-amber-600" />;
    case "stage_change":
      return <ArrowRightLeft size={14} className="text-purple-600" />;
    case "automation_trigger":
      return <Flame size={14} className="text-orange-500" />;
    default:
      return <Sparkles size={14} className="text-gray-500" />;
  }
}

export function ActivityTimeline({
  events,
  isLoading,
  isError,
  onRetry,
}: {
  events: ActivityEvent[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}) {
  const [filter, setFilter] = useState<FilterGroup>("all");

  const grouped = useMemo(() => {
    const filtered = events.filter((e) => matchesFilter(e.type, filter));
    const map = new Map<string, ActivityEvent[]>();
    for (const evt of filtered) {
      const label = getDateGroupLabel(evt.created_at);
      const list = map.get(label) ?? [];
      list.push(evt);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [events, filter]);

  if (isError) {
    return (
      <ErrorState
        title="Unable to load activity timeline"
        description="Check your connection and retry loading this lead's history."
        onRetry={onRetry}
      />
    );
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex flex-wrap items-center gap-1.5 mb-3 shrink-0">
        {FILTER_PILLS.map((pill) => {
          const active = filter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                active
                  ? "bg-[#022228] text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="space-y-3 py-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex gap-3 animate-pulse">
              <div className="h-8 w-8 rounded-full bg-gray-200 shrink-0" />
              <div className="flex-1 rounded-xl bg-gray-100 h-16" />
            </div>
          ))}
        </div>
      ) : grouped.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No activities in this view"
          description="Log a call, note, email, or schedule a follow-up above to build this lead's timeline."
          className="py-10"
        />
      ) : (
        <div className="flex-1 overflow-y-auto pr-1 space-y-5">
          {grouped.map(([dateLabel, items]) => (
            <div key={dateLabel}>
              <div className="mb-2.5 flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  {dateLabel}
                </span>
                <div className="h-px flex-1 bg-gray-100" />
              </div>

              <div className="relative space-y-3 before:absolute before:inset-y-2 before:left-4 before:w-px before:bg-gray-200">
                {items.map((evt) => {
                  const fromStage =
                    evt.type === "stage_change" && typeof evt.metadata?.from_stage === "string"
                      ? getStageMeta(evt.metadata.from_stage)
                      : null;
                  const toStage =
                    evt.type === "stage_change" && typeof evt.metadata?.to_stage === "string"
                      ? getStageMeta(evt.metadata.to_stage)
                      : null;

                  return (
                    <div key={evt.id} className="relative z-10 flex gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white shadow-xs">
                        <EventIcon type={evt.type} />
                      </div>
                      <div className="flex-1 rounded-xl border border-gray-100 bg-gray-50/80 px-3.5 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12px] font-semibold text-[#0B1215]">
                            {evt.actor_name}
                          </span>
                          <span className="text-[10px] text-gray-400">
                            {formatLocalTime(evt.created_at)}
                          </span>
                        </div>

                        {fromStage && toStage ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                            <span
                              className="rounded-full px-2 py-0.5 text-white"
                              style={{ backgroundColor: fromStage.color }}
                            >
                              {fromStage.label}
                            </span>
                            <span className="text-gray-400">→</span>
                            <span
                              className="rounded-full px-2 py-0.5 text-white"
                              style={{ backgroundColor: toStage.color }}
                            >
                              {toStage.label}
                            </span>
                          </div>
                        ) : (
                          <p className="mt-1 text-[12px] text-gray-600 leading-relaxed whitespace-pre-wrap">
                            {evt.summary}
                          </p>
                        )}

                        {evt.type === "follow_up" && evt.due_at && (
                          <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-700">
                            <CalendarClock size={11} />
                            Due {format(parseISO(evt.due_at), "MMM dd, h:mm a")}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
