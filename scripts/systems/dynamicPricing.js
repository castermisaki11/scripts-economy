// =========================
// dynamicPricing.js
// ราคาขายร้านแบบไดนามิก (optional)
// =========================

import { world } from "@minecraft/server";
import { ECONOMY_CONFIG } from "../config/economyConfig";
import { getSellPrice } from "../data/items";

const DP_KEY = "market:dynamicPricing";

function cfg() {
  return ECONOMY_CONFIG.DYNAMIC_PRICING ?? { ENABLED: false };
}

function nowMs() { return Date.now(); }

function load() {
  try {
    const raw = world.getDynamicProperty(DP_KEY);
    if (typeof raw !== "string" || !raw) return { windowStart: 0, sold: {} };
    const parsed = JSON.parse(raw);
    return {
      windowStart: typeof parsed?.windowStart === "number" ? parsed.windowStart : 0,
      sold: parsed?.sold && typeof parsed.sold === "object" ? parsed.sold : {},
    };
  } catch {
    return { windowStart: 0, sold: {} };
  }
}

function save(data) {
  try { world.setDynamicProperty(DP_KEY, JSON.stringify(data)); } catch {}
}

function ensureWindow(data) {
  const c = cfg();
  const windowMs = Math.max(1, Number(c.WINDOW_HOURS ?? 24)) * 60 * 60 * 1000;
  const t = nowMs();
  if (!data.windowStart || (t - data.windowStart) >= windowMs) {
    data.windowStart = t;
    data.sold = {};
  }
  return data;
}

export function getSellPriceMultiplier(itemId) {
  const c = cfg();
  if (!c.ENABLED) return 1;
  const data = ensureWindow(load());
  const sold = Math.max(0, Math.floor(Number(data.sold?.[itemId] ?? 0)));
  const stepAmount = Math.max(1, Math.floor(Number(c.STEP_AMOUNT ?? 256)));
  const stepMult = Math.min(1, Number(c.STEP_MULTIPLIER ?? 0.99));
  const steps = Math.floor(sold / stepAmount);
  let mult = Math.pow(stepMult, steps);
  mult = Math.max(Number(c.MIN_MULTIPLIER ?? 0.6), Math.min(Number(c.MAX_MULTIPLIER ?? 1), mult));
  return mult;
}

export function getAdjustedSellPrice(itemId) {
  const base = getSellPrice(itemId);
  const mult = getSellPriceMultiplier(itemId);
  return Math.max(0, Math.floor(base * mult));
}

export function recordDynamicSell(itemId, amount) {
  const c = cfg();
  if (!c.ENABLED) return;
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (!itemId || n <= 0) return;
  const data = ensureWindow(load());
  data.sold[itemId] = Math.max(0, Math.floor(Number(data.sold[itemId] ?? 0))) + n;
  save(data);
}
