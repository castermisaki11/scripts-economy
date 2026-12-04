// =========================
// mobBounty.js
// Bounty Monster รายรอบ (global target type)
// =========================

import { world, system } from "@minecraft/server";
import { MOB_BOUNTY_CONFIG } from "../config/mobBountyConfig";
import { addMoney } from "../core/economyUtils";

const DP_KEY = "mobBounty:state";

function cfg() { return MOB_BOUNTY_CONFIG ?? {}; }
function nowMs() { return Date.now(); }

function load() {
  try {
    const raw = world.getDynamicProperty(DP_KEY);
    if (typeof raw !== "string" || !raw) return { typeId: "", expiresAt: 0 };
    const p = JSON.parse(raw);
    return {
      typeId: typeof p?.typeId === "string" ? p.typeId : "",
      expiresAt: typeof p?.expiresAt === "number" ? p.expiresAt : 0,
    };
  } catch {
    return { typeId: "", expiresAt: 0 };
  }
}

function save(state) {
  try { world.setDynamicProperty(DP_KEY, JSON.stringify(state)); } catch {}
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function getCurrentMobBounty() {
  const c = cfg();
  if (!c.ENABLED) return { enabled: false, typeId: "", expiresAt: 0 };
  const state = load();
  const tNow = nowMs();
  const rotateMs = Math.max(1, Number(c.ROTATE_MINUTES ?? 20)) * 60 * 1000;
  const candidates = Array.isArray(c.CANDIDATES) ? c.CANDIDATES.filter(Boolean) : [];
  if (candidates.length === 0) return { enabled: true, typeId: "", expiresAt: 0 };

  if (!state.typeId || !state.expiresAt || tNow >= state.expiresAt) {
    let next = pickRandom(candidates);
    if (candidates.length > 1 && next === state.typeId) {
      next = pickRandom(candidates.filter((x) => x !== state.typeId)) || next;
    }
    const nextState = { typeId: next, expiresAt: tNow + rotateMs };
    save(nextState);
    return { enabled: true, ...nextState };
  }
  return { enabled: true, ...state };
}

export function getMobBountyRewardForKill(deadTypeId) {
  try {
    const c = cfg();
    if (!c.ENABLED || !deadTypeId) return null;
    const bounty = getCurrentMobBounty();
    if (!bounty.typeId || bounty.typeId !== deadTypeId) return null;
    const money = Math.max(0, Math.floor(Number(c.BONUS_MONEY ?? 0)));
    const exp = Math.max(0, Math.floor(Number(c.BONUS_EXP ?? 0)));
    if (money <= 0 && exp <= 0) return null;
    return { typeId: deadTypeId, money, exp, announce: c.ANNOUNCE_ON_KILL !== false };
  } catch (error) {
    console.warn("[MobBounty] kill handler error:", error);
    return null;
  }
}
