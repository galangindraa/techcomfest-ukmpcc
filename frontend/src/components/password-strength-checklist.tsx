"use client";

import { Check, X } from "lucide-react";
import { evaluatePasswordCriteria } from "@/lib/password-validation";

export function PasswordStrengthChecklist({
  password,
  compact = false,
}: {
  password: string;
  compact?: boolean;
}) {
  const {
    hasMinLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
    hasSpecial,
    criteriaPassed,
    strengthInfo,
  } = evaluatePasswordCriteria(password);

  const items = [
    { ok: hasMinLength, label: compact ? "8+ kar" : "Minimal 8 karakter" },
    { ok: hasUppercase, label: compact ? "A-Z" : "Huruf besar (A-Z)" },
    { ok: hasLowercase, label: compact ? "a-z" : "Huruf kecil (a-z)" },
    { ok: hasNumber, label: compact ? "0-9" : "Minimal 1 angka (0-9)" },
    {
      ok: hasSpecial,
      label: compact ? "Simbol" : "Minimal 1 simbol (@$!%*?&#)",
      span: !compact,
    },
  ];

  if (compact) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 space-y-1.5 text-[11px]">
        <div className="flex items-center justify-between font-semibold">
          <span className="text-slate-600">Kekuatan password</span>
          <span className={strengthInfo.textClass}>
            {password.length > 0 ? strengthInfo.label : "Belum diisi"}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1 h-1">
          {[1, 2, 3, 4, 5].map((level) => (
            <div
              key={level}
              className={`h-full rounded-full transition-colors ${
                criteriaPassed >= level ? strengthInfo.barClass : "bg-slate-200"
              }`}
            />
          ))}
        </div>
        <div className="flex flex-wrap gap-x-2.5 gap-y-1">
          {items.map((item) => (
            <span
              key={item.label}
              className={`inline-flex items-center gap-1 ${
                item.ok ? "text-emerald-700 font-semibold" : "text-slate-500"
              }`}
            >
              {item.ok ? (
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              ) : (
                <X className="h-2.5 w-2.5" />
              )}
              <span>{item.label}</span>
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5 text-xs">
      <div className="flex items-center justify-between text-[11px] font-semibold">
        <span className="text-slate-600">Kekuatan password</span>
        <span className={strengthInfo.textClass}>
          {password.length > 0 ? strengthInfo.label : "Belum diisi"}
        </span>
      </div>

      <div className="grid grid-cols-5 gap-1.5 h-1.5">
        {[1, 2, 3, 4, 5].map((level) => (
          <div
            key={level}
            className={`h-full rounded-full transition-colors ${
              criteriaPassed >= level ? strengthInfo.barClass : "bg-slate-200"
            }`}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
        {items.map((item) => (
          <div
            key={item.label}
            className={`flex items-center gap-1.5 ${item.span ? "sm:col-span-2" : ""} ${
              item.ok ? "text-emerald-700 font-semibold" : "text-slate-600"
            }`}
          >
            <div
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                item.ok ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-500"
              }`}
            >
              {item.ok ? (
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              ) : (
                <X className="h-2.5 w-2.5" />
              )}
            </div>
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
