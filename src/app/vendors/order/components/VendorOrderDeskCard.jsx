"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  ChefHat,
  ChevronRight,
  Clock,
  Loader2,
  MapPin,
  MessageCircle,
  PackageCheck,
  Phone,
  ShoppingBag,
  Timer,
  User,
  X,
  Zap,
} from "lucide-react";
import toast from "react-hot-toast";
import { completeOrder, updateOrderStatus } from "@/app/lib/vendorApi";
import { openExternalUrl } from "@/app/lib/tauriDesktop";

const STATUS_META = {
  pending: {
    label: "New",
    icon: Timer,
    tone: "amber",
    nextLabel: "Accept Order",
    nextStatus: "accepted",
    nextIcon: CheckCircle2,
  },
  accepted: {
    label: "Accepted",
    icon: CheckCircle2,
    tone: "blue",
    nextLabel: "Start Preparing",
    nextStatus: "preparing",
    nextIcon: ChefHat,
  },
  preparing: {
    label: "Preparing",
    icon: ChefHat,
    tone: "orange",
    nextLabel: "Ready for Pickup",
    nextStatus: "ready_for_pickup",
    nextIcon: PackageCheck,
  },
  ready: {
    label: "Ready",
    icon: PackageCheck,
    tone: "purple",
  },
  ready_for_pickup: {
    label: "Ready",
    icon: PackageCheck,
    tone: "purple",
  },
  out_for_delivery: {
    label: "In Transit",
    icon: Zap,
    tone: "cyan",
  },
  delivered: {
    label: "Delivered",
    icon: CheckCircle2,
    tone: "emerald",
    nextLabel: "Mark Completed",
    nextStatus: "completed",
    nextIcon: PackageCheck,
  },
  completed: {
    label: "Completed",
    icon: CheckCircle2,
    tone: "emerald",
  },
  cancelled: {
    label: "Cancelled",
    icon: X,
    tone: "rose",
  },
};

const TONE_CLASSES = {
  amber: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30",
  blue: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30",
  orange: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/10 dark:text-orange-300 dark:border-orange-500/30",
  purple: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-300 dark:border-purple-500/30",
  cyan: "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/10 dark:text-cyan-300 dark:border-cyan-500/30",
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30",
  rose: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30",
};

function getId(order) {
  return order?._id?.$oid || order?._id || "";
}

function normalizeRestaurantId(value) {
  return value?._id?.$oid || value?._id || value?.$oid || value || "";
}

function getCustomerName(user) {
  const name = `${user?.firstname || ""} ${user?.lastname || ""}`.trim();
  return name || "Guest";
}

function getElapsed(createdAt, now) {
  const created = new Date(createdAt).getTime();
  if (!created || Number.isNaN(created)) return { label: "Now", minutes: 0, totalSeconds: 0 };

  const totalSeconds = Math.max(0, Math.floor((now - created) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    const remaining = minutes % 60;
    return { label: `${hours}h ${remaining}m`, minutes, totalSeconds };
  }

  return { label: `${minutes}:${seconds.toString().padStart(2, "0")}`, minutes, totalSeconds };
}

function buildKitchenLine(item) {
  const quantity = Number(item.quantity) || 1;
  const portionQuantity = Number(item.portion_quantity) || 1;
  const totalPortions = quantity * portionQuantity;
  const portionLabel = item.portion_label || item.metadata?.portion_label || "";
  const itemName = item.name || item.variant?.name || "Item";
  const mealGroupLabel = String(item.meal_group_label || item.metadata?.meal_group_label || "").trim();
  const options = item.selected_options || item.metadata?.selected_options || [];
  const optionGroups = options.reduce((groups, option) => {
    const groupName = option.group_name || option.groupName || "Selected options";
    const label = option.label || option.name;
    if (!label) return groups;
    if (!groups[groupName]) groups[groupName] = [];
    groups[groupName].push(`${Number(option.quantity) || 1} × ${label}`);
    return groups;
  }, {});

  return {
    itemName,
    mealGroupLabel,
    quantity,
    totalPortions,
    portionLabel,
    optionGroups: Object.entries(optionGroups),
    preparationText: portionLabel
      ? `Prepare ${totalPortions} × ${portionLabel}`
      : `Prepare ${totalPortions} ${totalPortions === 1 ? "portion" : "portions"}`,
  };
}

export default function VendorOrderDeskCard({
  order,
  now,
  mode = "normal",
  onRefresh,
  onAcknowledge,
  vendorDetails,
}) {
  const [isUpdating, setIsUpdating] = useState(false);
  const id = getId(order);
  const status = order.orderStatus?.toLowerCase() || "pending";
  const meta = STATUS_META[status] || STATUS_META.pending;
  const StatusIcon = meta.icon;
  const NextIcon = meta.nextIcon;
  const elapsed = getElapsed(order.createdAt, now);
  const userOrder = order.userOrderId || {};
  const user = userOrder.userId || order.userId;
  const address = userOrder.deliveryAddress || order.deliveryAddress;
  const restaurantId = normalizeRestaurantId(order.restaurantId);

  const items = useMemo(() => {
    const sourceItems = userOrder.items?.length ? userOrder.items : order.items || [];
    const scopedItems = sourceItems.filter((item) => {
      const itemRestaurantId = normalizeRestaurantId(item.restaurantId);
      return !restaurantId || !itemRestaurantId || String(itemRestaurantId) === String(restaurantId);
    });
    return scopedItems.length ? scopedItems : sourceItems;
  }, [order.items, restaurantId, userOrder.items]);
  const orderedKitchenItems = useMemo(() => [...items].sort((first, second) => String(first.meal_group_label || first.metadata?.meal_group_label || "Person 1").localeCompare(String(second.meal_group_label || second.metadata?.meal_group_label || "Person 1"))), [items]);

  const isPending = status === "pending";
  const isReady = ["ready", "ready_for_pickup"].includes(status);
  const parsedSlaMinutes = Number(order?.autoCancelMinutes ?? 10);
  const slaMinutes =
    Number.isFinite(parsedSlaMinutes) && parsedSlaMinutes > 0
      ? Math.round(parsedSlaMinutes)
      : 10;
  const slaSeconds = slaMinutes * 60;
  const isAtRisk = isPending && elapsed.totalSeconds >= Math.max(60, Math.round(slaSeconds * 0.5));
  const isFinalWarning = isPending && elapsed.totalSeconds >= Math.max(120, slaSeconds - 120);
  const isLate = isPending && elapsed.totalSeconds >= slaSeconds;
  const isTablet = mode === "tablet";
  const toneClass = TONE_CLASSES[meta.tone] || TONE_CLASSES.amber;
  const customerPhone = user?.phone || userOrder.phone || order.phone || "N/A";
  const customerName = getCustomerName(user);
  const locationText = address?.street || address?.address || address?.city || "Delivery location pending";
  const displayOrderId = userOrder.orderId || order.orderId || id.slice(-6).toUpperCase();
  const customerNote = String(order.customerNote || "").trim();

  const handleStatus = async (newStatus) => {
    if (!id) return;
    setIsUpdating(true);
    try {
      if (newStatus === "completed") {
        await completeOrder(id);
      } else {
        await updateOrderStatus(id, newStatus);
      }
      onAcknowledge?.(id);
      toast.success(`Order moved to ${newStatus.replace(/_/g, " ")}`);
      onRefresh?.(true);
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to update order");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleWhatsAppFallback = () => {
    const phone = vendorDetails?.phone || vendorDetails?.vendor?.phone || "";
    const cleanPhone = phone.replace(/[^\d]/g, "");
    const message = encodeURIComponent(
      `New MelaChow order ${displayOrderId} is waiting on the vendor dashboard. Please open the Order Desk and accept it.`
    );
    const url = cleanPhone ? `https://wa.me/${cleanPhone}?text=${message}` : `https://wa.me/?text=${message}`;
    void openExternalUrl(url);
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className={`relative overflow-hidden rounded-lg border bg-white dark:bg-zinc-900 ${
        isFinalWarning
          ? "border-rose-400 shadow-lg shadow-rose-100 ring-2 ring-rose-100 dark:border-rose-500/60 dark:shadow-none dark:ring-rose-500/20"
          : isLate
          ? "border-rose-300 dark:border-rose-500/40"
          : isPending
            ? "border-orange-300 dark:border-orange-500/40"
            : "border-zinc-200 dark:border-zinc-800"
      } ${isTablet ? "shadow-lg shadow-orange-600/5" : ""}`}
    >
      {isPending && <div className="absolute inset-x-0 top-0 h-1.5 bg-orange-600" />}

      <div className={`${isTablet ? "p-2" : "p-2"} space-y-3`}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[9px] font-black uppercase tracking-widest ${toneClass}`}>
                <StatusIcon size={12} />
                {meta.label}
              </span>
              {isAtRisk && (
                <span className={`inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 ${isFinalWarning ? "animate-pulse" : ""}`}>
                  <AlertTriangle size={12} />
                  {isFinalWarning ? "Final Warning" : isLate ? "Escalate" : "Auto-Cancel Risk"}
                </span>
              )}
            </div>
            <h3 className={`${isTablet ? "text-2xl" : "text-xl"} mt-3 font-black uppercase tracking-tight text-zinc-950 dark:text-white`}>
              #{displayOrderId}
            </h3>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
              {items.length} item{items.length === 1 ? "" : "s"} for {customerName}
            </p>
          </div>

          <div className={`rounded-lg border px-2 py-3 text-right ${isLate ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300" : "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300"}`}>
            <p className="text-[8px] font-black uppercase tracking-widest opacity-70">Waiting</p>
            <p className={`${isTablet ? "text-3xl" : "text-2xl"} font-black tabular-nums`}>{elapsed.label}</p>
          </div>
        </div>

        {isAtRisk && (
          <div className={`rounded-lg border p-2 ${isFinalWarning ? "border-rose-300 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-500/10" : "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"}`}>
            <div className="flex items-start gap-2">
              <div className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg ${isFinalWarning ? "bg-rose-600 text-white" : "bg-amber-500 text-white"}`}>
                <AlertTriangle size={16} />
              </div>
              <div>
                <p className={`text-[10px] font-black uppercase tracking-widest ${isFinalWarning ? "text-rose-700 dark:text-rose-300" : "text-amber-700 dark:text-amber-300"}`}>
                  {isFinalWarning ? "Final warning before auto-cancel" : "Vendor action required"}
                </p>
                <p className={`mt-1 text-xs font-bold leading-relaxed ${isFinalWarning ? "text-rose-600/90 dark:text-rose-200/90" : "text-amber-700/90 dark:text-amber-200/90"}`}>
                  Accept this order before the {slaMinutes}-minute SLA ends. Visual alerts stay active even when voice alerts are turned off.
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="grid gap-2 md:grid-cols-2">
          <div className="rounded-lg border border-zinc-100 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="flex items-center gap-2">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white text-orange-600 shadow-sm dark:bg-zinc-900">
                <User size={16} />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-black uppercase tracking-tight text-zinc-900 dark:text-white">{customerName}</p>
                <p className="mt-1 flex items-center gap-1.5 text-[10px] font-bold text-zinc-500 dark:text-zinc-400">
                  <Phone size={11} className="text-orange-600" />
                  {customerPhone}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-zinc-100 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="flex items-center gap-2">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white text-orange-600 shadow-sm dark:bg-zinc-900">
                <MapPin size={16} />
              </div>
              <p className="line-clamp-2 text-xs font-bold uppercase tracking-tight text-zinc-600 dark:text-zinc-300">{locationText}</p>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-orange-100 bg-orange-50/70 p-2 dark:border-orange-500/20 dark:bg-orange-500/10">
          {customerNote && <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-bold leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"><span className="mr-1 font-black uppercase tracking-widest">Customer note:</span>{customerNote}</div>}
          <div className="mb-3 flex items-center gap-2">
            <ShoppingBag size={14} className="text-orange-700 dark:text-orange-300" />
            <p className="text-[10px] font-black uppercase tracking-widest text-orange-700 dark:text-orange-300">Kitchen Ticket</p>
          </div>
          <div className="space-y-2">
            {orderedKitchenItems.map((item, index) => {
              const line = buildKitchenLine(item);
              const personLabel = line.mealGroupLabel || "Person 1";
              const previousPersonLabel = index > 0 ? (orderedKitchenItems[index - 1].meal_group_label || orderedKitchenItems[index - 1].metadata?.meal_group_label || "Person 1") : null;
              return (
                <div key={`${line.itemName}-${index}`}>
                  {personLabel !== previousPersonLabel && <div className="mb-2 rounded-md border border-orange-200 bg-orange-100/70 px-2.5 py-2 text-[10px] font-black uppercase tracking-widest text-orange-800 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-200">{personLabel}</div>}
                <div className="rounded-md border border-white/70 bg-white p-2 dark:border-orange-500/10 dark:bg-zinc-950/50">
                  <div className="flex items-start gap-2">
                    <div className="flex h-9 min-w-9 items-center justify-center rounded-md bg-orange-600 px-2 text-sm font-black text-white">
                      x{line.quantity}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`${isTablet ? "text-base" : "text-sm"} font-black uppercase tracking-tight text-zinc-950 dark:text-white`}>
                        {line.itemName}
                      </p>
                      <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
                        {line.preparationText}
                      </p>
                      {line.optionGroups.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          <p className="text-[9px] font-black uppercase tracking-widest text-zinc-400">Each order includes</p>
                          {line.optionGroups.map(([groupName, selections]) => (
                            <p key={groupName} className="text-xs font-bold leading-relaxed text-zinc-700 dark:text-zinc-300">
                              <span className="text-zinc-500 dark:text-zinc-400">{groupName}:</span> {selections.join(", ")}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                </div>
              );
            })}
          </div>
        </div>

        {isLate && (
          <div className="flex flex-col gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2 dark:border-rose-500/30 dark:bg-rose-500/10 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-rose-700 dark:text-rose-300">Manual WhatsApp fallback</p>
              <p className="mt-1 text-xs font-bold text-rose-600/80 dark:text-rose-200/80">Use this if staff away from the tablet need a quick reminder.</p>
            </div>
            <button
              type="button"
              onClick={handleWhatsAppFallback}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-rose-200 bg-white px-2 py-2.5 text-[10px] font-black uppercase tracking-widest text-rose-700 transition-all active:scale-95 dark:border-rose-500/30 dark:bg-zinc-950 dark:text-rose-300"
            >
              <MessageCircle size={14} />
              Open WhatsApp
            </button>
          </div>
        )}

        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          {meta.nextStatus ? (
            <button
              type="button"
              onClick={() => handleStatus(meta.nextStatus)}
              disabled={isUpdating}
              className="flex min-h-10 items-center justify-center gap-2 rounded-lg bg-orange-600 px-5 py-3 text-[11px] font-black uppercase tracking-widest text-white transition-all hover:bg-orange-700 active:scale-[0.98] disabled:opacity-60"
            >
              {isUpdating ? <Loader2 size={16} className="animate-spin" /> : NextIcon ? <NextIcon size={16} /> : null}
              {meta.nextLabel}
            </button>
          ) : (
            <div className="flex min-h-10 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 px-5 py-3 text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
              Waiting for next platform step
            </div>
          )}

          <div className="flex gap-2">
            {["pending", "accepted", "preparing"].includes(status) && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Cancel this order?")) handleStatus("cancelled");
                }}
                disabled={isUpdating}
                className="flex min-h-10 items-center justify-center rounded-lg border border-rose-200 bg-white px-2 text-rose-600 transition-all active:scale-95 disabled:opacity-60 dark:border-rose-500/30 dark:bg-zinc-950 dark:text-rose-300"
                aria-label="Cancel order"
                title="Cancel order"
              >
                <X size={16} />
              </button>
            )}
            {isReady && (
              <div
                className="flex min-h-10 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 px-2 text-zinc-400 dark:border-zinc-800 dark:bg-zinc-950"
                aria-label="Cancellation disabled after ready"
                title="Cancellation disabled after the order is marked ready"
              >
                <PackageCheck size={16} />
              </div>
            )}
            <Link
              href={`/vendors/order/${id}`}
              className="flex min-h-10 items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-zinc-950 px-2 text-[10px] font-black uppercase tracking-widest text-white transition-all active:scale-95 dark:border-zinc-700 dark:bg-white dark:text-zinc-950"
            >
              Details
              <ChevronRight size={14} />
            </Link>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
