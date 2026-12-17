"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { useAuthStore } from "@/stores/auth.store";
import {
  aiService,
  ReceiptFraudWarning,
  ReceiptOcrResponse,
} from "@/services/ai.service";
import { AiMarkdownView } from "@/components/ai-markdown-view";
import { formatIDR } from "@/lib/utils";
import { extractAuthError } from "@/lib/password-validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import {
  Bot,
  Send,
  Camera,
  CheckCircle2,
  User,
  Loader2,
  RefreshCw,
  Building2,
  ShieldAlert,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";

interface ChatMessage {
  id: string;
  sender: "user" | "assistant";
  text: string;
  agent?: string;
  timestamp: string;
  receiptData?: ReceiptOcrResponse;
  receiptConfirmed?: boolean;
  retryPrompt?: string;
}

const QUICK_PROMPTS = [
  "Cek indikasi fraud dan kebocoran cabang ini",
  "Bahan baku apa yang perlu dibeli hari ini?",
  "Rekap pemasukan dan pengeluaran minggu ini",
  "Menu apa yang paling laris di toko?",
];

const AGENT_LABELS: Record<string, string> = {
  finance_agent: "Asisten Keuangan",
  inventory_agent: "Asisten Stok",
  reporting_agent: "Asisten Laporan",
  fraud_agent: "AI Fraud Guard",
  supplier_agent: "Asisten Supplier",
  general_agent: "MITRA Assistant",
  orchestrator: "MITRA Assistant",
};

const MAX_RECEIPT_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_RECEIPT_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

function formatAgentLabel(agent?: string): string {
  if (!agent) return "MITRA Assistant";
  return AGENT_LABELS[agent] || agent;
}

function formatIsoTime(iso?: string | null): string {
  if (!iso) return "";
  const normalized = iso.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(iso) ? iso : `${iso}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

function formatFraudSeverityBadge(severity?: string): { label: string; className: string } {
  const upper = (severity || "").toUpperCase();
  if (upper === "HIGH") {
    return {
      label: "Risiko Tinggi",
      className: "bg-red-600 text-white",
    };
  }
  if (upper === "MEDIUM") {
    return {
      label: "Risiko Sedang",
      className: "bg-amber-500 text-white",
    };
  }
  return {
    label: "Risiko Rendah",
    className: "bg-slate-600 text-white",
  };
}

export default function PosAiChatPage() {
  const { activeBranch, activeTenant, user } = useAuthStore();
  const activeBranchId = activeBranch?.id || null;
  const branchScopeLabel = activeBranch?.name
    ? /^cabang\b/i.test(activeBranch.name.trim())
      ? activeBranch.name.trim()
      : `Cabang ${activeBranch.name.trim()}`
    : "Cabang Utama";

  const storageKey = `mitra_ai_chat_${activeTenant?.id || "default"}_${user?.id || "user"}_${activeBranchId || "main"}`;

  const buildIntroMessage = useCallback(
    (label: string): ChatMessage => ({
      id: `intro-${activeBranchId || "main"}`,
      sender: "assistant",
      text: `Halo, aku MITRA AI untuk **${label}**. Tanya omzet, cek stok, catat belanja, atau kirim foto nota di sini, semuanya otomatis terhubung ke cabang ini.`,
      agent: "MITRA Assistant",
      timestamp: "Siap",
    }),
    [activeBranchId]
  );

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    buildIntroMessage(branchScopeLabel),
  ]);
  const [hydratedStorageKey, setHydratedStorageKey] = useState<string | null>(null);

  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [confirmingReceiptId, setConfirmingReceiptId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeBranchIdRef = useRef<string | null>(activeBranchId);

  useEffect(() => {
    activeBranchIdRef.current = activeBranchId;
  }, [activeBranchId]);

  // Hydrate saved chat per branch cleanly without bleeding conversations across Cabang 1 <-> Cabang 2
  useEffect(() => {
    let active = true;
    const targetBranchId = activeBranchId;
    const targetStorageKey = storageKey;
    const intro = buildIntroMessage(branchScopeLabel);

    setHydratedStorageKey(null);
    setIsLoading(false);
    setIsUploadingReceipt(false);

    let cachedMessages: ChatMessage[] | null = null;
    let cachedConvId: string | null = null;

    try {
      const raw = localStorage.getItem(targetStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.messages) && parsed.messages.length > 0) {
          cachedMessages = parsed.messages;
        }
        if (typeof parsed?.conversationId === "string" && parsed.conversationId) {
          cachedConvId = parsed.conversationId;
        }
      }
    } catch {
      // Ignore corrupt local cache
    }

    setMessages(cachedMessages ?? [intro]);
    setConversationId(cachedConvId);

    aiService
      .getHistory(targetBranchId)
      .then((res) => {
        if (!active) return;
        if (res.branch_id && targetBranchId && res.branch_id !== targetBranchId) {
          return;
        }

        const localOcrMessages = (cachedMessages || []).filter((m) => Boolean(m.receiptData));

        if (Array.isArray(res.messages) && res.messages.length > 0) {
          const restored: ChatMessage[] = res.messages.map((m) => ({
            id: m.id,
            sender: m.sender,
            text: m.text,
            agent: m.sender === "assistant" ? "MITRA Assistant" : undefined,
            timestamp: formatIsoTime(m.created_at) || "Tersimpan",
          }));
          const existingIds = new Set(restored.map((m) => m.id));
          const preservedOcr = localOcrMessages.filter((m) => !existingIds.has(m.id));
          setMessages([intro, ...restored, ...preservedOcr]);
          setConversationId(res.conversation_id || null);
        } else if (!cachedMessages) {
          setMessages([intro]);
          setConversationId(res.conversation_id || null);
        } else if (res.conversation_id) {
          setConversationId(res.conversation_id);
        }
      })
      .catch(() => {
        // Keep per-branch localStorage state or clean intro
      })
      .finally(() => {
        if (active) {
          setHydratedStorageKey(targetStorageKey);
        }
      });

    return () => {
      active = false;
    };
  }, [storageKey, activeBranchId, branchScopeLabel, buildIntroMessage]);

  // Persist messages strictly to the currently hydrated branch key
  useEffect(() => {
    if (hydratedStorageKey !== storageKey) return;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          conversationId,
          messages: messages.slice(-100),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [messages, conversationId, storageKey, hydratedStorageKey]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading, isUploadingReceipt]);

  const nowTime = () =>
    new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text || isLoading || isUploadingReceipt) return;

    const requestBranchId = activeBranchId;
    const requestConvId = conversationId;

    setMessages((prev) => [
      ...prev.filter((m) => m.retryPrompt !== text),
      {
        id: `${Date.now()}-u`,
        sender: "user",
        text,
        timestamp: nowTime(),
      },
    ]);
    if (!textToSend) setInput("");
    setIsLoading(true);

    try {
      const res = await aiService.chat(text, requestConvId, requestBranchId);
      if (activeBranchIdRef.current !== requestBranchId) return;

      if (res.conversation_id) {
        setConversationId(res.conversation_id);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-a`,
          sender: "assistant",
          text: res.response || "Data cabang sudah dicek.",
          agent: formatAgentLabel(res.agent),
          timestamp: nowTime(),
        },
      ]);
    } catch (err: any) {
      if (activeBranchIdRef.current !== requestBranchId) return;
      const errMsg = extractAuthError(err, "Belum bisa terhubung ke asisten AI");
      toast.error(errMsg);
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-err`,
          sender: "assistant",
          text: "Maaf, koneksi ke layanan AI sedang terganggu. Kamu bisa kirim ulang pesan tadi.",
          agent: "MITRA Assistant",
          timestamp: nowTime(),
          retryPrompt: text,
        },
      ]);
    } finally {
      if (activeBranchIdRef.current === requestBranchId) {
        setIsLoading(false);
      }
    }
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type && !ALLOWED_RECEIPT_MIME.has(file.type.toLowerCase())) {
      toast.error("Format foto harus JPG, PNG, atau WEBP");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (file.size > MAX_RECEIPT_FILE_BYTES) {
      toast.error("Ukuran foto maksimal 5 MB");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const requestBranchId = activeBranchId;
    setIsUploadingReceipt(true);
    setMessages((prev) => [
      ...prev,
      {
        id: `${Date.now()}-img`,
        sender: "user",
        text: `Foto nota: ${file.name}`,
        timestamp: nowTime(),
      },
    ]);

    try {
      const res = await aiService.uploadReceipt(file, requestBranchId);
      if (activeBranchIdRef.current !== requestBranchId) return;

      const itemText = (res.items || [])
        .map(
          (i) =>
            `${i.name} (${i.quantity || 1}x @${formatIDR(
              i.unit_price ?? i.subtotal ?? i.total_price ?? 0
            )})`
        )
        .join(", ");

      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-ocr`,
          sender: "assistant",
          text:
            res.reply_message ||
            `Nota terbaca.\nToko: ${res.store_name || "Supplier"}\nTotal: ${formatIDR(
              res.total_amount || 0
            )}${itemText ? `\nItem: ${itemText}` : ""}`,
          agent: "Pembaca Foto Nota",
          timestamp: nowTime(),
          receiptData: res,
        },
      ]);

      if (res.fraud_warnings && res.fraud_warnings.length > 0) {
        toast.warning(
          `Nota terbaca dengan ${res.fraud_warnings.length} peringatan AI Fraud Guard`
        );
        window.dispatchEvent(new Event("mitra:fraud-updated"));
      } else {
        toast.success("Foto nota berhasil dibaca");
      }
    } catch (err: any) {
      if (activeBranchIdRef.current !== requestBranchId) return;
      const errMsg = extractAuthError(err, "Foto nota belum terbaca");
      toast.error(errMsg);
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-ocr-err`,
          sender: "assistant",
          text: `${errMsg}. Coba unggah foto yang lebih terang dan pastikan angka total terlihat jelas.`,
          agent: "Pembaca Foto Nota",
          timestamp: nowTime(),
        },
      ]);
    } finally {
      if (activeBranchIdRef.current === requestBranchId) {
        setIsUploadingReceipt(false);
      }
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleConfirmReceipt = async (msgId: string, receiptId: string) => {
    try {
      setConfirmingReceiptId(receiptId);
      const res = await aiService.confirmReceipt(receiptId, activeBranchId);
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, receiptConfirmed: true } : m))
      );
      toast.success(
        res.message ||
          (activeBranch
            ? `Pengeluaran dari nota dicatat ke Buku Kas (${activeBranch.name})`
            : "Pengeluaran dari nota dicatat ke Buku Kas")
      );
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal mencatat nota ke Buku Kas"));
    } finally {
      setConfirmingReceiptId(null);
    }
  };

  const handleResetChat = async () => {
    const requestBranchId = activeBranchId;
    const targetStorageKey = storageKey;
    setIsResetting(true);
    try {
      await aiService.resetHistory(requestBranchId);
    } catch {
      // Reset local session even if network is offline
    } finally {
      setIsResetting(false);
    }
    try {
      localStorage.removeItem(targetStorageKey);
    } catch {
      // Ignore storage errors
    }
    if (activeBranchIdRef.current !== requestBranchId) return;
    setConversationId(null);
    setMessages([
      {
        id: `intro-reset-${Date.now()}`,
        sender: "assistant",
        text: `Obrolan baru untuk **${branchScopeLabel}** sudah siap. Mau cek stok, rekap omzet, atau catat belanja?`,
        agent: "MITRA Assistant",
        timestamp: nowTime(),
      },
    ]);
  };

  const isBusy = isLoading || isUploadingReceipt;

  return (
    <Card className="mx-auto max-w-5xl flex flex-col h-[calc(100vh-140px)] min-h-[480px] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-white shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
            <Bot className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h1 className="font-semibold text-sm text-slate-900">Asisten MITRA AI</h1>
              <Badge
                variant="secondary"
                className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200"
              >
                Aktif
              </Badge>
              <Badge
                variant="secondary"
                className="text-[10px] bg-slate-100 text-slate-700 border border-slate-200 gap-1"
              >
                <Building2 className="h-3 w-3 text-red-600 shrink-0" />
                <span className="truncate max-w-[160px]">{branchScopeLabel}</span>
              </Badge>
            </div>
            <p className="text-[11px] text-slate-600 truncate">
              Tanya omzet, cek stok menipis, cocokkan bon, atau kirim foto nota belanja
            </p>
          </div>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isResetting || isBusy}
          onClick={handleResetChat}
          aria-label="Mulai obrolan baru"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isResetting ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">Obrolan Baru</span>
        </Button>
      </div>

      {/* Chat Body */}
      <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4 bg-slate-50">
        {messages.map((m) => {
          const isMe = m.sender === "user";
          const fraudWarnings: ReceiptFraudWarning[] = m.receiptData?.fraud_warnings || [];

          return (
            <div
              key={m.id}
              className={`flex gap-2.5 max-w-2xl ${isMe ? "ml-auto flex-row-reverse" : "mr-auto"}`}
            >
              <div
                className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                  isMe ? "bg-slate-900 text-white" : "bg-red-600 text-white"
                }`}
              >
                {isMe ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </div>

              <div className="space-y-1 max-w-xl min-w-0">
                {!isMe && m.agent && (
                  <span className="text-[11px] font-medium text-slate-500 block">
                    {m.agent}
                  </span>
                )}

                <div
                  className={`p-3.5 rounded-2xl ${
                    isMe
                      ? "bg-slate-900 text-white rounded-tr-xs"
                      : "bg-white text-slate-900 border border-slate-200 rounded-tl-xs shadow-2xs"
                  }`}
                >
                  <AiMarkdownView content={m.text} inverted={isMe} />

                  {m.retryPrompt && (
                    <div className="mt-2.5 pt-2.5 border-t border-slate-100">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => handleSend(m.retryPrompt)}
                        className="h-7 text-xs gap-1.5"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Kirim Ulang</span>
                      </Button>
                    </div>
                  )}

                  {m.receiptData && (
                    <div className="mt-3 bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2.5 text-xs">
                      <div className="flex justify-between items-start gap-2 font-semibold text-slate-900">
                        <div className="min-w-0">
                          <p className="truncate">{m.receiptData.store_name || "Supplier"}</p>
                          {m.receiptData.transaction_date && (
                            <p className="text-[11px] font-normal text-slate-500 tabular-nums">
                              Tanggal nota: {m.receiptData.transaction_date}
                            </p>
                          )}
                        </div>
                        <span className="font-mono tabular-nums text-emerald-700 shrink-0">
                          {formatIDR(m.receiptData.total_amount || 0)}
                        </span>
                      </div>

                      {Array.isArray(m.receiptData.items) && m.receiptData.items.length > 0 && (
                        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 space-y-1">
                          <p className="text-[11px] font-semibold text-slate-700">
                            Rincian Barang ({m.receiptData.items.length})
                          </p>
                          <div className="space-y-1 max-h-36 overflow-y-auto">
                            {m.receiptData.items.map((item, idx) => {
                              const qty = Number(item.quantity ?? 1);
                              const lineTotal =
                                item.subtotal ??
                                item.total_price ??
                                qty * Number(item.unit_price ?? 0);
                              return (
                                <div
                                  key={`${m.id}-item-${idx}`}
                                  className="flex items-center justify-between gap-2 text-[11px] text-slate-700"
                                >
                                  <span className="truncate">
                                    {item.name}{" "}
                                    <span className="text-slate-500 tabular-nums">
                                      ({Number.isFinite(qty) ? qty : 1} {item.unit || "pcs"})
                                    </span>
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-800 shrink-0">
                                    {formatIDR(Number.isFinite(lineTotal) ? lineTotal : 0)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {m.receiptData.verification && (
                        <div
                          className={`rounded-lg border px-2.5 py-2 text-[11px] leading-snug ${
                            m.receiptData.verification.is_recorded
                              ? "border-amber-300 bg-amber-50 text-amber-950"
                              : "border-slate-200 bg-white text-slate-700"
                          }`}
                        >
                          <p className="font-semibold">
                            {m.receiptData.verification.is_recorded
                              ? "Cek Catatan: Sudah Tercatat"
                              : "Cek Catatan: Belum Tercatat"}
                          </p>
                          <p className="mt-0.5">{m.receiptData.verification.summary}</p>
                        </div>
                      )}

                      {fraudWarnings.length > 0 && (
                        <div className="rounded-lg border border-red-200 bg-red-50/90 p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-red-800">
                              <ShieldAlert className="h-3.5 w-3.5 text-red-600 shrink-0" />
                              <span>Peringatan AI Fraud Guard ({fraudWarnings.length})</span>
                            </span>
                            <Link
                              href="/pos/fraud"
                              className="text-[11px] font-semibold text-red-700 hover:underline shrink-0"
                            >
                              Tinjau Audit
                            </Link>
                          </div>

                          <div className="space-y-1.5">
                            {fraudWarnings.map((warn, wIdx) => {
                              const sev = formatFraudSeverityBadge(warn.severity);
                              return (
                                <div
                                  key={`${m.id}-warn-${warn.rule_code}-${wIdx}`}
                                  className="rounded-md border border-red-200/80 bg-white p-2 space-y-1"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <span className="font-semibold text-[11px] text-slate-900 flex items-center gap-1">
                                      <AlertTriangle className="h-3 w-3 text-red-600 shrink-0" />
                                      <span>{warn.title}</span>
                                    </span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${sev.className}`}
                                    >
                                      {sev.label}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-700 leading-snug">
                                    {warn.description}
                                  </p>
                                  {Number(warn.estimated_loss) > 0 && (
                                    <p className="text-[11px] font-medium text-red-700 tabular-nums">
                                      Potensi selisih: {formatIDR(warn.estimated_loss)}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2 pt-1">
                        {m.receiptConfirmed ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Masuk Buku Kas</span>
                          </span>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            disabled={confirmingReceiptId === m.receiptData.receipt_id}
                            onClick={() =>
                              handleConfirmReceipt(m.id, m.receiptData!.receipt_id)
                            }
                            className="h-7 text-xs bg-emerald-700 hover:bg-emerald-800 text-white"
                          >
                            {confirmingReceiptId === m.receiptData.receipt_id
                              ? "Menyimpan..."
                              : "Catat ke Buku Kas"}
                          </Button>
                        )}
                        <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                          <Link href="/pos/finance">Buka Buku Kas</Link>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                <span className="text-[10px] tabular-nums text-slate-500 block px-1">
                  {m.timestamp}
                </span>
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="flex gap-2.5 max-w-md mr-auto">
            <div className="h-8 w-8 rounded-lg bg-red-600 text-white flex items-center justify-center shrink-0">
              <Bot className="h-4 w-4" />
            </div>
            <div className="p-3 bg-white border border-slate-200 rounded-2xl rounded-tl-xs flex items-center gap-2 text-xs text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-red-600" />
              <span>Sedang memeriksa data cabang...</span>
            </div>
          </div>
        )}

        {isUploadingReceipt && (
          <div className="flex gap-2.5 max-w-md mr-auto">
            <div className="h-8 w-8 rounded-lg bg-red-600 text-white flex items-center justify-center shrink-0">
              <Bot className="h-4 w-4" />
            </div>
            <div className="p-3 bg-white border border-slate-200 rounded-2xl rounded-tl-xs flex items-center gap-2 text-xs text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-red-600" />
              <span>Sedang membaca foto nota dan mengecek indikasi duplikat...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Prompts */}
      <div className="px-4 py-2 bg-white border-t border-slate-200 flex items-center gap-2 overflow-x-auto shrink-0">
        {QUICK_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={isBusy}
            onClick={() => handleSend(p)}
            className="text-[11px] font-medium bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 border border-slate-200 px-2.5 py-1 rounded-md shrink-0 transition-colors cursor-pointer"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Input Form */}
      <div className="p-3.5 sm:p-4 bg-white border-t border-slate-200 shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleReceiptUpload}
            accept="image/jpeg,image/png,image/webp"
            aria-label="Unggah foto nota belanja"
            className="hidden"
          />

          <Button
            type="button"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={isBusy}
            className="h-10 shrink-0 text-xs"
            title="Kirim foto nota belanja"
            aria-label="Kirim foto nota belanja"
          >
            <Camera className="h-4 w-4 text-red-600" />
            <span className="hidden sm:inline">Foto Nota</span>
          </Button>

          <Input
            type="text"
            aria-label="Tulis pesan ke Asisten AI"
            placeholder="Tanya apa saja, misal: Rekap omzet hari ini"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isBusy}
            className="h-10 text-xs sm:text-sm"
          />

          <Button
            type="submit"
            disabled={!input.trim() || isBusy}
            className="h-10 px-4 shrink-0"
            aria-label="Kirim pesan"
          >
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </Card>
  );
}
