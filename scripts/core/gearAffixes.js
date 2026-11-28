// =========================
// gearAffixes.js
// รวมโบนัสจาก "ของที่สวมอยู่ตอนนี้" แบบ source-id — ไม่เก็บสถานะไว้ใน base
// stat เลย (จึงไม่มีปัญหา buff หมดแล้ว stat ค้าง / ถอดของแล้ว healing ฟรี)
// =========================

import { GEAR_AFFIX_CONFIG } from "../config/gearAffixConfig.js";
import { getAffinityCategory } from "../data/affinityItems.js";
import { rollGearAffixes } from "./gearRolls.js";

function materialTier(typeId) {
  const name = String(typeId ?? "").replace(/^minecraft:/, "");
  // bow/crossbow/shield ไม่มีคำนำหน้าวัสดุ — จัดอยู่ tier 2 (ของกลาง ๆ)
  if (name === "bow" || name === "crossbow" || name === "shield") return 2;
  const material = name.split("_")[0];
  return GEAR_AFFIX_CONFIG.MATERIAL_TIERS[material] ?? 0;
}

/**
 * คืน list ของ affix สำหรับ item 1 ชิ้น — source ถูกกำหนดตอน collect
 * (ที่นี่คืนแค่ {stat, value} เพื่อให้ pure และเทสต์ง่าย)
 */
export function getAffixesForItem(typeId) {
  if (!GEAR_AFFIX_CONFIG.ENABLED || !typeId) return [];
  const category = getAffinityCategory(typeId);
  const tier = materialTier(typeId);
  if (!category || tier <= 0) return [];

  const values = GEAR_AFFIX_CONFIG.TIER_VALUES[tier] ?? {};
  const stats =
    category.type === "armor"
      ? GEAR_AFFIX_CONFIG.ARMOR_STATS
      : category.category === "bow" || category.category === "crossbow"
        ? GEAR_AFFIX_CONFIG.BOW_STATS
        : GEAR_AFFIX_CONFIG.WEAPON_STATS;

  return stats
    .filter((stat) => typeof values[stat] === "number" && values[stat] > 0)
    .map((stat) => ({ stat, value: values[stat] }));
}

/**
 * สแกน equipment ของผู้เล่น แล้วคืน modifier ทั้งหมดพร้อม source
 * source = `<slot>:<typeId>` → ถอดของชิ้นนั้นออก source หายทันที
 *
 * @param {object} player
 * @param {{rollStore?: object, onRoll?: (source:string, roll:object)=>void}} [options]
 *   rollStore = player DP "gearRolls" (ถ้าไม่ส่ง = สุ่มชั่วครั้งเดียว ไม่ persist)
 */
export function collectGearModifiers(player, options = {}) {
  if (!GEAR_AFFIX_CONFIG.ENABLED || !player?.getComponent) return [];
  const equippable = player.getComponent("minecraft:equippable");
  if (!equippable?.getEquipment) return [];

  const { rollStore = {}, onRoll } = options;
  const mods = [];
  for (const slot of GEAR_AFFIX_CONFIG.SLOTS) {
    const item = equippable.getEquipment(slot);
    if (!item?.typeId) continue;

    const source = `${slot}:${item.typeId}`;
    const baseAffixes = getAffixesForItem(item.typeId);
    if (baseAffixes.length === 0) continue;

    // สุ่มครั้งแรกที่เจอ source นี้ แล้ว caller เซฟลง DP — ใส่ของเดิมซ้ำ
    // ได้ rarity/c่าเดิม (source เดียวกัน) ไม่ต้อง reroll ทุก tick
    let roll = rollStore[source];
    if (!roll) {
      roll = rollGearAffixes(item.typeId, baseAffixes);
      if (typeof onRoll === "function") onRoll(source, roll);
    }

    for (const affix of baseAffixes) {
      const value = roll.rolls?.[affix.stat] ?? affix.value;
      mods.push({ ...affix, value, source, rarity: roll.rarity });
    }
  }
  return mods;
}

/** รวมค่า modifier ตาม stat — sum ภายใน layer เดียวกัน (ไม่คูณ) */
export function sumGearModifier(mods, stat) {
  return mods.reduce((total, mod) => (mod.stat === stat ? total + mod.value : total), 0);
}
