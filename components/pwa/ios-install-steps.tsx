import { PlusSquare, Share } from "lucide-react";

export function IosInstallSteps({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const strong = tone === "dark" ? "text-white" : "text-[#10242c]";
  const body = tone === "dark" ? "text-white/70" : "text-[#3e5563]";
  return (
    <ol className={`space-y-2 text-[13px] leading-relaxed ${body}`}>
      <li className="flex items-start gap-2.5">
        <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#2ae9c9]/15 text-[11px] font-bold text-[#2ae9c9]">1</span>
        <span>
          Tap the <Share size={14} className="mx-0.5 inline -mt-0.5" aria-label="Share" />{" "}
          <span className={`font-semibold ${strong}`}>Share</span> button in Safari.
        </span>
      </li>
      <li className="flex items-start gap-2.5">
        <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#2ae9c9]/15 text-[11px] font-bold text-[#2ae9c9]">2</span>
        <span>
          Choose <PlusSquare size={14} className="mx-0.5 inline -mt-0.5" aria-hidden="true" />{" "}
          <span className={`font-semibold ${strong}`}>Add to Home Screen</span>.
        </span>
      </li>
      <li className="flex items-start gap-2.5">
        <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#2ae9c9]/15 text-[11px] font-bold text-[#2ae9c9]">3</span>
        <span>
          Tap <span className={`font-semibold ${strong}`}>Add</span>, then open P23 from your home screen.
        </span>
      </li>
    </ol>
  );
}
