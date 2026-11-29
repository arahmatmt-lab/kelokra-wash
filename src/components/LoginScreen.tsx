"use client";

import React, { useState, useEffect } from "react";
import {
  ArrowRight,
  BarChart3,
  Eye,
  EyeOff,
  Headset,
  Lock,
  ShieldCheck,
  User,
  AlertCircle,
  Zap,
} from "lucide-react";
import { AuthSession, ManagedAccount } from "@/types/nextpos";
import { getRemainingTimeInfo } from "@/lib/format";
import { verifyPasswordWithSalt } from "@/lib/security";

interface LoginScreenProps {
  accounts: ManagedAccount[];
  defaultStoreName: string;
  externalNotice?: string | null;
  onLoginSuccess: (
    session: AuthSession,
    meta?: { cloudMode?: boolean; tenantId?: string | null }
  ) => void;
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 30;

export function LoginScreen({
  accounts,
  defaultStoreName,
  externalNotice,
  onLoginSuccess,
}: LoginScreenProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Brute-force protection state
  const [failedCount, setFailedCount] = useState(0);
  const [lockSecondsLeft, setLockSecondsLeft] = useState(0);

  useEffect(() => {
    if (lockSecondsLeft <= 0) return;
    const timer = setTimeout(() => {
      setLockSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [lockSecondsLeft]);

  const recordFailure = (msg: string) => {
    const next = failedCount + 1;
    setFailedCount(next);
    if (next >= MAX_FAILED_ATTEMPTS) {
      setLockSecondsLeft(LOCKOUT_SECONDS);
      setFailedCount(0);
      setErrorMsg(
        `Terlalu banyak percobaan login gagal. Coba lagi dalam ${LOCKOUT_SECONDS} detik.`
      );
    } else {
      setErrorMsg(msg);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockSecondsLeft > 0 || isSubmitting) return;
    setErrorMsg(null);

    const uname = username.trim().toLowerCase();
    const pwd = password;

    if (!uname || !pwd) {
      setErrorMsg("Username dan password wajib diisi.");
      return;
    }

    setIsSubmitting(true);

    // 1. Try server-side auth first (authenticates Super Admin + Neon Cloud Owner/Kasir across all devices)
    let cloudConfigured = false;
    let networkError = false;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000);
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          username: uname,
          password: pwd,
        }),
      });
      clearTimeout(timeoutId);

      const data = await res.json().catch(() => ({}));
      cloudConfigured = Boolean(data.cloudConfigured);

      if (res.ok && data.success && data.session) {
        setIsSubmitting(false);
        setFailedCount(0);
        onLoginSuccess(
          {
            ...data.session,
            storeName: data.session.storeName || defaultStoreName,
          },
          {
            cloudMode: data.mode === "cloud",
            tenantId: data.tenantId || null,
          }
        );
        return;
      }

      if (res.status === 403 || res.status === 429) {
        setIsSubmitting(false);
        setErrorMsg(
          data.error || "Akun tidak dapat masuk saat ini. Hubungi Super Admin."
        );
        return;
      }

      if (cloudConfigured && res.status === 401) {
        setIsSubmitting(false);
        recordFailure(data.error || "Username atau password salah.");
        return;
      }
    } catch {
      networkError = true;
    }

    // 2. Local / Offline fallback (used when DATABASE_URL is not configured or device is offline)
    if (!cloudConfigured || networkError) {
      const matched = accounts.find((a) => a.username.toLowerCase() === uname);
      if (matched) {
        let validPwd = false;
        if (matched.passwordHash && matched.passwordSalt) {
          validPwd = await verifyPasswordWithSalt(
            pwd,
            matched.passwordHash,
            matched.passwordSalt
          );
        } else if (matched.password) {
          validPwd = matched.password === pwd;
        }

        if (!validPwd) {
          setIsSubmitting(false);
          recordFailure("Username atau password salah.");
          return;
        }

        const timeInfo = getRemainingTimeInfo(matched.expiresAt);
        if (matched.status !== "AKTIF" || timeInfo.isExpired) {
          setIsSubmitting(false);
          setErrorMsg(
            `Akun "${matched.name}" tidak dapat masuk karena ${
              timeInfo.isExpired
                ? "masa aktif telah habis"
                : "status akun sedang dinonaktifkan"
            }. Hubungi Super Admin untuk perpanjangan.`
          );
          return;
        }

        const sessionToSet: AuthSession = {
          userId: matched.id,
          username: matched.username,
          name: matched.name,
          role: matched.role,
          ownerMode: matched.ownerMode,
          accountId: matched.id,
          storeName: matched.storeName || defaultStoreName,
          loggedInAt: new Date().toISOString(),
        };

        if (!networkError) {
          fetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            keepalive: true,
            body: JSON.stringify({
              username: sessionToSet.username,
              role: sessionToSet.role,
              accountId: sessionToSet.accountId,
              tenantId: matched.parentOwnerId || matched.id,
            }),
          }).catch(() => {});
        }

        setIsSubmitting(false);
        setFailedCount(0);
        onLoginSuccess(sessionToSet, { cloudMode: false });
        return;
      }
    }

    setIsSubmitting(false);
    if (networkError) {
      setErrorMsg(
        "Gagal menghubungi server autentikasi. Periksa koneksi internet Anda."
      );
    } else {
      recordFailure("Username atau password salah.");
    }
  };

  return (
    <div className="min-h-screen bg-[#F1F5F9] flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      {/* Subtle Brand Background Shapes */}
      <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-emerald-500/10 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-28 -left-28 w-[420px] h-[420px] rounded-full bg-[#0F2933]/10 blur-2xl" />

      <div className="max-w-4xl w-full bg-white rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden grid grid-cols-1 md:grid-cols-12 relative z-10">
        {/* Left Deep Navy & Emerald Brand Panel */}
        <div className="md:col-span-5 bg-gradient-to-br from-[#0F2933] via-[#133B49] to-emerald-900 text-white p-7 sm:p-8 pb-0 sm:pb-0 flex flex-col justify-between relative overflow-hidden">
          {/* Decorative Corner Rings */}
          <svg
            className="pointer-events-none absolute -top-10 -right-10 w-40 h-40 text-emerald-400/15"
            viewBox="0 0 160 160"
            fill="none"
          >
            <circle cx="120" cy="40" r="35" stroke="currentColor" strokeWidth="6" />
            <circle cx="120" cy="40" r="55" stroke="currentColor" strokeWidth="6" />
            <circle cx="120" cy="40" r="75" stroke="currentColor" strokeWidth="6" />
            <circle cx="120" cy="40" r="95" stroke="currentColor" strokeWidth="6" />
          </svg>

          <div className="space-y-5 z-10">
            {/* Official KELOKRA Logo (Unchanged) */}
            <div className="flex items-center gap-3">
              <div className="inline-block bg-white rounded-2xl px-4 py-2.5 shadow-md">
                <img
                  src="/kelokra-logo.png"
                  alt="KELOKRA Logo"
                  className="h-8 w-auto object-contain"
                />
              </div>
              <div className="leading-tight">
                <p className="text-xs font-semibold text-emerald-300">
                  Point of Sale System
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <h1 className="text-2xl sm:text-[28px] font-extrabold leading-tight tracking-tight">
                Selamat Datang di
                <span className="block mt-0.5">
                  <span className="text-emerald-400">KELOKRA</span> WASH
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
                Kelola bisnis Anda dengan lebih mudah, cepat dan efisien.
              </p>
            </div>

            <ul className="space-y-3 pt-1 text-xs sm:text-sm text-white font-semibold">
              <li className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                  <Zap className="w-4 h-4 text-emerald-300" />
                </span>
                <span>Transaksi Cepat</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                  <BarChart3 className="w-4 h-4 text-emerald-300" />
                </span>
                <span>Laporan Real-time</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 text-emerald-300" />
                </span>
                <span>Aman &amp; Terpercaya</span>
              </li>
            </ul>
          </div>

          {/* Bottom POS Monitor & Thermal Receipt Printer Illustration */}
          <div className="pt-6 z-10 flex justify-center">
            <svg
              viewBox="0 0 320 145"
              className="w-full max-w-[290px] h-auto drop-shadow-lg"
              fill="none"
            >
              {/* Counter base shadow */}
              <ellipse cx="165" cy="138" rx="145" ry="6" fill="#07151B" fillOpacity="0.55" />
              {/* Small Potted Plant */}
              <path
                d="M52 94C46 82 38 78 38 78C38 78 44 68 53 77C53 64 60 58 60 58C60 58 66 67 63 79C71 71 78 76 78 76C78 76 72 85 64 94H52Z"
                fill="#10B981"
              />
              <rect x="44" y="94" width="28" height="34" rx="6" fill="#E2E8F0" />
              <rect x="44" y="94" width="28" height="7" rx="3" fill="#CBD5E1" />
              {/* Cash Drawer Base */}
              <rect x="92" y="114" width="122" height="22" rx="4" fill="#1E293B" />
              <rect x="100" y="121" width="106" height="8" rx="2" fill="#0F172A" />
              {/* Monitor Stand */}
              <path d="M142 94H164L170 114H136L142 94Z" fill="#334155" />
              {/* Tilted POS Touchscreen Monitor */}
              <rect
                x="96"
                y="18"
                width="114"
                height="78"
                rx="10"
                fill="#1E293B"
                stroke="#475569"
                strokeWidth="2"
              />
              <rect x="104" y="25" width="98" height="64" rx="6" fill="#F8FAFC" />
              {/* Screen UI Grid */}
              <rect x="110" y="31" width="22" height="4" rx="2" fill="#10B981" />
              <rect x="110" y="40" width="24" height="16" rx="3" fill="#E2E8F0" />
              <rect x="139" y="40" width="24" height="16" rx="3" fill="#E2E8F0" />
              <rect x="168" y="40" width="24" height="16" rx="3" fill="#E2E8F0" />
              <rect x="110" y="61" width="24" height="16" rx="3" fill="#E2E8F0" />
              <rect x="139" y="61" width="24" height="16" rx="3" fill="#E2E8F0" />
              <rect x="168" y="61" width="28" height="18" rx="4" fill="#10B981" />
              <circle cx="182" cy="70" r="4" fill="white" />
              {/* Thermal Receipt Printer */}
              <path
                d="M242 52C242 48 245 45 249 45H277C281 45 284 48 284 52V78H242V52Z"
                fill="#F8FAFC"
              />
              <line x1="249" y1="54" x2="275" y2="54" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="249" y1="61" x2="271" y2="61" stroke="#CBD5E1" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="249" y1="68" x2="277" y2="68" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" />
              <rect x="228" y="75" width="70" height="60" rx="8" fill="#1E293B" />
              <rect x="234" y="74" width="58" height="5" rx="2" fill="#0F172A" />
              <rect x="234" y="96" width="58" height="4" rx="2" fill="#334155" />
              <circle cx="284" cy="86" r="2.5" fill="#10B981" />
            </svg>
          </div>
        </div>

        {/* Right Login Form Panel */}
        <div className="md:col-span-7 p-7 sm:p-10 flex flex-col justify-between space-y-6 relative">
          <div className="space-y-6">
            {/* Top Brand Badge & Heading */}
            <div className="flex flex-col items-center sm:items-start text-center sm:text-left space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center shadow-xs self-center">
                <img
                  src="/kelokra-logo.png"
                  alt="KELOKRA"
                  className="h-6 w-auto object-contain"
                />
              </div>
              <div className="w-full">
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F2933]">
                  Masuk ke Akun Anda
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  Akses sistem Kelokra untuk mengelola bisnis Anda.
                </p>
              </div>
            </div>

            {externalNotice && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>{externalNotice}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#0F2933] mb-1.5">
                  <User className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Username</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoFocus
                    autoComplete="username"
                    required
                    disabled={lockSecondsLeft > 0}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username..."
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-[#0F2933] focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 focus:bg-white transition disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#0F2933] mb-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Password</span>
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    disabled={lockSecondsLeft > 0}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password..."
                    className="w-full pl-10 pr-11 py-3 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-[#0F2933] focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 focus:bg-white transition disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword
                        ? "Sembunyikan password"
                        : "Tampilkan password"
                    }
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0F2933]"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-600 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {lockSecondsLeft > 0
                      ? `Terlalu banyak percobaan gagal. Silakan tunggu ${lockSecondsLeft} detik.`
                      : errorMsg}
                  </span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || lockSecondsLeft > 0}
                className="w-full py-3.5 px-5 rounded-xl bg-[#10B981] hover:bg-emerald-600 disabled:bg-slate-300 text-white font-extrabold text-sm shadow-md transition flex items-center justify-center gap-2"
              >
                <span>
                  {lockSecondsLeft > 0
                    ? `Terkunci (${lockSecondsLeft}d)`
                    : isSubmitting
                    ? "Memeriksa Akun..."
                    : "Login Sekarang"}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {/* Version Divider */}
            <div className="flex items-center gap-3 pt-1">
              <div className="h-px bg-slate-200 flex-1" />
              <span className="text-[11px] font-semibold text-slate-400">
                Kelokra WASH v1.0
              </span>
              <div className="h-px bg-slate-200 flex-1" />
            </div>
          </div>

          {/* Bottom Help & Brand Footer */}
          <div className="pt-2 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <a
                href="https://wa.me/6285764067575"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2.5 group"
              >
                <span className="w-8 h-8 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0 group-hover:bg-emerald-500 group-hover:text-white transition">
                  <Headset className="w-4 h-4" />
                </span>
                <span className="text-[11px] leading-tight">
                  <span className="block text-slate-500">Butuh bantuan?</span>
                  <span className="font-extrabold text-[#0F2933] group-hover:text-emerald-600 transition">
                    Hubungi tim kami
                  </span>
                </span>
              </a>

              <div className="flex items-center gap-2.5">
                <span className="text-sm font-extrabold text-[#0F2933]">
                  Kelokra
                </span>
                <span className="h-6 w-px bg-slate-200" />
                <span className="text-[10px] text-slate-500 leading-tight">
                  Solusi Kasir Modern
                  <span className="block">untuk Bisnis Anda</span>
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-center sm:justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500">
              <a
                href="https://wa.me/6285764067575"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-emerald-600 hover:underline"
              >
                WA: 085764067575
              </a>
              <a
                href="https://instagram.com/kelokra.web.id"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-emerald-600 hover:underline"
              >
                IG: @kelokra.web.id
              </a>
              <a
                href="mailto:kelokra@gmail.com"
                className="font-bold text-emerald-600 hover:underline"
              >
                kelokra@gmail.com
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
