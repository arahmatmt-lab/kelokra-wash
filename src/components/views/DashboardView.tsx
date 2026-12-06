"use client";

import React, { useState } from "react";
import {
  TrendingUp,
  ShoppingBag,
  PackageCheck,
  Wallet,
  ArrowRight,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Sparkles,
  PackagePlus,
  Users,
  MessageCircle,
  Plus,
  Tag,
  WashingMachine,
} from "lucide-react";
import { Customer, Product, SaleTransaction, UserRole } from "@/types/nextpos";
import { HOURLY_SALES_CHART } from "@/lib/initial-data";
import {
  formatDateTimeLabel,
  formatIDR,
  getLaundryStatusMeta,
} from "@/lib/format";

interface DashboardViewProps {
  userName: string;
  userRole?: UserRole;
  products: Product[];
  sales: SaleTransaction[];
  customers?: Customer[];
  canUsePos?: boolean;
  onNavigate: (menu: string) => void;
}

export function DashboardView({
  userName,
  userRole = "OWNER",
  products,
  sales,
  customers = [],
  canUsePos = true,
  onNavigate,
}: DashboardViewProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number>(3);

  const completedSales = sales.filter((s) => s.status === "COMPLETED");

  const totalSalesToday = completedSales.reduce(
    (acc, s) => acc + s.grandTotal,
    0
  );
  const totalTransactionsToday = completedSales.length;

  // Laundry-specific KPIs (Menu A)
  const ordersInProcess = completedSales.filter((s) =>
    ["DITERIMA", "DIPROSES", "PENGERINGAN", "PENYETRIKAAN"].includes(
      s.laundryStatus || "DITERIMA"
    )
  ).length;

  const ordersReadyToPickUp = completedSales.filter(
    (s) => s.laundryStatus === "SIAP_DIAMBIL"
  ).length;

  const ordersOverdue = completedSales.filter((s) => {
    const st = s.laundryStatus || "DITERIMA";
    if (st === "SUDAH_DIAMBIL" || st === "SIAP_DIAMBIL") return false;
    if (!s.estimatedReadyAt) return false;
    const due = new Date(s.estimatedReadyAt).getTime();
    return !Number.isNaN(due) && Date.now() > due;
  }).length;

  const netProfitToday = completedSales.reduce(
    (acc, s) => acc + s.netProfit,
    0
  );

  const topProducts = [...products]
    .filter((p) => p.itemType !== "SUPPLY" && p.soldCount > 0)
    .sort((a, b) => b.soldCount - a.soldCount)
    .slice(0, 4);

  const lowStockProducts = products.filter(
    (p) => p.itemType === "SUPPLY" && p.stock <= p.minStock
  );

  // Dynamically bucket sales into hourly chart slots
  const dynamicHourlyChart = HOURLY_SALES_CHART.map((slot) => {
    const slotHour = parseInt(slot.hour.split(".")[0], 10);
    const bucketTotal = completedSales.reduce((sum, tx) => {
      const txHour = new Date(tx.createdAt).getHours();
      if (Math.abs(txHour - slotHour) <= 1) {
        return sum + tx.grandTotal;
      }
      return sum;
    }, 0);
    return {
      ...slot,
      today: bucketTotal,
    };
  });

  const maxDataVal = Math.max(
    ...dynamicHourlyChart.map((d) => Math.max(d.today, d.yesterday)),
    100000
  );
  const maxVal = Math.ceil(maxDataVal / 100000) * 100000;
  const chartWidth = 600;
  const chartHeight = 190;

  const pointsToday = dynamicHourlyChart.map((d, idx) => {
    const x =
      35 + (idx * (chartWidth - 70)) / (dynamicHourlyChart.length - 1);
    const y = chartHeight - 25 - (d.today / maxVal) * (chartHeight - 50);
    return { x, y, ...d };
  });
  const pointsYesterday = dynamicHourlyChart.map((d, idx) => {
    const x =
      35 + (idx * (chartWidth - 70)) / (dynamicHourlyChart.length - 1);
    const y = chartHeight - 25 - (d.yesterday / maxVal) * (chartHeight - 50);
    return { x, y, ...d };
  });

  const linePathToday = pointsToday
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x} ${p.y}`)
    .join(" ");
  const areaPathToday = `${linePathToday} L ${
    pointsToday[pointsToday.length - 1].x
  } ${chartHeight - 25} L ${pointsToday[0].x} ${chartHeight - 25} Z`;

  const linePathYesterday = pointsYesterday
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x} ${p.y}`)
    .join(" ");

  const activePoint = pointsToday[hoveredIndex] || pointsToday[3];

  return (
    <div className="space-y-6">
      {/* Hero Greeting Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-white via-emerald-50/40 to-emerald-100/60 border border-slate-200/80 p-6 sm:p-7 shadow-soft flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2.5 z-10 max-w-xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            <span>KELOKRA WASH — Sistem Kasir &amp; Manajemen Laundry</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-800 tracking-tight">
            Selamat datang, {userName.split(" ")[0]}!{" "}
            <span className="inline-block">🧺</span>
          </h1>
          <p className="text-slate-600 text-sm sm:text-base">
            Catat cucian masuk, jadwalkan pengambilan, pantau proses laundry, dan kirim notifikasi WhatsApp otomatis ke pemesan.
          </p>
          {/* Tampilan HP (< 640px): 1 Tombol Utama Penuh + 2 Kartu Grid Rapi */}
          <div className="pt-2 sm:hidden space-y-3">
            {canUsePos && (
              <button
                type="button"
                onClick={() => onNavigate("pos")}
                className="w-full px-4 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 active:scale-[0.99] text-white font-bold text-[15px] shadow-sm transition flex items-center justify-between gap-3"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Plus className="w-5 h-5 stroke-[2.5] shrink-0" />
                  <span>Transaksi Laundry Baru</span>
                </span>
                <span className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onNavigate("orders")}
                className={`${
                  userRole === "CASHIER" ? "col-span-2" : ""
                } p-4 rounded-2xl bg-navy-800 hover:bg-navy-900 active:scale-[0.98] text-white text-left transition flex flex-col justify-between gap-4 min-h-[110px] shadow-sm`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <WashingMachine className="w-6 h-6 text-white/95 shrink-0" />
                  <span className="min-w-[28px] h-7 px-2 rounded-full bg-emerald-400 text-[#0F2933] text-xs font-extrabold inline-flex items-center justify-center">
                    {ordersInProcess}
                  </span>
                </div>
                <span className="text-sm font-bold leading-snug">
                  Tracking
                  <br />
                  Pesanan
                </span>
              </button>

              {userRole !== "CASHIER" && (
                <button
                  type="button"
                  onClick={() => onNavigate("products")}
                  className="p-4 rounded-2xl bg-white hover:bg-slate-50 active:scale-[0.98] text-navy-800 border border-slate-200 text-left transition flex flex-col justify-between gap-4 min-h-[110px] shadow-xs"
                >
                  <Tag className="w-6 h-6 text-emerald-600 shrink-0" />
                  <span className="text-sm font-bold leading-snug">
                    Layanan &amp;
                    <br />
                    Harga
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Tampilan Tablet & Desktop (>= 640px) */}
          <div className="pt-2 hidden sm:flex flex-wrap items-center gap-3">
            {canUsePos && (
              <button
                type="button"
                onClick={() => onNavigate("pos")}
                className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-semibold text-sm shadow-sm transition flex items-center gap-2"
              >
                <span>+ Transaksi Laundry Baru</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate("orders")}
              className="px-4 py-2.5 rounded-xl bg-navy-800 hover:bg-navy-900 text-white font-semibold text-sm transition inline-flex items-center gap-2"
            >
              <WashingMachine className="w-4 h-4 text-emerald-400" />
              <span>Tracking Pesanan ({ordersInProcess})</span>
            </button>
            {userRole !== "CASHIER" && (
              <button
                type="button"
                onClick={() => onNavigate("products")}
                className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-navy-800 border border-slate-200 font-semibold text-sm transition inline-flex items-center gap-2"
              >
                <Tag className="w-4 h-4 text-emerald-600" />
                <span>Layanan &amp; Harga</span>
              </button>
            )}
          </div>
        </div>

        {/* Illustrated Cashier & Laundry Mascot */}
        <div className="hidden lg:flex items-center justify-end relative pr-4 select-none">
          <svg width="240" height="135" viewBox="0 0 240 135" fill="none">
            <circle cx="170" cy="75" r="55" fill="#10B981" fillOpacity="0.14" />
            <circle cx="115" cy="30" r="14" fill="#FFFFFF" stroke="#10B981" strokeWidth="1.5" />
            <path d="M111 30L114 33L120 27" stroke="#10B981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="65" y="65" width="44" height="32" rx="8" fill="#FFFFFF" stroke="#0F2933" strokeWidth="1.8" />
            <path d="M74 77H98" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M74 85H90" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="170" cy="42" r="18" fill="#FDE68A" stroke="#0F2933" strokeWidth="2" />
            <path d="M153 38C153 27 161 21 171 21C181 21 188 28 188 38C182 34 162 34 153 38Z" fill="#0F2933" />
            <path d="M142 125C142 96 154 82 170 82C186 82 198 96 198 125H142Z" fill="#10B981" stroke="#0F2933" strokeWidth="2" />
            <rect x="155" y="92" width="30" height="33" rx="4" fill="#0F2933" />
            <circle cx="212" cy="48" r="15" fill="#FFFFFF" stroke="#10B981" strokeWidth="1.5" />
            <text x="205" y="53" fill="#10B981" fontSize="12" fontWeight="bold">Kg</text>
          </svg>
        </div>
      </div>

      {/* Menu A — Laundry KPI Cards Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {/* Card 1: Total Pendapatan Hari Ini */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card">
          <div className="flex items-center justify-between mb-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-600">
              <Wallet className="w-4 h-4" />
            </div>
            <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
              Hari Ini
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500">Total Pendapatan</p>
          <p className="text-lg sm:text-xl font-extrabold text-navy-800 mt-0.5">
            {formatIDR(totalSalesToday)}
          </p>
        </div>

        {/* Card 2: Jumlah Transaksi */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card">
          <div className="flex items-center justify-between mb-2">
            <div className="w-9 h-9 rounded-xl bg-sky-500/10 flex items-center justify-center text-sky-600">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <span className="text-[10px] font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded-full">
              Nota
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500">Transaksi Hari Ini</p>
          <p className="text-lg sm:text-xl font-extrabold text-navy-800 mt-0.5">
            {totalTransactionsToday}
          </p>
        </div>

        {/* Card 3: Sedang Diproses */}
        <div
          onClick={() => onNavigate("orders")}
          className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card cursor-pointer hover:border-sky-400 transition"
        >
          <div className="flex items-center justify-between mb-2">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-600">
              <Clock className="w-4 h-4" />
            </div>
            <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">
              Proses
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500">Sedang Diproses</p>
          <p className="text-lg sm:text-xl font-extrabold text-navy-800 mt-0.5">
            {ordersInProcess}
          </p>
        </div>

        {/* Card 4: Siap Diambil */}
        <div
          onClick={() => onNavigate("orders")}
          className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-card cursor-pointer hover:border-emerald-500 transition"
        >
          <div className="flex items-center justify-between mb-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center text-emerald-600">
              <PackageCheck className="w-4 h-4" />
            </div>
            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
              Selesai
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500">Siap Diambil</p>
          <p className="text-lg sm:text-xl font-extrabold text-emerald-600 mt-0.5">
            {ordersReadyToPickUp}
          </p>
        </div>

        {/* Card 5: Pesanan Terlambat */}
        <div
          onClick={() => onNavigate("orders")}
          className="bg-white rounded-2xl border border-rose-200/80 p-4 shadow-card cursor-pointer hover:border-rose-400 transition"
        >
          <div className="flex items-center justify-between mb-2">
            <div className="w-9 h-9 rounded-xl bg-rose-500/10 flex items-center justify-center text-rose-600">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full">
              Alert
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500">Pesanan Terlambat</p>
          <p className="text-lg sm:text-xl font-extrabold text-rose-600 mt-0.5">
            {ordersOverdue}
          </p>
        </div>

        {/* Card 6: Jumlah Pelanggan atau Laba Bersih */}
        {userRole === "CASHIER" ? (
          <div
            onClick={() => onNavigate("customers")}
            className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card cursor-pointer"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/10 flex items-center justify-center text-indigo-600">
                <Users className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">
                Member
              </span>
            </div>
            <p className="text-xs font-medium text-slate-500">Total Pelanggan</p>
            <p className="text-lg sm:text-xl font-extrabold text-navy-800 mt-0.5">
              {customers.length}
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card">
            <div className="flex items-center justify-between mb-2">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center text-emerald-600">
                <TrendingUp className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                {customers.length} Pelanggan
              </span>
            </div>
            <p className="text-xs font-medium text-slate-500">Laba Bersih</p>
            <p className="text-lg sm:text-xl font-extrabold text-navy-800 mt-0.5">
              {formatIDR(netProfitToday)}
            </p>
          </div>
        )}
      </div>

      {/* Main Chart + Best-Selling Services Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Tren Pendapatan Laundry Chart (2 Columns) */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-card flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-navy-800">
                Tren Pendapatan Laundry
              </h2>
              <p className="text-xs text-slate-500">
                Grafik pergerakan transaksi laundry harian per jam
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-medium">
              <span className="flex items-center gap-1.5 text-navy-800">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                Hari ini
              </span>
              <span className="flex items-center gap-1.5 text-slate-500">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-300 inline-block" />
                Kemarin
              </span>
            </div>
          </div>

          <div className="relative w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full h-52 sm:h-56 overflow-visible"
            >
              <defs>
                <linearGradient id="emeraldArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {[0, 0.33, 0.66, 1].map((ratio, idx) => {
                const val = Math.round(maxVal * ratio);
                const y = chartHeight - 25 - ratio * (chartHeight - 50);
                return (
                  <g key={idx}>
                    <line
                      x1="30"
                      y1={y}
                      x2={chartWidth - 15}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    <text
                      x="0"
                      y={y + 4}
                      fill="#64748B"
                      fontSize="9.5"
                      fontWeight="500"
                    >
                      {val === 0 ? "0" : `${Math.round(val / 1000)}rb`}
                    </text>
                  </g>
                );
              })}

              <path
                d={linePathYesterday}
                fill="none"
                stroke="#CBD5E1"
                strokeWidth="2"
                strokeDasharray="5 5"
              />

              <path d={areaPathToday} fill="url(#emeraldArea)" />
              <path
                d={linePathToday}
                fill="none"
                stroke="#10B981"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              <line
                x1={activePoint.x}
                y1={activePoint.y}
                x2={activePoint.x}
                y2={chartHeight - 25}
                stroke="#10B981"
                strokeDasharray="3 3"
                strokeWidth="1.5"
              />

              {pointsToday.map((pt, idx) => (
                <g
                  key={pt.hour}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIndex(idx)}
                  onClick={() => setHoveredIndex(idx)}
                >
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={hoveredIndex === idx ? 6 : 4}
                    fill={hoveredIndex === idx ? "#10B981" : "#FFFFFF"}
                    stroke="#10B981"
                    strokeWidth="2.5"
                  />
                  <text
                    x={pt.x}
                    y={chartHeight - 6}
                    textAnchor="middle"
                    fill={hoveredIndex === idx ? "#0F2933" : "#64748B"}
                    fontSize="10.5"
                    fontWeight={hoveredIndex === idx ? "700" : "500"}
                  >
                    {pt.hour}
                  </text>
                </g>
              ))}

              <g
                transform={`translate(${Math.min(
                  Math.max(activePoint.x - 68, 35),
                  chartWidth - 150
                )}, ${Math.max(activePoint.y - 54, 4)})`}
              >
                <rect
                  width="136"
                  height="42"
                  rx="8"
                  fill="#FFFFFF"
                  stroke="#E2E8F0"
                  strokeWidth="1.5"
                />
                <text
                  x="68"
                  y="18"
                  textAnchor="middle"
                  fill="#0F2933"
                  fontSize="11.5"
                  fontWeight="800"
                >
                  {formatIDR(activePoint.today)}
                </text>
                <text
                  x="68"
                  y="33"
                  textAnchor="middle"
                  fill="#64748B"
                  fontSize="10"
                  fontWeight="500"
                >
                  Pukul {activePoint.hour}
                </text>
              </g>
            </svg>
          </div>
        </div>

        {/* Statistik Layanan Paling Banyak Digunakan */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base sm:text-lg font-bold text-navy-800">
                Layanan Terpopuler
              </h2>
              <button
                onClick={() => onNavigate("products")}
                className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 flex items-center gap-1"
              >
                <span>Kelola Layanan</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {topProducts.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                  <PackagePlus className="w-6 h-6" />
                </div>
                <p className="text-xs font-bold text-slate-500">
                  Belum ada statistik layanan laundry
                </p>
                <p className="text-xs text-slate-400">
                  Mulai catat pesanan cucian pertama Anda di menu Transaksi Laundry.
                </p>
                <button
                  onClick={() => onNavigate("pos")}
                  className="px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold hover:bg-emerald-100 transition"
                >
                  + Buat Transaksi Laundry
                </button>
              </div>
            ) : (
              <div className="space-y-3.5">
                {topProducts.map((item, idx) => (
                  <div
                    key={item.id}
                    onClick={() => onNavigate("pos")}
                    className="flex items-center gap-3.5 p-2.5 rounded-xl hover:bg-slate-50 transition cursor-pointer border border-transparent hover:border-slate-200/70"
                  >
                    <span
                      className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                        idx === 0
                          ? "bg-amber-100 text-amber-800"
                          : idx === 1
                          ? "bg-slate-200 text-slate-700"
                          : idx === 2
                          ? "bg-orange-100 text-orange-800"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-navy-800 truncate">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500 font-medium">
                        {item.category || "Layanan"} • {item.soldCount}{" "}
                        {item.unit} dipesan •{" "}
                        <span className="text-emerald-600 font-semibold">
                          {formatIDR(item.sellingPrice)}
                        </span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {lowStockProducts.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-100">
              <div
                onClick={() => onNavigate("inventory")}
                className="flex items-center justify-between p-3 rounded-xl bg-amber-50/90 border border-amber-200/70 cursor-pointer hover:bg-amber-100/70 transition"
              >
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="text-xs font-semibold text-amber-900">
                    {lowStockProducts.length} bahan laundry menipis (deterjen/parfum)
                  </span>
                </div>
                <span className="text-xs font-bold text-amber-700 underline">
                  Cek Stok
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Laundry Transactions Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-navy-800">
              Pesanan &amp; Transaksi Laundry Terbaru
            </h2>
            <p className="text-xs text-slate-500">
              Pantau nama pemesan, nomor WA, jadwal kapan diambil, dan status cucian
            </p>
          </div>
          <button
            onClick={() => onNavigate("orders")}
            className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 flex items-center gap-1"
          >
            <span>Buka Tracking Pesanan</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {sales.length === 0 ? (
          <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 rounded-2xl">
            <p className="text-sm font-bold text-slate-500">
              Belum ada pesanan laundry tercatat
            </p>
            <p className="text-xs text-slate-400">
              Pesanan yang Anda buat di menu Transaksi Laundry akan tampil di sini.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List (< 640px) — Rapi tanpa teks terpotong/bertumpuk */}
            <div className="sm:hidden space-y-3">
              {sales.slice(0, 6).map((tx) => {
                const stMeta = getLaundryStatusMeta(tx.laundryStatus);
                const deliveryLabel =
                  tx.deliveryType === "DELIVERY"
                    ? "Layanan Antar"
                    : tx.deliveryType === "PICKUP_DELIVERY"
                    ? "Layanan Jemput"
                    : "Ambil di Outlet";
                return (
                  <div
                    key={tx.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                      <span className="font-bold text-navy-800 font-mono text-xs whitespace-nowrap">
                        {tx.invoiceNumber}
                      </span>
                      <span
                        className={`inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${stMeta.badgeClass}`}
                      >
                        {stMeta.label}
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-extrabold text-navy-800 truncate">
                          {tx.customerName}
                        </p>
                        <p className="text-[11px] text-emerald-700 font-semibold">
                          {tx.customerPhone || "-"}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-extrabold text-navy-800">
                          {formatIDR(tx.grandTotal)}
                        </p>
                        <p
                          className={`text-[10px] font-bold ${
                            (tx.remainingBalance || 0) > 0
                              ? "text-rose-600"
                              : "text-emerald-600"
                          }`}
                        >
                          {tx.paymentStatus || "LUNAS"}{" "}
                          {(tx.remainingBalance || 0) > 0
                            ? `(Sisa ${formatIDR(tx.remainingBalance || 0)})`
                            : `(${tx.paymentMethod})`}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600">
                      <span className="font-semibold text-navy-800">
                        {tx.estimatedReadyLabel ||
                          formatDateTimeLabel(tx.estimatedReadyAt)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-semibold">
                        {deliveryLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop & Tablet Table (>= 640px) */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full min-w-[680px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase whitespace-nowrap">
                    <th className="py-3 px-3">No. Invoice</th>
                    <th className="py-3 px-3">Pemesan &amp; No. WA</th>
                    <th className="py-3 px-3">Kapan Diambil</th>
                    <th className="py-3 px-3">Status Cucian</th>
                    <th className="py-3 px-3">Total &amp; Bayar</th>
                    <th className="py-3 px-3">Pengambilan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {sales.slice(0, 6).map((tx) => {
                    const stMeta = getLaundryStatusMeta(tx.laundryStatus);
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-3 font-bold text-navy-800 font-mono text-xs whitespace-nowrap">
                          {tx.invoiceNumber}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <p className="font-extrabold text-navy-800 text-xs">
                            {tx.customerName}
                          </p>
                          <p className="text-[11px] text-emerald-700 font-semibold">
                            {tx.customerPhone || "-"}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-xs font-bold text-navy-800 whitespace-nowrap">
                          {tx.estimatedReadyLabel ||
                            formatDateTimeLabel(tx.estimatedReadyAt)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center whitespace-nowrap px-3 py-1 rounded-full text-xs font-extrabold border ${stMeta.badgeClass}`}
                          >
                            {stMeta.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <p className="font-extrabold text-navy-800 text-xs">
                            {formatIDR(tx.grandTotal)}
                          </p>
                          <p
                            className={`text-[10px] font-bold ${
                              (tx.remainingBalance || 0) > 0
                                ? "text-rose-600"
                                : "text-emerald-600"
                            }`}
                          >
                            {tx.paymentStatus || "LUNAS"}{" "}
                            {(tx.remainingBalance || 0) > 0
                              ? `(Sisa ${formatIDR(tx.remainingBalance || 0)})`
                              : `(${tx.paymentMethod})`}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                          {tx.deliveryType === "DELIVERY"
                            ? "Layanan Antar"
                            : tx.deliveryType === "PICKUP_DELIVERY"
                            ? "Layanan Jemput"
                            : "Ambil di Outlet"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
