// =========================
// mobScaling.js
// สเกลความแข็งของมอนสเตอร์ตาม level band ของ "พื้นที่" (ไม่ตามผู้เล่นตรง ๆ)
// ใช้กับ entitySpawn ตอนโมดูลโหลด — ไม่ต้องมีคำสั่ง/UI เพิ่ม
// =========================

import { system } from "@minecraft/server";
import { subscribeSafe } from "../core/eventGuard";
import { MOB_SCALING_CONFIG } from "../config/mobScalingConfig";
import { EXP_OVERRIDES } from "../data/mobExpTable";

const BOSS_IDS = new Set(Object.keys(EXP_OVERRIDES));

// เลือก band แรกที่ dimension + Y ตรงกัน (config เรียงไว้แล้ว)
export function getBandForEntity(entity) {
  const dimension = entity?.dimension?.id;
  const y = entity?.location?.y;
  if (!dimension || typeof y !== "number") return null;
  return (
    MOB_SCALING_CONFIG.BANDS.find(
      (band) => band.dimension === dimension && y >= band.minY && y <= band.maxY
    ) ?? null
  );
}

// amplifier ของ health_boost (0-based) จากตัวคูณ — multiplier 1.0 = ไม่มี effect
// band ที่ถูกสเกล (tier>=2) ต้องได้อย่างน้อย amplifier 1 (เดิม tier2 ค่า 0
// เลยไม่มี effect เลย แม้ damage ถูกคูณแล้ว)
function healthAmplifier(multiplier) {
  if (multiplier <= 1) return 0;
  const raw = Math.round((multiplier - 1) * 4) - 1;
  return Math.max(1, Math.min(MOB_SCALING_CONFIG.MAX_AMPLIFIER, raw));
}

// เก็บ entity ที่ถูกสเกลไว้เพื่อรีเฟรช effect — ใช้ reference ตรง ๆ (ไม่ต้อง
// world.getEntity ทุกครั้ง) และลบออกเมื่อ entity ไม่ valid อีกต่อไป
const scaledMobs = new Map();

function applyHealthEffect(entity, amplifier) {
  if (amplifier <= 0 || typeof entity?.addEffect !== "function") return;
  try {
    // showParticles:false — ได้ stat โดยไม่มีควัน/พาร์ติเคิลโชว์
    entity.addEffect("health_boost", MOB_SCALING_CONFIG.EFFECT_DURATION_TICKS, {
      amplifier,
      showParticles: false,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * ใช้โบนัสกับ entity 1 ตัว — คืน band ที่ถูกใช้ หรือ null ถ้าไม่สเกล
 * กันซ้ำด้วย tag `rpg_tier_<id>` (bedrock ยิง entitySpawn ซ้ำได้)
 */
export function scaleMob(entity) {
  if (!entity?.isValid || entity.typeId === "minecraft:player") return null;
  if (BOSS_IDS.has(entity.typeId)) return null;

  const band = getBandForEntity(entity);
  if (!band || band.tier <= 1) return null;

  const tag = `${MOB_SCALING_CONFIG.TAG_PREFIX}${band.id}`;
  if (typeof entity.hasTag === "function" && entity.hasTag(tag)) return null;
  if (typeof entity.addTag === "function") entity.addTag(tag);

  try {
    const attack = entity.getComponent("minecraft:attack_damage");
    if (attack && typeof attack.value === "number") {
      attack.value = Math.round(attack.value * band.multiplier * 10) / 10;
    }
  } catch {
    // entity บางชนิดไม่มี attack_damage component — ข้ามเงียบ ๆ
  }

  const amplifier = healthAmplifier(band.multiplier);
  if (applyHealthEffect(entity, amplifier)) {
    scaledMobs.set(entity.id, { entity, amplifier });
  }

  return band;
}

// รีเฟรชก่อน effect หมดอายุ — tag ใช้กัน entitySpawn ซ้ำอย่างเดียว
if (MOB_SCALING_CONFIG.ENABLED) {
  system.runInterval(() => {
    for (const [id, record] of scaledMobs) {
      if (!record.entity?.isValid) {
        scaledMobs.delete(id);
        continue;
      }
      applyHealthEffect(record.entity, record.amplifier);
    }
  }, MOB_SCALING_CONFIG.EFFECT_REFRESH_TICKS);
}

if (MOB_SCALING_CONFIG.ENABLED) {
  subscribeSafe(
    ["entitySpawn"],
    (event) => {
      try {
        scaleMob(event.entity);
      } catch (error) {
        console.warn("[MobScaling] entitySpawn handler error:", error);
      }
    },
    "MobScaling"
  );
}
