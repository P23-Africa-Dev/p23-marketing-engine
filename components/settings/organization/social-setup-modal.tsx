"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Plug,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ModalPortal } from "@/components/ui/modal-portal";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
import {
  useConnectSocialProvider,
  useRemoveSocialApp,
  useSaveSocialApp,
  type SocialProvider,
} from "@/hooks/use-social-accounts";
import { SETUP_GUIDES, fillCopy, type GuideStep } from "@/lib/social/setup-guides";

const STEPS = ["Before you start", "Create the app", "Paste the keys", "Connect"] as const;

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          },
          () => toast.error("Couldn't copy. Select the text and copy it instead."),
        );
      }}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-black/10 bg-white px-2 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50"
    >
      {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function StepCard({ step, index, provider }: { step: GuideStep; index: number; provider: SocialProvider }) {
  return (
    <li className="flex gap-3" data-testid="setup-step">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0b252c] text-[11px] font-bold text-white">
        {index + 1}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-sm font-semibold text-gray-800">{step.title}</p>
        {step.body && <p className="text-[13px] leading-relaxed text-gray-600">{step.body}</p>}
        {step.bullets && (
          <ul className="list-disc space-y-1 pl-4 text-[13px] leading-relaxed text-gray-600">
            {step.bullets.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        )}
        {step.links && (
          <div className="flex flex-wrap gap-2">
            {step.links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
              >
                {l.label}
                <ExternalLink className="h-3 w-3" />
              </a>
            ))}
          </div>
        )}
        {step.copy?.map((c) => {
          const value = fillCopy(c.value, provider.callbackUrl, provider.scopes ?? []);
          return (
            <div key={c.label} className="flex items-center gap-2 rounded-lg border border-black/5 bg-gray-50 px-2.5 py-1.5">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{c.label}</p>
                <code className="block break-all text-[12px] text-gray-800">{value}</code>
              </div>
              <CopyButton value={value} label={c.label} />
            </div>
          );
        })}
      </div>
    </li>
  );
}

type Props = { provider: SocialProvider; connectedCount: number; onClose: () => void };

/** Settings → Social accounts → Set up: the guide, the key form and Connect for one platform. */
export function SocialSetupModal({ provider, connectedCount, onClose }: Props) {
  const guide = SETUP_GUIDES[provider.key];
  const savedInSettings = provider.source === "settings";
  const [step, setStep] = useState(provider.configured ? 2 : 0);
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [options, setOptions] = useState<Record<string, string>>(() =>
    Object.fromEntries((guide.options ?? []).map((o) => [o.key, provider.options?.[o.key] ?? ""])),
  );
  const [result, setResult] = useState<{ status: "ok" | "warning" | "error"; message: string } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const save = useSaveSocialApp();
  const remove = useRemoveSocialApp();
  const connect = useConnectSocialProvider();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // With keys saved, a new client ID is required only when changing the app.
  const changingApp = clientId.trim() !== "";
  const canSave = savedInSettings ? changingApp || secret.trim() !== "" || optionsChanged() : clientId.trim() !== "" && secret.trim() !== "";

  function optionsChanged() {
    return (guide.options ?? []).some((o) => (options[o.key] ?? "") !== (provider.options?.[o.key] ?? ""));
  }

  function submit() {
    setResult(null);
    save.mutate(
      {
        provider: provider.key,
        client_id: clientId.trim(),
        ...(secret.trim() ? { client_secret: secret.trim() } : {}),
        options: Object.fromEntries(Object.entries(options).filter(([, v]) => v.trim() !== "")),
      },
      {
        onSuccess: (data) => {
          setResult({ status: data.check.status, message: data.message ?? data.check.message });
          setClientId("");
          setSecret("");
        },
        onError: (e) => setResult({ status: "error", message: e.message }),
      },
    );
  }

  const ready = provider.configured || result?.status === "ok" || result?.status === "warning";

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Set up ${guide.name}`}
          className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
          data-testid={`social-setup-${provider.key}`}
        >
          <div className="flex items-start gap-3 border-b border-black/5 px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Connect social media</p>
              <h2 className="text-lg font-semibold text-gray-900">Set up {guide.name}</h2>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
              <X className="h-4 w-4" />
            </button>
          </div>

          <ol className="flex gap-1 border-b border-black/5 px-5 py-3" aria-label="Setup steps">
            {STEPS.map((label, i) => (
              <li key={label} className="flex-1">
                <button
                  type="button"
                  onClick={() => setStep(i)}
                  aria-current={i === step ? "step" : undefined}
                  className="flex w-full cursor-pointer flex-col items-start gap-1 text-left"
                >
                  <span className={`h-1 w-full rounded-full ${i <= step ? "bg-[#0b252c]" : "bg-gray-200"}`} />
                  <span className={`text-[11px] font-semibold ${i === step ? "text-gray-900" : "text-gray-400"}`}>
                    <span className="hidden sm:inline">{i + 1}. </span>
                    {label}
                  </span>
                </button>
              </li>
            ))}
          </ol>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {step === 0 && (
              <div className="flex flex-col gap-4">
                <div>
                  <p className="mb-1.5 text-sm font-semibold text-gray-800">What Analytics will show</p>
                  <ul className="list-disc space-y-1 pl-4 text-[13px] text-gray-600">
                    {guide.gives.map((g) => (
                      <li key={g}>{g}</li>
                    ))}
                  </ul>
                </div>
                <dl className="grid gap-2 sm:grid-cols-3">
                  {(
                    [
                      ["Approval", guide.facts.approval],
                      ["Cost", guide.facts.cost],
                      ["Time", guide.facts.time],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-gray-50 px-3 py-2">
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{k}</dt>
                      <dd className="text-[13px] text-gray-700">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="rounded-xl border border-amber-100 bg-amber-50 px-3 py-2 text-[13px] text-amber-800">{guide.whoSignsIn}</p>
                {guide.prepare && (
                  <div>
                    <p className="mb-2 text-sm font-semibold text-gray-800">Get the accounts ready</p>
                    <ol className="flex flex-col gap-4">
                      {guide.prepare.map((s, i) => (
                        <StepCard key={s.title} step={s} index={i} provider={provider} />
                      ))}
                    </ol>
                  </div>
                )}
                <p className="text-xs text-gray-500">
                  The connection is read-only: nothing is ever posted. Keys and sign-ins are stored encrypted.
                </p>
              </div>
            )}

            {step === 1 && (
              <ol className="flex flex-col gap-5">
                {guide.steps.map((s, i) => (
                  <StepCard key={s.title} step={s} index={i} provider={provider} />
                ))}
              </ol>
            )}

            {step === 2 && (
              <form
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
              >
                {provider.configured && (
                  <div className="rounded-xl bg-gray-50 px-3 py-2 text-[13px] text-gray-700" data-testid="saved-keys">
                    {provider.source === "settings" ? (
                      <>
                        Keys saved: {guide.keyLabels.id} <code className="text-gray-900">{provider.clientId}</code>, secret saved
                        {provider.updatedBy ? ` · by ${provider.updatedBy}` : ""}
                        {provider.updatedAt ? `, ${new Date(provider.updatedAt).toLocaleDateString()}` : ""}.
                      </>
                    ) : (
                      <>
                        Using the keys in the server settings ({guide.keyLabels.id} <code className="text-gray-900">{provider.clientId}</code>).
                        Keys saved here replace them.
                      </>
                    )}
                    {provider.check?.status === "warning" && provider.check.message && (
                      <p className="mt-1 text-amber-700">{provider.check.message}</p>
                    )}
                  </div>
                )}
                <p className="text-[13px] text-gray-600">
                  <span className="font-semibold text-gray-800">Where to find them: </span>
                  {guide.keyLabels.where}
                </p>
                <label className="flex flex-col gap-1">
                  <span className="flex items-center gap-1 text-xs font-semibold text-gray-700">
                    {guide.keyLabels.id}
                    <InfoHint
                      id={`social-key-id-${provider.key}`}
                      label={guide.keyLabels.id}
                      definition={{ what: `Identifies P23's ${guide.name} app.`, how: guide.keyLabels.where, note: "Not secret, but paste it exactly, with no spaces." }}
                    />
                  </span>
                  <input
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder={savedInSettings ? `Leave blank to keep ${provider.clientId ?? "the saved one"}` : `Paste the ${guide.keyLabels.id}`}
                    autoComplete="off"
                    spellCheck={false}
                    className="rounded-lg border border-black/10 px-3 py-2 text-sm outline-none focus:border-[#0b252c]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="flex items-center gap-1 text-xs font-semibold text-gray-700">
                    {guide.keyLabels.secret}
                    <InfoHint
                      id={`social-key-secret-${provider.key}`}
                      label={guide.keyLabels.secret}
                      definition={{ what: "The app's password. Keep it private.", how: "Stored encrypted. It's never shown again, sent back to the browser or written to logs.", note: "Leave blank to keep the saved one." }}
                    />
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      value={secret}
                      onChange={(e) => setSecret(e.target.value)}
                      type={showSecret ? "text" : "password"}
                      placeholder={provider.hasSecret && savedInSettings ? "Saved: leave blank to keep it" : `Paste the ${guide.keyLabels.secret}`}
                      autoComplete="new-password"
                      spellCheck={false}
                      className="min-w-0 flex-1 rounded-lg border border-black/10 px-3 py-2 text-sm outline-none focus:border-[#0b252c]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecret((v) => !v)}
                      aria-label={showSecret ? "Hide secret" : "Show secret"}
                      className="cursor-pointer rounded-lg border border-black/10 p-2 text-gray-500 hover:bg-gray-50"
                    >
                      {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </label>
                {guide.options?.map((o) => (
                  <label key={o.key} className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-gray-700">{o.label}</span>
                    <input
                      value={options[o.key] ?? ""}
                      onChange={(e) => setOptions((prev) => ({ ...prev, [o.key]: e.target.value }))}
                      placeholder={provider.defaults?.[o.key] ? `Default: ${provider.defaults[o.key]}` : o.placeholder}
                      spellCheck={false}
                      className="rounded-lg border border-black/10 px-3 py-2 text-sm outline-none focus:border-[#0b252c]"
                    />
                    <span className="text-[11px] text-gray-500">{o.hint}</span>
                  </label>
                ))}
                {changingApp && savedInSettings && connectedCount > 0 && (
                  <p className="flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    If this is a different app, the {connectedCount} connected account(s) will need Reconnect. Their figures are kept.
                  </p>
                )}
                {result && (
                  <p
                    role="status"
                    className={`flex items-start gap-1.5 rounded-xl px-3 py-2 text-[13px] ${
                      result.status === "ok" ? "bg-emerald-50 text-emerald-800" : result.status === "warning" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700"
                    }`}
                  >
                    {result.status === "ok" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
                    {result.message}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={!canSave || save.isPending}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0b252c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#123842] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                    {save.isPending ? `Checking with ${guide.name}…` : "Save and check"}
                  </button>
                  {savedInSettings &&
                    (confirmRemove ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            remove.mutate(provider.key, {
                              onSuccess: (d) => {
                                toast.success(d.message ?? "Saved keys removed.");
                                setConfirmRemove(false);
                              },
                              onError: (e) => toast.error(e.message),
                            })
                          }
                          disabled={remove.isPending}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700"
                        >
                          {remove.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          Remove the saved keys
                        </button>
                        <button type="button" onClick={() => setConfirmRemove(false)} className="cursor-pointer px-2 text-xs font-semibold text-gray-500">
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemove(true)}
                        className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold text-gray-500 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove saved keys
                      </button>
                    ))}
                </div>
              </form>
            )}

            {step === 3 && (
              <div className="flex flex-col gap-4">
                {ready ? (
                  <>
                    <p className="text-[13px] text-gray-600">
                      Click Connect and sign in on {guide.name}&apos;s page. {guide.whoSignsIn} You come straight back here, and the
                      last 90 days of figures are fetched in a minute or two. After that they update every day.
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-[13px] text-gray-600">
                      {guide.afterConnect.map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => connect.mutate(provider.key, { onError: (e) => toast.error(e.message) })}
                      disabled={connect.isPending}
                      className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg bg-[#0b252c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#123842] disabled:opacity-60"
                    >
                      {connect.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />}
                      Connect with {guide.name}
                    </button>
                  </>
                ) : (
                  <p className="rounded-xl bg-gray-50 px-3 py-2 text-[13px] text-gray-600">
                    Save the app keys first (step 3), then come back here to connect.
                  </p>
                )}
                <details className="rounded-xl border border-black/5 px-3 py-2">
                  <summary className="cursor-pointer text-sm font-semibold text-gray-800">Something not working?</summary>
                  <dl className="mt-2 flex flex-col gap-2">
                    {guide.troubleshooting.map((t) => (
                      <div key={t.problem}>
                        <dt className="text-[13px] font-semibold text-gray-700">{t.problem}</dt>
                        <dd className="text-[13px] text-gray-600">{t.fix}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-black/5 px-5 py-3">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-600 hover:bg-gray-100 disabled:invisible"
            >
              <ChevronLeft className="h-4 w-4" /> Back
            </button>
            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-semibold text-gray-800 hover:bg-gray-200"
              >
                {step === 2 && !ready ? "Skip for now" : "Next"} <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button type="button" onClick={onClose} className="cursor-pointer rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-600 hover:bg-gray-100">
                Close
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
