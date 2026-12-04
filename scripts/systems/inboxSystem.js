// =========================
// inboxSystem.js
// Inbox รางวัลผู้เล่น (รับทีหลัง / ออฟไลน์ได้)
// =========================

import { ItemStack } from "@minecraft/server";
import { Database } from "../database/Database";
import { addMoney } from "../core/economyUtils";
import { addPlayerExp } from "./playerLevel";
import { getInventoryContainer } from "../core/itemUtils";

const INBOX_KEY = "inbox:items";
const MAX_ITEMS = 50;

function nowMs() {
  return Date.now();
}

function makeId() {
  return `ibx_${nowMs()}_${Math.floor(Math.random() * 1e6)}`;
}

function load(player) {
  const raw = Database.get(player, INBOX_KEY);
  if (!Array.isArray(raw)) return [];
  return raw.filter((it) => it && typeof it === "object");
}

function save(player, items) {
  Database.set(player, INBOX_KEY, items.slice(-MAX_ITEMS));
}

function normalizeReward(input) {
  const type = String(input?.type ?? "money");
  const rawAmount = Math.max(0, Math.floor(Number(input?.amount ?? 0)));
  const itemTypeId = typeof input?.itemTypeId === "string" ? input.itemTypeId : "";
  const reason = String(input?.reason ?? "reward").slice(0, 64);
  if (type !== "money" && type !== "exp" && type !== "item") return null;
  if (type === "item") {
    if (!itemTypeId || rawAmount <= 0) return null;
  } else if (rawAmount <= 0) {
    return null;
  }
  const amount = type === "item" ? Math.min(64, rawAmount) : rawAmount;
  return {
    id: makeId(),
    type,
    amount,
    itemTypeId,
    reason,
    createdAt: nowMs(),
    claimed: false,
  };
}

export function getInboxItems(player) {
  if (!player?.isValid) return [];
  return load(player).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

export function getUnclaimedInboxCount(player) {
  return getInboxItems(player).filter((it) => !it.claimed).length;
}

export function addInboxReward(player, reward) {
  if (!player?.isValid) return { ok: false, reason: "invalidPlayer" };
  const entry = normalizeReward(reward);
  if (!entry) return { ok: false, reason: "invalidReward" };
  const items = load(player);
  items.push(entry);
  save(player, items);
  return { ok: true, entry };
}

export function claimInboxReward(player, id) {
  if (!player?.isValid) return { ok: false, reason: "invalidPlayer" };
  const items = load(player);
  const idx = items.findIndex((it) => it?.id === id);
  if (idx < 0) return { ok: false, reason: "notFound" };
  const entry = items[idx];
  if (entry.claimed) return { ok: false, reason: "alreadyClaimed" };

  try {
    if (entry.type === "money") {
      addMoney(player, entry.amount);
    } else if (entry.type === "exp") {
      addPlayerExp(player, entry.amount);
    } else if (entry.type === "item") {
      const container = getInventoryContainer(player);
      if (!container) return { ok: false, reason: "noInventory" };
      const amount = Math.min(64, Math.max(1, Math.floor(entry.amount)));
      const stack = new ItemStack(entry.itemTypeId, amount);
      const leftover = container.addItem(stack);
      if (leftover) return { ok: false, reason: "inventoryFull" };
    } else {
      return { ok: false, reason: "invalidType" };
    }
  } catch (error) {
    console.warn("[Inbox] claim error:", error);
    return { ok: false, reason: "claimFailed" };
  }

  entry.claimed = true;
  entry.claimedAt = nowMs();
  save(player, items);
  return { ok: true, entry };
}

export function claimAllInboxRewards(player) {
  if (!player?.isValid) return { ok: false, reason: "invalidPlayer" };
  const items = getInboxItems(player).filter((it) => !it.claimed);
  let claimed = 0;
  for (const item of items) {
    const res = claimInboxReward(player, item.id);
    if (res.ok) claimed += 1;
  }
  return { ok: true, claimed, remaining: getUnclaimedInboxCount(player) };
}

export function clearClaimedInbox(player) {
  if (!player?.isValid) return { ok: false, reason: "invalidPlayer" };
  const items = load(player).filter((it) => !it.claimed);
  save(player, items);
  return { ok: true };
}
