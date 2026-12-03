import { getKitchenShifts, saveKitchenShifts } from "./menuApi";

export const DEFAULT_KITCHEN_SHIFTS = [
  { id: "morning", name: "Morning Menu", icon: "sunrise", itemIds: [], startTime: "07:00", endTime: "12:00", autoSchedule: true },
  { id: "afternoon", name: "Afternoon Menu", icon: "sun", itemIds: [], startTime: "12:00", endTime: "17:00", autoSchedule: true },
  { id: "night", name: "Night Menu", icon: "moon", itemIds: [], startTime: "17:00", endTime: "23:00", autoSchedule: true },
];

export function formatShiftHour12(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return "";
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

/**
 * Adds itemId to every shift in selectedShiftIds and removes it from all other shifts.
 * If the vendor hasn't saved any shifts yet and selectedShiftIds is non-empty,
 * initializes from DEFAULT_KITCHEN_SHIFTS.
 */
export async function syncItemToKitchenShifts(vendorId, itemId, selectedShiftIds = [], { removeUnselected = false } = {}) {
  const idStr = String(itemId || "").trim();
  if (!vendorId || !idStr) return;

  const pickedSet = new Set((selectedShiftIds || []).map(String));
  if (pickedSet.size === 0 && !removeUnselected) return;

  const res = await getKitchenShifts(vendorId);
  const existing = Array.isArray(res?.shifts) && res.shifts.length > 0 ? res.shifts : null;
  if (!existing && pickedSet.size === 0) return;

  const baseShifts = existing ? [...existing] : DEFAULT_KITCHEN_SHIFTS.map((s) => ({ ...s, itemIds: [] }));
  let changed = false;

  const nextShifts = baseShifts.map((shift) => {
    const currentIds = Array.isArray(shift.itemIds) ? shift.itemIds.map(String) : [];
    const hasItem = currentIds.includes(idStr);
    const shouldHave = pickedSet.has(String(shift.id));

    if (shouldHave && !hasItem) {
      changed = true;
      return { ...shift, itemIds: [...currentIds, idStr] };
    }
    if (!shouldHave && hasItem && removeUnselected) {
      changed = true;
      return { ...shift, itemIds: currentIds.filter((id) => id !== idStr) };
    }
    return shift;
  });

  if (changed || (!existing && pickedSet.size > 0)) {
    await saveKitchenShifts(vendorId, nextShifts);
  }
}
