"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  Check,
  CheckSquare,
  Clock,
  Flame,
  Loader2,
  Moon,
  Pencil,
  Play,
  Plus,
  Square,
  Sun,
  Sunrise,
  Trash2,
  Utensils,
  X,
  Zap,
} from "lucide-react";
import {
  bulkUpdateMenuAvailability,
  getKitchenShifts,
  saveKitchenShifts,
  toggleMenuItemAvailability,
} from "@/app/lib/menuApi";

const SHIFT_ICONS = {
  sunrise: { label: "Morning", Icon: Sunrise, color: "text-amber-500", bg: "bg-amber-50 dark:bg-amber-500/15" },
  sun: { label: "Afternoon", Icon: Sun, color: "text-orange-500", bg: "bg-orange-50 dark:bg-orange-500/15" },
  moon: { label: "Night", Icon: Moon, color: "text-indigo-500", bg: "bg-indigo-50 dark:bg-indigo-500/15" },
  flame: { label: "Special", Icon: Flame, color: "text-rose-500", bg: "bg-rose-50 dark:bg-rose-500/15" },
  utensils: { label: "Custom", Icon: Utensils, color: "text-emerald-600", bg: "bg-emerald-50 dark:bg-emerald-500/15" },
};

const STARTER_SHIFTS = [
  { id: "morning", name: "Morning Menu", icon: "sunrise", itemIds: [], startTime: "07:00", endTime: "12:00", autoSchedule: true },
  { id: "afternoon", name: "Afternoon Menu", icon: "sun", itemIds: [], startTime: "12:00", endTime: "17:00", autoSchedule: true },
  { id: "night", name: "Night Menu", icon: "moon", itemIds: [], startTime: "17:00", endTime: "23:00", autoSchedule: true },
];

function formatShiftTime12h(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return "";
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

function getItemPriceLabel(item) {
  const portions = Array.isArray(item?.portions) ? item.portions : [];
  if (portions.length > 0) {
    const prices = portions
      .map((p) => Number(p.price_naira ?? (p.price != null ? p.price / 100 : 0)))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (prices.length > 0) {
      const min = Math.min(...prices);
      return `₦${min.toLocaleString()}${prices.length > 1 ? "+" : ""}`;
    }
  }
  const base = Number(item?.price_naira ?? item?.price ?? 0);
  return base > 0 ? `₦${base.toLocaleString()}` : "";
}

export default function KitchenBoard({ vendorId, items = [], onRefresh }) {
  const queryClient = useQueryClient();

  // Local optimistic state for instant single toggles
  const [optimisticMap, setOptimisticMap] = useState({});
  const [busySectionId, setBusySectionId] = useState(null);
  const [busyItemId, setBusyItemId] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Multi-select checkboxes
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  // Shift modals
  const [editingShift, setEditingShift] = useState(null); // { id, name, icon, itemIds, isNew }
  const [savingShift, setSavingShift] = useState(false);

  const [applyingShift, setApplyingShift] = useState(null); // { shift, checkedIds: Set, disableOthers: true }
  const [applyingBusy, setApplyingBusy] = useState(false);

  // Active (non-archived) items only
  const activeItems = useMemo(
    () => (items || []).filter((item) => !item.is_archived),
    [items]
  );

  // Clear optimistic overrides whenever fresh server items arrive
  useEffect(() => {
    setOptimisticMap({});
  }, [items]);

  const { data: shiftsRes, isLoading: shiftsLoading } = useQuery({
    queryKey: ["vendor-kitchen-shifts", vendorId],
    queryFn: () => getKitchenShifts(vendorId),
    enabled: Boolean(vendorId),
    staleTime: 60 * 1000,
  });

  const savedShifts = Array.isArray(shiftsRes?.shifts) ? shiftsRes.shifts : [];
  const activeShiftId = shiftsRes?.activeShiftId || null;
  const shifts = savedShifts.length > 0 ? savedShifts : STARTER_SHIFTS;

  const isItemOn = (item) => {
    const id = String(item._id);
    if (Object.prototype.hasOwnProperty.call(optimisticMap, id)) {
      return optimisticMap[id];
    }
    return Boolean(item.is_available);
  };

  // Group items by section
  const groupedSections = useMemo(() => {
    const map = new Map();
    for (const item of activeItems) {
      const secId = item.section?._id || "__uncategorized__";
      const secName = item.section?.name || "Other Dishes";
      if (!map.has(secId)) {
        map.set(secId, { id: secId, name: secName, items: [] });
      }
      map.get(secId).items.push(item);
    }
    return Array.from(map.values());
  }, [activeItems]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["vendor-foods", vendorId] });
    onRefresh?.();
  };

  // 1. Instant single item toggle
  const handleQuickToggleItem = async (item) => {
    const id = String(item._id);
    const nextVal = !isItemOn(item);
    setOptimisticMap((prev) => ({ ...prev, [id]: nextVal }));
    setBusyItemId(id);
    try {
      await toggleMenuItemAvailability(vendorId, id);
      invalidateAll();
    } catch {
      setOptimisticMap((prev) => ({ ...prev, [id]: !nextVal }));
      toast.error(`Could not update ${item.name}`);
    } finally {
      setBusyItemId(null);
    }
  };

  // 2. Section Master Switch (All ON / All OFF)
  const handleSectionMasterToggle = async (section, turnOn) => {
    setBusySectionId(section.id);
    const nextOptimistic = {};
    section.items.forEach((it) => {
      nextOptimistic[String(it._id)] = turnOn;
    });
    setOptimisticMap((prev) => ({ ...prev, ...nextOptimistic }));
    try {
      await bulkUpdateMenuAvailability(vendorId, {
        sectionId: section.id,
        is_available: turnOn,
      });
      toast.success(
        `${section.name}: all ${section.items.length} dish(es) turned ${turnOn ? "ON" : "OFF"}`
      );
      invalidateAll();
    } catch (err) {
      setOptimisticMap({});
      toast.error(err?.response?.data?.message || "Failed to update section");
    } finally {
      setBusySectionId(null);
    }
  };

  // 3. Multi-select bulk actions
  const toggleSelectItem = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkSelected = async (turnOn) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      await bulkUpdateMenuAvailability(vendorId, {
        itemIds: ids,
        is_available: turnOn,
      });
      toast.success(
        `${ids.length} selected dish(es) marked ${turnOn ? "Available" : "Sold Out"}`
      );
      setSelectedIds(new Set());
      invalidateAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Bulk update failed");
    } finally {
      setBulkBusy(false);
    }
  };

  // 4. Kitchen Shifts (Create / Edit / Delete / Apply with Review Checklist)
  const openShiftEditor = (shift = null, preselectedIds = null) => {
    if (shift) {
      setEditingShift({
        id: shift.id,
        name: shift.name,
        icon: shift.icon || "utensils",
        itemIds: new Set(shift.itemIds || []),
        startTime: shift.startTime || "",
        endTime: shift.endTime || "",
        autoSchedule: Boolean(shift.autoSchedule && shift.startTime && shift.endTime),
        isNew: savedShifts.length === 0,
      });
    } else {
      setEditingShift({
        id: `shift_${Date.now()}`,
        name: "",
        icon: "utensils",
        itemIds: new Set(preselectedIds || []),
        startTime: "",
        endTime: "",
        autoSchedule: false,
        isNew: true,
      });
    }
  };

  const handleSaveShift = async ({ applyImmediately = false } = {}) => {
    if (!editingShift?.name?.trim()) {
      toast.error("Please enter a shift name (e.g. Morning Menu)");
      return;
    }
    if (editingShift.autoSchedule && (!editingShift.startTime || !editingShift.endTime)) {
      toast.error("Set both Start Time and End Time to enable Auto-Switch");
      return;
    }
    if (applyImmediately && editingShift.itemIds.size === 0) {
      toast.error("Pick at least one dish before going live");
      return;
    }
    setSavingShift(true);
    try {
      const baseList = savedShifts.length > 0 ? [...savedShifts] : [...STARTER_SHIFTS];
      const nextEntry = {
        id: editingShift.id,
        name: editingShift.name.trim(),
        icon: editingShift.icon || "utensils",
        itemIds: [...editingShift.itemIds],
        startTime: editingShift.startTime || "",
        endTime: editingShift.endTime || "",
        autoSchedule: Boolean(editingShift.autoSchedule && editingShift.startTime && editingShift.endTime),
      };
      const existingIdx = baseList.findIndex((s) => s.id === nextEntry.id);
      if (existingIdx >= 0) baseList[existingIdx] = nextEntry;
      else baseList.push(nextEntry);

      const saveRes = await saveKitchenShifts(vendorId, baseList);

      if (applyImmediately) {
        const applyRes = await bulkUpdateMenuAvailability(vendorId, {
          enableItemIds: nextEntry.itemIds,
          disableOthers: true,
          shiftId: nextEntry.id,
        });
        toast.success(
          applyRes?.message || `"${nextEntry.name}" saved and is now LIVE on the customer app!`
        );
        invalidateAll();
      } else if (saveRes?.autoAppliedShiftName) {
        toast.success(saveRes.message || `"${saveRes.autoAppliedShiftName}" is now LIVE!`);
        invalidateAll();
      } else {
        toast.success(`"${nextEntry.name}" saved (${nextEntry.itemIds.length} dishes)`);
      }

      queryClient.invalidateQueries({ queryKey: ["vendor-kitchen-shifts", vendorId] });
      setEditingShift(null);
      setSelectedIds(new Set());
    } catch (err) {
      toast.error(err?.response?.data?.message || "Could not save shift");
    } finally {
      setSavingShift(false);
    }
  };

  const handleDeleteShift = async (shiftId) => {
    const nextList = savedShifts.filter((s) => s.id !== shiftId);
    try {
      await saveKitchenShifts(vendorId, nextList);
      queryClient.invalidateQueries({ queryKey: ["vendor-kitchen-shifts", vendorId] });
      toast.success("Shift removed");
    } catch {
      toast.error("Could not remove shift");
    }
  };

  const openApplyShift = (shift) => {
    const validIds = (shift.itemIds || []).filter((id) =>
      activeItems.some((item) => String(item._id) === String(id))
    );
    if (validIds.length === 0) {
      openShiftEditor(shift);
      toast("Pick which dishes belong to this shift first", { icon: "👨‍🍳" });
      return;
    }
    setApplyingShift({
      shift,
      checkedIds: new Set(validIds.map(String)),
      disableOthers: true,
    });
  };

  const confirmApplyShift = async () => {
    if (!applyingShift) return;
    setApplyingBusy(true);
    try {
      const enableItemIds = [...applyingShift.checkedIds];
      const res = await bulkUpdateMenuAvailability(vendorId, {
        enableItemIds,
        disableOthers: applyingShift.disableOthers,
        shiftId: applyingShift.shift.id,
      });
      toast.success(
        res?.message || `${applyingShift.shift.name} is now live!`
      );
      setApplyingShift(null);
      queryClient.invalidateQueries({ queryKey: ["vendor-kitchen-shifts", vendorId] });
      invalidateAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Could not apply shift");
    } finally {
      setApplyingBusy(false);
    }
  };

  const itemById = useMemo(() => {
    const m = new Map();
    activeItems.forEach((it) => m.set(String(it._id), it));
    return m;
  }, [activeItems]);

  return (
    <div className="space-y-5 pb-20">
      {/* ── A. KITCHEN SHIFTS / PRESETS BAR ── */}
      <section className="rounded-2xl border border-zinc-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Zap size={16} className="text-orange-500" />
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                1-Tap Kitchen Shifts
              </h2>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Save Morning, Afternoon, or Night meal batches once — switch your whole menu in 1 tap (and uncheck any dish not ready yet).
            </p>
          </div>
          <button
            type="button"
            onClick={() => openShiftEditor(null)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-50 dark:bg-orange-500/15 px-3 py-2 text-xs font-bold text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-500/25 transition"
          >
            <Plus size={14} />
            New Shift
          </button>
        </div>

        {shiftsLoading ? (
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-20 w-52 shrink-0 rounded-xl bg-zinc-100 dark:bg-zinc-800 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {shifts.map((shift) => {
              const iconMeta = SHIFT_ICONS[shift.icon] || SHIFT_ICONS.utensils;
              const Icon = iconMeta.Icon;
              const validCount = (shift.itemIds || []).filter((id) =>
                itemById.has(String(id))
              ).length;
              const isLive = Boolean(activeShiftId && activeShiftId === shift.id);
              const hasHours = Boolean(shift.startTime && shift.endTime);

              return (
                <div
                  key={shift.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                    isLive
                      ? "border-emerald-400 bg-emerald-50/50 dark:border-emerald-500/40 dark:bg-emerald-500/10"
                      : "border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconMeta.bg}`}>
                      <Icon size={17} className={iconMeta.color} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                          {shift.name}
                        </p>
                        {isLive && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white shrink-0">
                            <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                            Live
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {validCount > 0 ? `${validCount} dish${validCount === 1 ? "" : "es"}` : "Not configured yet"}
                      </p>
                      {hasHours && (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                          <Clock size={10} className="shrink-0 text-orange-500" />
                          <span>
                            {formatShiftTime12h(shift.startTime)} – {formatShiftTime12h(shift.endTime)}
                          </span>
                          {shift.autoSchedule && (
                            <span className="rounded bg-orange-100 dark:bg-orange-500/20 px-1 py-0.2 text-[9px] font-bold text-orange-700 dark:text-orange-300">
                              Auto
                            </span>
                          )}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openShiftEditor(shift)}
                      title="Edit shift dishes"
                      className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-2 text-zinc-600 dark:text-zinc-300 hover:text-orange-600 transition"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => openApplyShift(shift)}
                      className="inline-flex items-center gap-1 rounded-lg bg-orange-600 hover:bg-orange-700 px-3 py-2 text-xs font-bold text-white shadow-xs transition"
                    >
                      <Play size={12} className="fill-white" />
                      {validCount > 0 ? "Use" : "Set Up"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── B. SECTION MASTER SWITCHES + INSTANT TOGGLE LIST ── */}
      {groupedSections.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800 p-10 text-center text-sm text-zinc-500">
          No active dishes yet. Add foods first to manage them from the Kitchen Board.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedSections.map((section) => {
            const onCount = section.items.filter((it) => isItemOn(it)).length;
            const totalCount = section.items.length;
            const isSectionBusy = busySectionId === section.id;

            return (
              <section
                key={section.id}
                className="overflow-hidden rounded-2xl border border-zinc-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs"
              >
                {/* Section Header with Master All ON / All OFF */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-50/90 dark:bg-zinc-800/50 px-4 py-3 border-b border-zinc-200/70 dark:border-zinc-800">
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                      {section.name}
                    </h3>
                    <span className="rounded-full bg-orange-100/80 dark:bg-orange-500/15 px-2 py-0.5 text-[11px] font-bold text-orange-700 dark:text-orange-300">
                      {onCount} / {totalCount} ON
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSectionBusy || onCount === totalCount}
                      onClick={() => handleSectionMasterToggle(section, true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 px-2.5 py-1.5 text-xs font-bold text-white transition"
                    >
                      {isSectionBusy ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                      All ON
                    </button>
                    <button
                      type="button"
                      disabled={isSectionBusy || onCount === 0}
                      onClick={() => handleSectionMasterToggle(section, false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-45 px-2.5 py-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-200 transition"
                    >
                      All OFF
                    </button>
                  </div>
                </div>

                {/* Compact Dish Rows */}
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {section.items.map((item) => {
                    const id = String(item._id);
                    const available = isItemOn(item);
                    const checked = selectedIds.has(id);
                    const priceLabel = getItemPriceLabel(item);

                    return (
                      <div
                        key={id}
                        className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                          checked ? "bg-orange-50/50 dark:bg-orange-500/5" : ""
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => toggleSelectItem(id)}
                            aria-label={`Select ${item.name}`}
                            className="text-zinc-400 hover:text-orange-600 shrink-0"
                          >
                            {checked ? (
                              <CheckSquare size={18} className="text-orange-600" />
                            ) : (
                              <Square size={18} />
                            )}
                          </button>

                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-zinc-100 dark:bg-zinc-800">
                            {item.image_url || item.image ? (
                              <img
                                src={item.image_url || item.image}
                                alt={item.name}
                                className={`h-full w-full object-cover ${!available ? "grayscale opacity-60" : ""}`}
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-zinc-400">
                                <Utensils size={16} />
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-sm font-semibold truncate ${
                                available
                                  ? "text-zinc-900 dark:text-white"
                                  : "text-zinc-400 dark:text-zinc-500 line-through"
                              }`}
                            >
                              {item.name}
                            </p>
                            <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                              {priceLabel && <span className="font-semibold">{priceLabel}</span>}
                              <span
                                className={
                                  available
                                    ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                                    : "text-rose-500 font-semibold"
                                }
                              >
                                {available ? "In Stock" : "Sold Out"}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Thumb-friendly Instant Switch */}
                        <button
                          type="button"
                          role="switch"
                          aria-checked={available}
                          disabled={busyItemId === id}
                          onClick={() => handleQuickToggleItem(item)}
                          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus:outline-none ${
                            available ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"
                          }`}
                        >
                          <span
                            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                              available ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* ── C. FLOATING MULTI-SELECT BULK BAR ── */}
      {selectedIds.size > 0 && (
        <div className="fixed inset-x-3 bottom-4 z-40 mx-auto max-w-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-zinc-900 dark:bg-zinc-800 px-4 py-3 text-white shadow-2xl border border-white/10">
            <span className="text-xs font-bold">
              {selectedIds.size} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => handleBulkSelected(true)}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
              >
                Mark ON
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => handleBulkSelected(false)}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
              >
                Mark OFF
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => openShiftEditor(null, [...selectedIds])}
                className="rounded-xl bg-orange-600 hover:bg-orange-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
              >
                Save as Shift
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded-xl bg-white/10 hover:bg-white/20 p-1.5 text-zinc-300"
                aria-label="Clear selection"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 1: APPLY SHIFT PRE-FLIGHT REVIEW (Uncheck any dish not ready yet!) ── */}
      {applyingShift && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800">
              <div>
                <h3 className="text-base font-bold text-zinc-900 dark:text-white">
                  Switch to {applyingShift.shift.name}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Uncheck any dish that isn&apos;t ready yet before going live.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApplyingShift(null)}
                className="rounded-full bg-zinc-100 dark:bg-zinc-800 p-2 text-zinc-500"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 space-y-2 overflow-y-auto flex-1">
              {(applyingShift.shift.itemIds || []).map((rawId) => {
                const item = itemById.get(String(rawId));
                if (!item) return null;
                const checked = applyingShift.checkedIds.has(String(rawId));
                return (
                  <button
                    key={rawId}
                    type="button"
                    onClick={() => {
                      setApplyingShift((prev) => {
                        const next = new Set(prev.checkedIds);
                        if (next.has(String(rawId))) next.delete(String(rawId));
                        else next.add(String(rawId));
                        return { ...prev, checkedIds: next };
                      });
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                      checked
                        ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10"
                        : "border-zinc-200 dark:border-zinc-800 opacity-60"
                    }`}
                  >
                    <span className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                      {item.name}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        checked
                          ? "bg-emerald-600 text-white"
                          : "bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300"
                      }`}
                    >
                      {checked ? "Ready (ON)" : "Skip"}
                    </span>
                  </button>
                );
              })}

              <label className="mt-3 flex items-center gap-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyingShift.disableOthers}
                  onChange={(e) =>
                    setApplyingShift((prev) => ({
                      ...prev,
                      disableOthers: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded accent-orange-600"
                />
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Turn OFF all other dishes not checked above
                </span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-zinc-100 dark:border-zinc-800">
              <button
                type="button"
                disabled={applyingBusy}
                onClick={() => setApplyingShift(null)}
                className="rounded-xl border border-zinc-200 dark:border-zinc-700 px-4 py-2.5 text-xs font-bold text-zinc-700 dark:text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={applyingBusy}
                onClick={confirmApplyShift}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 px-5 py-2.5 text-xs font-bold text-white disabled:opacity-60"
              >
                {applyingBusy ? <Loader2 size={14} className="animate-spin" /> : <Play size={13} className="fill-white" />}
                Go Live ({applyingShift.checkedIds.size} ON)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 2: CREATE / EDIT SHIFT PRESET ── */}
      {editingShift && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">
                {editingShift.isNew ? "Create Kitchen Shift" : `Edit ${editingShift.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingShift(null)}
                className="rounded-full bg-zinc-100 dark:bg-zinc-800 p-2 text-zinc-500"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-1">
                  Shift Name
                </label>
                <input
                  type="text"
                  value={editingShift.name}
                  onChange={(e) =>
                    setEditingShift((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="e.g. Morning Menu, Afternoon Swallow, Night Grills"
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-1.5">
                  Icon
                </label>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(SHIFT_ICONS).map(([key, meta]) => {
                    const Icon = meta.Icon;
                    const active = editingShift.icon === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setEditingShift((prev) => ({ ...prev, icon: key }))}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-orange-500 bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300"
                            : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300"
                        }`}
                      >
                        <Icon size={13} className={meta.color} />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Shift Hours & Auto-Switch */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-800/40 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Clock size={14} className="text-orange-500" />
                    <span className="text-xs font-bold text-zinc-700 dark:text-zinc-200 uppercase tracking-wider">
                      Shift Hours (Optional)
                    </span>
                  </div>
                  {(editingShift.startTime || editingShift.endTime) && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingShift((prev) => ({
                          ...prev,
                          startTime: "",
                          endTime: "",
                          autoSchedule: false,
                        }))
                      }
                      className="text-[11px] font-semibold text-zinc-500 hover:text-rose-500"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                      Start Time
                    </label>
                    <input
                      type="time"
                      value={editingShift.startTime || ""}
                      onChange={(e) =>
                        setEditingShift((prev) => {
                          const startTime = e.target.value;
                          return {
                            ...prev,
                            startTime,
                            autoSchedule:
                              startTime && prev.endTime ? true : prev.autoSchedule,
                          };
                        })
                      }
                      className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                      End Time
                    </label>
                    <input
                      type="time"
                      value={editingShift.endTime || ""}
                      onChange={(e) =>
                        setEditingShift((prev) => {
                          const endTime = e.target.value;
                          return {
                            ...prev,
                            endTime,
                            autoSchedule:
                              prev.startTime && endTime ? true : prev.autoSchedule,
                          };
                        })
                      }
                      className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={Boolean(editingShift.autoSchedule)}
                    disabled={!editingShift.startTime || !editingShift.endTime}
                    onChange={(e) =>
                      setEditingShift((prev) => ({
                        ...prev,
                        autoSchedule: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded accent-orange-600 disabled:opacity-40"
                  />
                  <span className="text-xs text-zinc-600 dark:text-zinc-300 leading-snug">
                    <span className="font-bold text-zinc-800 dark:text-zinc-100">
                      Auto-switch menu at these hours
                    </span>{" "}
                    — automatically turns these dishes ON (and others OFF) on the customer app when the shift starts. You can still toggle any dish manually anytime.
                  </span>
                </label>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
                    Dishes in this Shift ({editingShift.itemIds.size})
                  </label>
                </div>
                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                  {activeItems.map((item) => {
                    const id = String(item._id);
                    const picked = editingShift.itemIds.has(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setEditingShift((prev) => {
                            const next = new Set(prev.itemIds);
                            if (next.has(id)) next.delete(id);
                            else next.add(id);
                            return { ...prev, itemIds: next };
                          });
                        }}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                          picked
                            ? "border-orange-400 bg-orange-50/70 dark:bg-orange-500/10 text-zinc-900 dark:text-white"
                            : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400"
                        }`}
                      >
                        <span className="truncate">{item.name}</span>
                        {picked ? (
                          <CheckSquare size={16} className="text-orange-600 shrink-0" />
                        ) : (
                          <Square size={16} className="text-zinc-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 px-5 py-4 border-t border-zinc-100 dark:border-zinc-800">
              {!editingShift.isNew && savedShifts.some((s) => s.id === editingShift.id) ? (
                <button
                  type="button"
                  onClick={() => {
                    handleDeleteShift(editingShift.id);
                    setEditingShift(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                >
                  <Trash2 size={14} />
                  Delete
                </button>
              ) : (
                <div />
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingShift}
                  onClick={() => handleSaveShift({ applyImmediately: false })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700 px-3.5 py-2 text-xs font-bold text-zinc-700 dark:text-zinc-200 disabled:opacity-60"
                >
                  {savingShift && <Loader2 size={13} className="animate-spin" />}
                  Save
                </button>
                <button
                  type="button"
                  disabled={savingShift || editingShift.itemIds.size === 0}
                  onClick={() => handleSaveShift({ applyImmediately: true })}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                >
                  {savingShift ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Play size={12} className="fill-white" />
                  )}
                  Save &amp; Go Live
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
