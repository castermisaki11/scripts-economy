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

const MAX_LEVEL = 150;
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
const TOLERANCE = 0.2; // ±20% ของเป้า

function targetMinutes(level) {
  for (let i = 1; i < CHECKPOINTS.length; i++) {
    const [hiLevel, hiMin] = CHECKPOINTS[i];
    if (level > hiLevel) continue;
    const [loLevel, loMin] = CHECKPOINTS[i - 1];
    const t = (level - loLevel) / (hiLevel - loLevel);
    return loMin + t * (hiMin - loMin);
  }
  return CHECKPOINTS[CHECKPOINTS.length - 1][1];
}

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

// Job/affinity ใช้คนละเส้นโค้ง — แจ้งเตือนอย่างเดียว (ยังไม่ได้ปรับในรอบนี้)
const jobTo50 = Array.from({ length: 49 }, (_, i) =>
  Math.round(JOB_CONFIG.LEVEL.BASE_EXP * Math.pow(JOB_CONFIG.LEVEL.GROWTH, i))
).reduce((a, b) => a + b, 0);
console.log(`[note] Job Lv50 ต้องการ EXP สะสม ~${fmt(jobTo50)} (เติบโต ${JOB_CONFIG.LEVEL.GROWTH}x/เลเวล) แต่ reward ต่อแอคชันอยู่ที่ 1-12 EXP — เส้นนี้ยังไม่ได้จูน`);

if (failures > 0) {
  console.error(`\nBALANCE FAIL — ${failures} level(s) นอกเป้า ±${TOLERANCE * 100}%`);
  process.exit(1);
}
console.log(`\nBALANCE OK — ทุกเลเวล 1-${MAX_LEVEL} อยู่ในเป้า ±${TOLERANCE * 100}%`);
