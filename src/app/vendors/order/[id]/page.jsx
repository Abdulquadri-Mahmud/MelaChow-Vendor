"use client";

import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Capacitor, registerPlugin } from "@capacitor/core";
import toast from "react-hot-toast";
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Bike,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Mail,
  MapPin,
  Navigation,
  Package,
  PackageCheck,
  Phone,
  Printer,
  RefreshCw,
  ShieldCheck,
  Star,
  StickyNote,
  Tag,
  Truck,
  User,
  Wallet,
} from "lucide-react";

import { getVendorOrderById } from "@/app/lib/vendorApi";
import { useVendorProfile } from "@/app/context/VendorProfileContext";
import {
  money,
  orderReceipt,
  statusLabel,
  statusOf,
} from "@/app/lib/orderReceipt.mjs";
import OrderActions from "@/app/components/order/OrderActions";
import PickupCodeControl from "@/app/components/order/PickupCodeControl";

const addressText = (address) =>
  typeof address === "string"
    ? address
    : [
        address?.formattedAddress ||
          address?.fullAddress ||
          address?.address ||
          address?.street,
        address?.city?.name || address?.city,
        address?.state?.name || address?.state,
      ]
        .filter((value) => typeof value === "string" && value.trim())
        .join(", ");

const formatLagosDateTime = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  });
};

const formatActorLabel = (actor) => {
  if (!actor) return null;
  const normalized = String(actor).toLowerCase();
  if (normalized === "customer") return "Customer";
  if (normalized.includes("samka")) return "Samka Logistics";
  if (normalized.includes("vendor")) return "Store";
  if (normalized.includes("rider")) return "Rider";
  if (normalized.includes("admin")) return "Admin";
  if (normalized.includes("system")) return "System";
  return actor;
};

const formatProviderLabel = (provider, deliveryManagedBy) => {
  if (provider === "samka") return "Samka Logistics";
  if (provider === "melachow") return "MelaChow Rider";
  if (deliveryManagedBy === "vendor") return "Store Self-Delivery";
  return "Platform Dispatch";
};

const riderInitials = (name) => {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "DR";
  return parts
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
};

const ReceiptPrinter = registerPlugin("ReceiptPrinter");

export default function VendorOrderDetails() {
  const { id } = useParams();
  const router = useRouter();
  const { vendorProfile } = useVendorProfile();

  const {
    data: order,
    isPending,
    isError,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["vendor-order", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const result = await getVendorOrderById(id);
      const value = result.data || result.vendorOrder || result;
      if (!value?._id && !value?.id) {
        throw new Error("Order details were not returned.");
      }
      return value;
    },
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });

  const printReceipt = async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        await ReceiptPrinter.print({
          name: `MelaChow receipt ${order?.userOrderId?.orderId || id}`,
        });
      } catch (error) {
        console.error("Could not open Android printing:", error);
        toast.error("Could not open printing on this device.");
      }
      return;
    }
    window.print();
  };

  if (isPending && !order) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col items-center justify-center rounded-2xl border border-zinc-200/90 bg-white px-6 py-20 text-center dark:border-zinc-800 dark:bg-zinc-900">
        <Loader2 size={28} className="animate-spin text-orange-500" />
        <p className="mt-3 text-sm font-semibold text-zinc-600 dark:text-zinc-400">
          Loading order receipt...
        </p>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <div className="flex flex-col items-center rounded-2xl border border-zinc-200/90 bg-white p-8 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <AlertCircle size={28} className="text-rose-500" />
          <h1 className="mt-3 text-lg font-bold text-zinc-900 dark:text-white">
            We couldn&apos;t load this order
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Check your internet connection and try again.
          </p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => refetch()}
              className="min-h-[42px] rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => router.push("/vendors/order")}
              className="min-h-[42px] rounded-xl border border-zinc-200 bg-white px-5 py-2.5 text-sm font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
            >
              Back to Orders
            </button>
          </div>
        </div>
      </div>
    );
  }

  const receipt = orderReceipt(order);
  const status = statusOf(order);
  const placedText = formatLagosDateTime(order.createdAt) || "Date not recorded";
  const updatedText = formatLagosDateTime(receipt.updatedAt);
  const address = addressText(receipt.address);
  const ready = ["ready_for_pickup", "rider_assigned"].includes(status);
  const isDelivered = ["delivered", "completed"].includes(status);
  const isCancelled = ["cancelled", "failed", "refunded"].includes(status);
  const isInTransit = status === "out_for_delivery";
  const providerLabel = formatProviderLabel(
    receipt.rider?.provider || receipt.logistics?.provider,
    vendorProfile?.deliveryManagedBy
  );

  const riderStageText = isDelivered
    ? "Accepted & delivered this order"
    : isInTransit
      ? "Picked up & delivering to customer"
      : receipt.logistics?.externalStatusLabel ||
        (status === "rider_assigned"
          ? "Accepted offer & heading to store"
          : status === "ready_for_pickup"
            ? "Waiting for a nearby rider to accept"
            : "Rider is assigned once order is marked ready");

  const adjustment =
    receipt.customerTotal != null &&
    receipt.itemsSubtotal != null &&
    receipt.deliveryFee != null &&
    receipt.serviceFee != null
      ? Math.round(
          (receipt.customerTotal -
            receipt.itemsSubtotal -
            receipt.deliveryFee -
            receipt.serviceFee) *
            100
        ) / 100
      : null;

  const hasPromoTag = Boolean(
    receipt.freeDeliveryPromo?.applied ||
      receipt.vendorDeliveryPromo?.applied ||
      receipt.appliedDiscount?.code ||
      receipt.appliedDiscount?.amount
  );

  return (
    <div className="mx-auto max-w-[1280px] pb-12 pt-1 font-sans text-zinc-900 dark:text-zinc-100 sm:pt-2">
      <div className="space-y-5">
        {/* Top Action Bar (sits cleanly below VendorDashboardHeader) */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200/90 bg-white px-4 py-3 shadow-sm print:hidden dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.push("/vendors/order")}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm font-semibold text-zinc-700 transition hover:border-orange-300 hover:bg-orange-50/70 hover:text-orange-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-orange-500/40 dark:hover:text-orange-300"
            >
              <ArrowLeft size={16} />
              <span>All Orders</span>
            </button>
            <div className="hidden sm:block">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Order Details
              </p>
              <p className="text-sm font-bold text-zinc-900 dark:text-white">
                #{receipt.code}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isFetching}
              onClick={() => refetch()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-55 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <RefreshCw size={15} className={isFetching ? "animate-spin" : ""} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={printReceipt}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-orange-600/20 transition hover:bg-orange-700 dark:bg-orange-600 dark:hover:bg-orange-500"
            >
              <Printer size={15} />
              <span>Print Receipt</span>
            </button>
          </div>
        </header>

        {isError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 print:hidden dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
          >
            <AlertCircle size={15} />
            <span>
              Could not refresh this order. Showing the last loaded details.
            </span>
          </div>
        )}

        {/* Top Pickup Code Banner for Ready Orders */}
        {ready && vendorProfile?.deliveryManagedBy === "admin" && (
          <div className="print:hidden">
            <PickupCodeControl
              orderId={receipt.id}
              orderReference={`${receipt.code}:${String(receipt.id || "").slice(0, 8)}`}
            />
          </div>
        )}

        {/* Main 12-Col Grid */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* LEFT: FULL RECEIPT + ORDER TIMELINE (8 COLS) */}
          <div className="space-y-5 lg:col-span-8">
            <article className="overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <header className="border-b border-dashed border-orange-200 bg-orange-50/70 p-5 sm:p-6 dark:border-orange-500/30 dark:bg-orange-500/10">
                <p className="text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-400">
                  {vendorProfile?.storeName ||
                    vendorProfile?.restaurantName ||
                    "MelaChow"}{" "}
                  · Order Receipt
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
                    #{receipt.code}
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                      isDelivered
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                        : isCancelled
                          ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                          : "border-orange-200 bg-white text-orange-700 dark:border-orange-500/30 dark:bg-zinc-900 dark:text-orange-300"
                    }`}
                  >
                    {statusLabel(status)}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={12} />
                    Placed {placedText}
                  </span>
                  {updatedText && updatedText !== placedText && (
                    <span>Updated {updatedText}</span>
                  )}
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-orange-200/60 pt-4 text-xs sm:grid-cols-4 dark:border-orange-500/20">
                  <div>
                    <dt className="text-zinc-500 dark:text-zinc-400">Customer</dt>
                    <dd className="mt-0.5 truncate font-bold text-zinc-900 dark:text-white">
                      {receipt.customer}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500 dark:text-zinc-400">Payment</dt>
                    <dd className="mt-0.5 flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                      {receipt.paymentStatus === "paid" && (
                        <CheckCircle2 size={13} />
                      )}
                      <span className="capitalize">
                        {receipt.paymentStatus === "paid"
                          ? "Paid"
                          : receipt.paymentStatus || "Not recorded"}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500 dark:text-zinc-400">Order Size</dt>
                    <dd className="mt-0.5 font-bold text-zinc-900 dark:text-white">
                      {receipt.items.length}{" "}
                      {receipt.items.length === 1 ? "item" : "items"} ·{" "}
                      {receipt.totalPacks}{" "}
                      {receipt.totalPacks === 1 ? "pack" : "packs"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500 dark:text-zinc-400">Fulfillment</dt>
                    <dd className="mt-0.5 truncate font-bold text-zinc-900 dark:text-white">
                      {providerLabel}
                    </dd>
                  </div>
                </dl>

                {receipt.rider?.name && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-sky-200/80 bg-white/90 px-3 py-2 text-xs dark:border-sky-500/30 dark:bg-zinc-900/80">
                    <Bike size={14} className="shrink-0 text-sky-600 dark:text-sky-400" />
                    <span className="text-zinc-600 dark:text-zinc-300">
                      {isDelivered ? "Delivered by" : "Assigned rider"}:{" "}
                      <strong className="font-bold text-zinc-900 dark:text-white">
                        {receipt.rider.name}
                      </strong>
                    </span>
                    {receipt.rider.vehicleType && (
                      <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold capitalize text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                        {receipt.rider.vehicleType}
                      </span>
                    )}
                  </div>
                )}
              </header>

              <div className="space-y-5 p-5 sm:p-6">
                {receipt.packingGroups.length > 1 && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-orange-200 bg-orange-50/80 px-4 py-3 text-xs font-medium text-orange-900 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-200">
                    <PackageCheck size={16} className="shrink-0 text-orange-600" />
                    <span>
                      <strong>{receipt.packingGroups.length} separate packs.</strong>{" "}
                      Pack and label each person&apos;s items individually.
                    </span>
                  </div>
                )}

                {receipt.note && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                    <StickyNote size={15} className="mt-0.5 shrink-0 text-amber-600" />
                    <p className="leading-relaxed">
                      <strong>Customer note:</strong> {receipt.note}
                    </p>
                  </div>
                )}

                <div>
                  <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                    Ordered Items
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    Quantities below show the exact total to prepare across all
                    packs.
                  </p>
                </div>

                {/* Itemized Packing Groups */}
                <div className="space-y-4">
                  {receipt.packingGroups.map((pack) => (
                    <div key={pack.label} className="space-y-3">
                      {pack.label !== "Order items" && (
                        <div className="flex items-center justify-between rounded-xl border border-orange-200/80 bg-orange-50/80 px-3.5 py-2 text-xs dark:border-orange-500/30 dark:bg-orange-500/15">
                          <strong className="font-bold text-orange-900 dark:text-orange-200">
                            {pack.label}
                          </strong>
                          <span className="font-semibold text-orange-700 dark:text-orange-300">
                            Pack separately · {pack.items.length}{" "}
                            {pack.items.length === 1 ? "item" : "items"}
                          </span>
                        </div>
                      )}

                      <div className="divide-y divide-dashed divide-zinc-200 dark:divide-zinc-800">
                        {pack.items.map((item, idx) => (
                          <div
                            key={`${pack.label}-${idx}`}
                            className="space-y-2 py-4 first:pt-0 last:pb-0"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <h3 className="text-base font-bold text-zinc-900 dark:text-white">
                                  {item.name}
                                </h3>
                                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                                  {item.portion} × {item.portionCount}
                                  {item.baseUnit != null
                                    ? ` (${money(item.baseUnit)} each)`
                                    : ""}
                                </p>
                              </div>
                              <span className="shrink-0 text-sm font-bold tabular-nums text-zinc-900 dark:text-white">
                                {money(item.baseTotal)}
                              </span>
                            </div>

                            {item.groups.map((group) => (
                              <div
                                key={group.name}
                                className="ml-2 space-y-1 border-l-2 border-orange-200 pl-3.5 text-xs dark:border-orange-500/30"
                              >
                                <p className="font-semibold text-zinc-500 dark:text-zinc-400">
                                  {group.name}
                                </p>
                                {group.options.map((opt, optIdx) => (
                                  <div
                                    key={optIdx}
                                    className="flex items-center justify-between gap-3 text-zinc-700 dark:text-zinc-300"
                                  >
                                    <span>
                                      {opt.name}{" "}
                                      <strong className="text-orange-700 dark:text-orange-400">
                                        ×{opt.quantity}
                                      </strong>
                                    </span>
                                    <span className="font-semibold tabular-nums">
                                      {opt.total === 0 ? "Included" : money(opt.total)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ))}

                            {item.note && (
                              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                                <strong>Item note:</strong> {item.note}
                              </p>
                            )}

                            <div className="flex items-center justify-between border-t border-zinc-100 pt-2 text-xs dark:border-zinc-800">
                              <span className="font-medium text-zinc-500 dark:text-zinc-400">
                                Item Total
                              </span>
                              <strong className="text-sm font-bold tabular-nums text-zinc-900 dark:text-white">
                                {money(item.total)}
                              </strong>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Totals Breakdown */}
                <div className="space-y-2 border-t border-zinc-200 pt-4 text-sm dark:border-zinc-800">
                  <div className="flex justify-between">
                    <span className="text-zinc-600 dark:text-zinc-400">
                      Items Subtotal
                    </span>
                    <strong className="tabular-nums">
                      {money(receipt.itemsSubtotal)}
                    </strong>
                  </div>
                  {receipt.deliveryFee != null && (
                    <div className="flex justify-between">
                      <span className="text-zinc-600 dark:text-zinc-400">
                        Delivery Fee
                      </span>
                      <strong className="tabular-nums">
                        {money(receipt.deliveryFee)}
                      </strong>
                    </div>
                  )}
                  {receipt.serviceFee != null && (
                    <div className="flex justify-between">
                      <span className="text-zinc-600 dark:text-zinc-400">
                        Service Fee
                      </span>
                      <strong className="tabular-nums">
                        {money(receipt.serviceFee)}
                      </strong>
                    </div>
                  )}
                  {adjustment != null && adjustment !== 0 && (
                    <div className="flex justify-between">
                      <span className="text-zinc-600 dark:text-zinc-400">
                        {adjustment < 0 ? "Discounts / Adjustments" : "Adjustments"}
                      </span>
                      <strong className="tabular-nums">
                        {adjustment < 0 ? "−" : "+"}
                        {money(Math.abs(adjustment))}
                      </strong>
                    </div>
                  )}
                  {receipt.customerTotal != null && (
                    <div className="flex justify-between border-t-2 border-orange-500 pt-3 text-lg font-bold">
                      <span>
                        {receipt.paymentStatus === "paid"
                          ? "Total Paid"
                          : "Order Total"}
                      </span>
                      <strong className="tabular-nums">
                        {money(receipt.customerTotal)}
                      </strong>
                    </div>
                  )}
                </div>

                {(hasPromoTag ||
                  (receipt.walletAmount != null && receipt.walletAmount > 0) ||
                  (receipt.rewardCredit != null && receipt.rewardCredit > 0) ||
                  receipt.reference) && (
                  <div className="space-y-2 border-t border-zinc-100 pt-3 text-xs dark:border-zinc-800">
                    <div className="flex flex-wrap items-center gap-2">
                      {receipt.appliedDiscount?.code && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-1 font-semibold text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
                          <Tag size={11} />
                          Coupon: {receipt.appliedDiscount.code}
                        </span>
                      )}
                      {(receipt.freeDeliveryPromo?.applied ||
                        receipt.vendorDeliveryPromo?.applied) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                          <Truck size={11} />
                          Free Delivery Promo
                        </span>
                      )}
                      {receipt.walletAmount != null && receipt.walletAmount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                          <CreditCard size={11} />
                          Wallet: {money(receipt.walletAmount)}
                        </span>
                      )}
                      {receipt.rewardCredit != null && receipt.rewardCredit > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                          Reward Credit: {money(receipt.rewardCredit)}
                        </span>
                      )}
                    </div>
                    {receipt.reference && (
                      <p className="break-all font-mono text-[11px] text-zinc-400">
                        Payment Ref: {receipt.reference}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </article>

            {/* Order Fulfillment Timeline */}
            {receipt.timeline.length > 0 && (
              <section className="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-sm print:hidden dark:border-zinc-800 dark:bg-zinc-900 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock size={16} className="text-orange-600 dark:text-orange-400" />
                    <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                      Order Activity Timeline
                    </h2>
                  </div>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {receipt.timeline.length}{" "}
                    {receipt.timeline.length === 1 ? "event" : "events"}
                  </span>
                </div>

                <ol className="mt-4 space-y-3.5 border-l-2 border-orange-200 pl-4 dark:border-orange-500/30">
                  {receipt.timeline.map((step, index) => {
                    const isLatest = index === receipt.timeline.length - 1;
                    const actor = formatActorLabel(step.changedBy);
                    const time = formatLagosDateTime(step.timestamp);
                    return (
                      <li key={`${step.status}-${index}`} className="relative">
                        <span
                          className={`absolute -left-[23px] top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-white dark:border-zinc-900 ${
                            isLatest
                              ? "bg-orange-600 ring-4 ring-orange-500/20"
                              : "bg-emerald-500"
                          }`}
                        />
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                            {step.label}
                          </p>
                          {time && (
                            <span className="text-[11px] font-medium tabular-nums text-zinc-500 dark:text-zinc-400">
                              {time}
                            </span>
                          )}
                        </div>
                        {actor && (
                          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                            Updated by {actor}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}
          </div>

          {/* RIGHT SIDEBAR (4 COLS) */}
          <aside className="space-y-4 print:hidden lg:col-span-4">
            {/* Next Step Panel */}
            <section className="rounded-2xl border border-orange-200 bg-orange-50/70 p-5 shadow-sm dark:border-orange-500/30 dark:bg-orange-500/10">
              <p className="text-xs font-bold uppercase tracking-wider text-orange-700 dark:text-orange-400">
                Next Step
              </p>
              <h2 className="mt-1 text-lg font-bold text-zinc-900 dark:text-white">
                {status === "pending"
                  ? "Accept this order"
                  : status === "accepted"
                    ? "Start preparing"
                    : status === "preparing"
                      ? "Pack & mark ready"
                      : ready
                        ? "Hand over at pickup"
                        : statusLabel(status)}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                {status === "pending"
                  ? "Review the items and customer notes before accepting."
                  : status === "accepted"
                    ? "Use the receipt to prepare the exact portions and choices."
                    : status === "preparing"
                      ? "Check every pack and label before marking ready for pickup."
                      : ready
                        ? "Keep the package ready until the assigned rider arrives."
                        : "The latest status for this order is displayed above."}
              </p>
              <div className="mt-4">
                <OrderActions
                  order={order}
                  vendor={vendorProfile}
                  onChanged={() => refetch()}
                  showCancel
                />
              </div>
            </section>

            {/* Rider & Delivery Partner Panel */}
            <section className="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bike size={16} className="text-sky-600 dark:text-sky-400" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                    {isDelivered ? "Delivered By Rider" : "Delivery Rider"}
                  </h2>
                </div>
                <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  {providerLabel}
                </span>
              </div>

              {receipt.rider ? (
                <div className="mt-4 space-y-3">
                  <div className="flex items-center gap-3">
                    {receipt.rider.avatar ? (
                      <img
                        src={receipt.rider.avatar}
                        alt={receipt.rider.name || "Delivery rider"}
                        className="h-11 w-11 shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-700"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                        {riderInitials(receipt.rider.name)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-sm font-bold text-zinc-900 dark:text-white">
                        <span className="truncate">
                          {receipt.rider.name || "Assigned Rider"}
                        </span>
                        <BadgeCheck
                          size={14}
                          className="shrink-0 text-sky-600 dark:text-sky-400"
                        />
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                        {riderStageText}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-100 bg-zinc-50/80 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950/50">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Vehicle
                      </p>
                      <p className="mt-0.5 font-semibold capitalize text-zinc-800 dark:text-zinc-200">
                        {receipt.rider.vehicleType || "Motorcycle"}
                      </p>
                    </div>
                    {receipt.rider.vehiclePlate ? (
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          Plate No.
                        </p>
                        <p className="mt-0.5 font-semibold uppercase text-zinc-800 dark:text-zinc-200">
                          {receipt.rider.vehiclePlate}
                        </p>
                      </div>
                    ) : receipt.rider.rating != null ? (
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          Rating
                        </p>
                        <p className="mt-0.5 inline-flex items-center gap-1 font-semibold text-zinc-800 dark:text-zinc-200">
                          <Star size={11} className="fill-amber-400 text-amber-400" />
                          {Number(receipt.rider.rating).toFixed(1)}
                        </p>
                      </div>
                    ) : (
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          Status
                        </p>
                        <p className="mt-0.5 font-semibold capitalize text-emerald-700 dark:text-emerald-400">
                          {isDelivered ? "Delivered" : statusLabel(status)}
                        </p>
                      </div>
                    )}
                  </div>

                  {receipt.rider.phone && (
                    <a
                      href={`tel:${String(receipt.rider.phone).replace(/[^+\d]/g, "")}`}
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-orange-200 bg-orange-50/80 px-4 py-2 text-xs font-semibold text-orange-700 transition hover:bg-orange-100 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300 dark:hover:bg-orange-500/25"
                    >
                      <Phone size={14} />
                      <span>Call Rider ({receipt.rider.phone})</span>
                    </a>
                  )}

                  {receipt.logistics?.externalDeliveryId && (
                    <p className="break-all font-mono text-[10px] text-zinc-400">
                      Delivery ID: {receipt.logistics.externalDeliveryId}
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-3 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-950/40">
                  <p className="font-semibold text-zinc-700 dark:text-zinc-300">
                    {isCancelled
                      ? "Delivery cancelled — no rider assigned"
                      : status === "ready_for_pickup"
                        ? "Dispatching to nearby riders..."
                        : isDelivered
                          ? "Rider profile details were not recorded for this delivery"
                          : "No rider assigned yet"}
                  </p>
                  <p className="mt-1 leading-relaxed text-zinc-500 dark:text-zinc-400">
                    {riderStageText}
                  </p>
                  {receipt.logistics?.externalDeliveryId && (
                    <p className="mt-2 break-all font-mono text-[10px] text-zinc-400">
                      Delivery ID: {receipt.logistics.externalDeliveryId}
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Customer & Delivery Panel */}
            <section className="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center gap-2">
                <User size={15} className="text-orange-600 dark:text-orange-400" />
                <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                  Customer &amp; Drop-off
                </h2>
              </div>
              <div className="mt-3 space-y-2.5 text-sm">
                <p className="font-semibold text-zinc-900 dark:text-white">
                  {receipt.customer}
                </p>
                {receipt.phone && (
                  <a
                    href={`tel:${receipt.phone.replace(/[^+\d]/g, "")}`}
                    className="inline-flex items-center gap-2 text-xs font-semibold text-orange-600 hover:underline dark:text-orange-400"
                  >
                    <Phone size={14} />
                    {receipt.phone}
                  </a>
                )}
                {receipt.customerEmail && (
                  <p className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                    <Mail size={14} className="shrink-0 text-zinc-400" />
                    <span className="truncate">{receipt.customerEmail}</span>
                  </p>
                )}
                {address && (
                  <p className="flex items-start gap-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    <MapPin size={14} className="mt-0.5 shrink-0 text-zinc-400" />
                    <span>{address}</span>
                  </p>
                )}
                {receipt.deliveryLandmark && (
                  <p className="flex items-start gap-2 rounded-lg bg-zinc-50 px-2.5 py-2 text-xs text-zinc-600 dark:bg-zinc-950/60 dark:text-zinc-300">
                    <Navigation size={13} className="mt-0.5 shrink-0 text-orange-500" />
                    <span>
                      <strong>Landmark / Note:</strong> {receipt.deliveryLandmark}
                    </span>
                  </p>
                )}
                <div className="flex items-center gap-2 border-t border-zinc-100 pt-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                  <Package size={13} className="shrink-0 text-zinc-400" />
                  <span>
                    {receipt.totalPacks}{" "}
                    {receipt.totalPacks === 1 ? "pack" : "packs"} ·{" "}
                    {receipt.totalPortions}{" "}
                    {receipt.totalPortions === 1 ? "portion" : "portions"}
                  </span>
                </div>
              </div>
            </section>

            {/* Store Earnings & Settlement Breakdown */}
            <section className="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wallet size={15} className="text-emerald-600 dark:text-emerald-400" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                    Store Earnings
                  </h2>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    receipt.escrowReleased
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : isCancelled
                        ? "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                        : "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                  }`}
                >
                  <ShieldCheck size={11} />
                  {receipt.escrowReleased
                    ? "Settled"
                    : isCancelled
                      ? "Refunded / Void"
                      : "In Escrow"}
                </span>
              </div>
              <dl className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <dt className="text-zinc-500 dark:text-zinc-400">Store Payout</dt>
                  <dd className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {money(receipt.vendorPayout)}
                  </dd>
                </div>
                {receipt.commission != null && (
                  <div className="flex justify-between">
                    <dt className="text-zinc-500 dark:text-zinc-400">
                      Platform Commission
                    </dt>
                    <dd className="font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">
                      {money(receipt.commission)}
                    </dd>
                  </div>
                )}
                {receipt.deliveryShare > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-zinc-500 dark:text-zinc-400">
                      Delivery Share
                    </dt>
                    <dd className="font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">
                      {money(receipt.deliveryShare)}
                    </dd>
                  </div>
                )}
                {receipt.escrowAmount != null && receipt.escrowAmount > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-zinc-500 dark:text-zinc-400">
                      Escrow Amount
                    </dt>
                    <dd className="font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">
                      {money(receipt.escrowAmount)}
                    </dd>
                  </div>
                )}
              </dl>
              <p className="mt-3 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                {receipt.escrowReleased
                  ? "This order's store payout has been released into your available wallet balance."
                  : "Your store payout settles into your available balance once delivered."}
              </p>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
