import { z } from "zod";
import { extractFriendlyError } from "@/lib/error-utils";

export const strongPasswordSchema = z
  .string()
  .min(8, "Kata sandi minimal 8 karakter")
  .regex(/[A-Z]/, "Harus mengandung minimal satu huruf kapital (A-Z)")
  .regex(/[a-z]/, "Harus mengandung minimal satu huruf kecil (a-z)")
  .regex(/[0-9]/, "Harus mengandung minimal satu angka (0-9)")
  .regex(
    /[^A-Za-z0-9]/,
    "Harus mengandung minimal satu simbol khusus (@$!%*?&#...)"
  );

export function evaluatePasswordCriteria(password: string) {
  const hasMinLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  const criteriaPassed = [
    hasMinLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
    hasSpecial,
  ].filter(Boolean).length;

  let strengthInfo = {
    label: "Kuat & Aman",
    textClass: "text-emerald-600",
    barClass: "bg-emerald-500",
  };
  if (criteriaPassed <= 2) {
    strengthInfo = {
      label: "Lemah",
      textClass: "text-red-600",
      barClass: "bg-red-500",
    };
  } else if (criteriaPassed <= 4) {
    strengthInfo = {
      label: "Sedang",
      textClass: "text-amber-600",
      barClass: "bg-amber-500",
    };
  }

  return {
    hasMinLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
    hasSpecial,
    criteriaPassed,
    strengthInfo,
  };
}

export function extractAuthError(err: any, fallback: string): string {
  return extractFriendlyError(err, fallback);
}
