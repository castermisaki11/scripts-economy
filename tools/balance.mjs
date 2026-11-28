#!/usr/bin/env node
// =========================
// tools/balance.mjs
// ตรวจ "จังหวะเลเวล" ของ User Level ด้วย pure function จาก levelUtils.js
// (ไม่แตะ @minecraft/server — รันด้วย node ได้บนเครื่อง/ใน CI)
//
//   npm run balance          # สรุป +- sample row + fail ถ้าออกจากเป้า
//   npm run balance -- --all # พิมพ์ทุกเลเวล 1-150
//
// สมมติฐาน XP/นาทีถูกเขียนชัดเจนด้านล่าง — เปลี่ยนที่นี่ถ้าแหล่ง EXP ในเกม
// เปลี่ยน (ตาราง mobExpTable.js / questConfig.js) แล้วรันใหม่ทุกครั้ง
// =========================

import { expToNext, addExp } from "../scripts/core/levelUtils.js";
import { STAT_CONFIG } from "../scripts/config/statConfig.js";
import { JOB_CONFIG } from "../scripts/config/jobConfig.js";
import { AFFINITY_CONFIG } from "../scripts/config/affinityConfig.js";
import { collectGearModifiers, sumGearModifier, getAffixesForItem } from "../scripts/core/gearAffixes.js";
import { rollGearAffixes } from "../scripts/core/gearRolls.js";
import { GEAR_AFFIX_CONFIG } from "../scripts/config/gearAffixConfig.js";
import { WEAPON_AFFINITY_MAP, ARMOR_AFFINITY_MAP } from "../scripts/data/affinityItems.js";

const MAX_LEVEL = 150;
const MAX_JOB_LEVEL = JOB_CONFIG.LEVEL.MAX_LEVEL;
const SHOW_ALL = process.argv.includes("--all");

/**
 * EXP ที่ผู้เล่นควรได้ต่อนาที ณ เลเวลนั้น
 *   Lv1  = 100  (ฆ่ามอบทั่วไป ~6-14 EXP × ~10 ตัว/นาที + ขุด/เควส)
 *   Lv50 = 300  (เริ่มเจอมอบ 20-50 EXP + บอส 125-1750 + เควส difficulty)
 *   Lv100= 500  (เกือบไม่ฆ่ามอบธรรมดาแล้ว ใช้บอส/เควสเป็นหลัก)
 * เป็น "สมมติฐานออกแบบ" ไม่ใช่ค่าที่วัดในเกม — ต้องทดสอบจริงในเซิร์ฟ
 */
const xpPerMinute = (level) => 100 + 4 * level;

/** เป้าหมายนาทีต่อเลเวล (จุดตรวจ + interpolation ระหว่างจุด) */
const CHECKPOINTS = [
  [1, 3],
  [5, 12.5],
  [10, 21.5],
  [25, 37.5],
  [50, 50],
  [100, 60],
  [150, 68],
];
// Job: reward ต่อแอคชันใน data/jobs.js อยู่ที่ 1-12 EXP — สมมติ 20 แอคชัน/นาที
// × ~3 EXP เฉลี่ย = 60 EXP/นาที (ไม่นับ VIP 2.25x / EXP_RATE)
const JOB_XP_PER_MINUTE = 60;
const JOB_CHECKPOINTS = [
  [1, 3],
  [5, 3.7],
  [10, 4.8],
  [25, 10.8],
  [MAX_JOB_LEVEL, 41.4],
];
// Affinity: gain 1 EXP ต่อ hit พร้อม cooldown 20 ticks → ~60 hit/นาที ต่อ category
const AFFINITY_XP_PER_MINUTE = 60;
const AFFINITY_CHECKPOINTS = [
  [1, 2],
  [5, 2.5],
  [10, 3.1],
  [25, 6.5],
  [50, 21.8],
];
const TOLERANCE = 0.2; // ±20% ของเป้า

function interpolateMinutes(checkpoints, level) {
  for (let i = 1; i < checkpoints.length; i++) {
    const [hiLevel, hiMin] = checkpoints[i];
    if (level > hiLevel) continue;
    const [loLevel, loMin] = checkpoints[i - 1];
    const t = (level - loLevel) / (hiLevel - loLevel);
    return loMin + t * (hiMin - loMin);
  }
  return checkpoints[checkpoints.length - 1][1];
}

const targetMinutes = (level) => interpolateMinutes(CHECKPOINTS, level);

const fmt = (n) => Math.round(n).toLocaleString("en-US");
const sampleLevels = new Set([1, 2, 5, 10, 25, 50, 100, 150]);

let failures = 0;
let cumulative = 0;
const rows = [];

console.log("balance — User Level pacing (ไม่ cap, ตรวจเลเวล 1-150)\n");
console.log("level | EXP ต่อเลเวล | EXP/นาที(สมมติ) | นาที/เลเวล | เป้า | สแต้มสะสม | ผล");

for (let level = 1; level <= MAX_LEVEL; level++) {
  const need = expToNext(level);
  cumulative += need;
  const rate = xpPerMinute(level);
  const minutes = need / rate;
  const target = targetMinutes(level);
  const deviation = Math.abs(minutes - target) / target;
  const ok = need > 0 && deviation <= TOLERANCE;
  if (!ok) failures++;

  rows.push({
    level,
    need,
    rate,
    minutes,
    target,
    points: STAT_CONFIG.STARTING_POINTS + (level - 1) * STAT_CONFIG.LEVEL.POINTS_PER_LEVEL,
    ok,
  });
}

for (const row of rows) {
  if (!SHOW_ALL && !sampleLevels.has(row.level)) continue;
  console.log(
    `${String(row.level).padStart(5)} | ${fmt(row.need).padStart(12)} | ${fmt(row.rate).padStart(15)} | ` +
      `${row.minutes.toFixed(1).padStart(10)} | ${row.target.toFixed(1).padStart(4)} | ` +
      `${String(row.points).padStart(10)} | ${row.ok ? "OK" : "FAIL"}`
  );
}

// addExp() ต้องขึ้นได้หลายเลเวลและไม่ทิ้ง EXP ค้าง — ตรวจ invariant แบบเร็ว
const need5 = expToNext(5);
const advanced = addExp({ level: 5, exp: need5 - 1 }, 2);
if (advanced.level !== 6 || advanced.levelsGained.length !== 1 || advanced.exp !== 1) {
  console.error(`FAIL addExp invariant: ${JSON.stringify(advanced)}`);
  failures++;
}

console.log(`\nEXP สะสมถึง Lv150: ${fmt(cumulative)} · แต้มฟรีสะสม: ${STAT_CONFIG.STARTING_POINTS + (MAX_LEVEL - 1) * STAT_CONFIG.LEVEL.POINTS_PER_LEVEL}`);

// Job — เส้นโค้งต่างหาก (cap 50) ตรวจแยกชุดเพราะแหล่ง EXP คนละแบบ
console.log("\nJob pacing (cap 50, สมมติ 60 EXP/นาที):");
console.log("level | EXP ต่อเลเวล | นาที/เลเวล | เป้า | ผล");
let jobCumulative = 0;
for (let level = 1; level <= MAX_JOB_LEVEL; level++) {
  const need = Math.round(JOB_CONFIG.LEVEL.BASE_EXP * Math.pow(JOB_CONFIG.LEVEL.GROWTH, level - 1));
  jobCumulative += need;
  const minutes = need / JOB_XP_PER_MINUTE;
  const target = interpolateMinutes(JOB_CHECKPOINTS, level);
  const ok = need > 0 && Math.abs(minutes - target) / target <= TOLERANCE;
  if (!ok) failures++;
  if (SHOW_ALL || sampleLevels.has(level)) {
    console.log(
      `${String(level).padStart(5)} | ${fmt(need).padStart(12)} | ${minutes.toFixed(1).padStart(10)} | ` +
        `${target.toFixed(1).padStart(4)} | ${ok ? "OK" : "FAIL"}`
    );
  }
}
console.log(`EXP สะสมถึง Job Lv${MAX_JOB_LEVEL}: ${fmt(jobCumulative)}`);

// Affinity — 1 EXP/hit, cap 50, ใช้สูตรเดียวกับ core/affinityUtils.expToNextLevel()
console.log("\nAffinity pacing (cap 50, สมมติ 60 hit/นาที):");
console.log("level | EXP ต่อเลเวล | นาที/เลเวล | เป้า | ผล");
let affinityCumulative = 0;
for (let level = 1; level <= MAX_JOB_LEVEL; level++) {
  const need = Math.round(
    AFFINITY_CONFIG.EXP.BASE * Math.pow(AFFINITY_CONFIG.EXP.GROWTH, level - 1)
  );
  affinityCumulative += need;
  const minutes = need / AFFINITY_XP_PER_MINUTE;
  const target = interpolateMinutes(AFFINITY_CHECKPOINTS, level);
  const ok = need > 0 && Math.abs(minutes - target) / target <= TOLERANCE;
  if (!ok) failures++;
  if (SHOW_ALL || sampleLevels.has(level)) {
    console.log(
      `${String(level).padStart(5)} | ${fmt(need).padStart(12)} | ${minutes.toFixed(1).padStart(10)} | ` +
        `${target.toFixed(1).padStart(4)} | ${ok ? "OK" : "FAIL"}`
    );
  }
}
console.log(`EXP สะสมถึง Affinity Lv${MAX_JOB_LEVEL}: ${fmt(affinityCumulative)}`);

// Gear affix — equipping/unequipping ทุก item ต้องคืน derived stats เท่าเดิม
// และลบตาม source id เท่านั้น (ไม่ลบด้วย value ที่ซ้ำกัน)
console.log("\nGear affix invariant (source-id):");
const fakePlayer = (equipment) => ({
  getComponent: (name) =>
    name === "minecraft:equippable" ? { getEquipment: (slot) => equipment[slot] } : null,
});
const allGearIds = [...Object.keys(WEAPON_AFFINITY_MAP), ...Object.keys(ARMOR_AFFINITY_MAP)];
let seed = 1;
const seededRng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let gearFailures = 0;
for (const typeId of allGearIds) {
  const slot = WEAPON_AFFINITY_MAP[typeId] ? "Mainhand" : "Head";
  const on = collectGearModifiers(fakePlayer({ [slot]: { typeId } }));
  const off = collectGearModifiers(fakePlayer({}));
  const sourceOk = on.length > 0 && on.every((m) => m.source === `${slot}:${typeId}` && m.value > 0);
  const restored = on.every((m) => sumGearModifier(off, m.stat) === 0);

  // rarity/c่าที่สุ่มต้องอยู่ในตารางและมากกว่า 0 ทุก stat
  const baseAffixes = getAffixesForItem(typeId);
  const rolled = rollGearAffixes(typeId, baseAffixes, seededRng);
  const rarityOk = GEAR_AFFIX_CONFIG.RARITY.WEIGHTS.some((r) => r.id === rolled.rarity);
  const rollsOk = baseAffixes.every((a) => rolled.rolls[a.stat] > 0);

  if (!sourceOk || !restored || !rarityOk || !rollsOk) {
    console.error(`  FAIL ${typeId}: source=${sourceOk} restored=${restored} rarity=${rarityOk} rolls=${rollsOk}`);
    gearFailures++;
  }
}
// ถอด 1 ชิ้นต้องไม่กระทบอีกชิ้นที่ยังสวมอยู่ — ใช้ rollStore ร่วมกันเหมือน player DP
const twoItems = { Mainhand: { typeId: "minecraft:netherite_sword" }, Head: { typeId: "minecraft:netherite_helmet" } };
const sharedRolls = {};
const collectWithStore = (equipment) =>
  collectGearModifiers(fakePlayer(equipment), {
    rollStore: sharedRolls,
    onRoll: (source, roll) => { sharedRolls[source] = roll; },
  });
const before = collectWithStore(twoItems);
const after = collectWithStore({ Head: twoItems.Head });
const untouched = after.every((m) => before.some((b) => b.source === m.source && b.value === m.value));
if (!untouched || after.some((m) => m.source.startsWith("Mainhand:"))) {
  console.error("  FAIL source removal: ถอดอาวุธกระทบ mod ของเกราะ");
  gearFailures++;
}
failures += gearFailures;
console.log(`  ตรวจ ${allGearIds.length} item + source-isolation → ${gearFailures === 0 ? "OK" : `${gearFailures} FAIL`}`);

if (failures > 0) {
  console.error(`\nBALANCE FAIL — ${failures} level(s) นอกเป้า ±${TOLERANCE * 100}%`);
  process.exit(1);
}
console.log(`\nBALANCE OK — User 1-${MAX_LEVEL}, Job/Affinity 1-${MAX_JOB_LEVEL} อยู่ในเป้า ±${TOLERANCE * 100}% · gear source-id + rarity roll ถูกต้อง`);
