// =========================
// gearRolls.js
// สุ่ม rarity + ค่า affix ของของที่สวมอยู่ — pure function ไม่แตะ Database
// (caller เป็นคนเก็บ roll ลง player DP "gearRolls" แบบ source-id)
// =========================

import { GEAR_AFFIX_CONFIG } from "../config/gearAffixConfig.js";

/** สุ่ม rarity ตามน้ำหนักใน config */
export function rollRarity(rng = Math.random) {
  const table = GEAR_AFFIX_CONFIG.RARITY.WEIGHTS;
  const total = table.reduce((sum, entry) => sum + entry.weight, 0);
  let pick = rng() * total;
  for (const entry of table) {
    pick -= entry.weight;
    if (pick < 0) return entry.id;
  }
  return table[table.length - 1].id;
}

/**
 * สุ่มค่าของ affix ทั้งหมดของ item หนึ่งชิ้น
 * @param {string} typeId ใช้เป็น seed/comment — ค่าจริงมาจาก baseAffixes
 * @param {{stat:string, value:number}[]} baseAffixes
 * @param {() => number} rng
 */
export function rollGearAffixes(typeId, baseAffixes, rng = Math.random) {
  const rarity = rollRarity(rng);
  const multiplier = GEAR_AFFIX_CONFIG.RARITY.MULTIPLIER[rarity] ?? 1;
  const rolls = {};
  for (const affix of baseAffixes) {
    const spread = 1 + (rng() * 2 - 1) * GEAR_AFFIX_CONFIG.ROLL_SPREAD;
    const value = affix.value * multiplier * spread;
    rolls[affix.stat] = Math.round(value * 100) / 100;
  }
  return { typeId, rarity, rolls };
}

/** เก็บ roll ลง store แบบ source-id + ตัดของเก่าที่สุดเมื่อเกิน cap */
export function storeGearRoll(store, source, roll) {
  store[source] = roll;
  const keys = Object.keys(store);
  while (keys.length > GEAR_AFFIX_CONFIG.MAX_ROLL_ENTRIES) {
    delete store[keys.shift()];
  }
  return store;
}
