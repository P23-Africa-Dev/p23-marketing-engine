"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";

type ErrorStateProps = {
  title?: string;
  description?: string;
  onRetry?: () => void;
  variant?: "light" | "dark";
  className?: string;
};

export function ErrorState({
  title = "Something went wrong",
  description = "We couldn't load this data. Please try again.",
  onRetry,
  variant = "light",
  className = "",
}: ErrorStateProps) {
  const isDark = variant === "dark";
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-[20px] px-6 py-12 text-center ${
        isDark
          ? "se-dark-surface text-white"
          : "bg-white border border-red-100 text-[#070b16]"
      } ${className}`}
    >
      <div
        className={`mb-3 flex h-12 w-12 items-center justify-center rounded-full ${
          isDark ? "bg-red-500/20 text-red-300" : "bg-red-50 text-red-500"
        }`}
      >
        <AlertTriangle size={22} />
      </div>
      <h3 className={`text-[15px] font-semibold ${isDark ? "text-white" : "text-[#0B1215]"}`}>
        {title}
      </h3>
      <p
        className={`mt-1 max-w-sm text-[12px] ${
          isDark ? "text-white/70" : "text-gray-500"
        }`}
      >
        {description}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="se-primary mt-4 inline-flex items-center gap-2 px-4 py-2 text-[12px] font-semibold cursor-pointer"
        >
          <RefreshCw size={13} />
          Retry
        </button>
      )}
    </div>
  );
}
