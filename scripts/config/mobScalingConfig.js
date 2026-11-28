// =========================
// mobScalingConfig.js
// Level band สำหรับสเกลมอนสเตอร์ตาม "Region" ไม่ใช่ตามเลเวลผู้เล่นตรง ๆ
// (หลัก @rpg: ถ้า scale เต็มตามผู้เล่น → growth ไม่รู้สึกว่ามีค่า)
//
//   - BANDS ตรงตามลำดับ: ตัวแรกที่ dimension + Y ตรงกันจะถูกใช้
//   - multiplier คูณ attack_damage และแปลงเป็น health_boost amplifier
//   - ไม่แตะบอสที่อยู่ใน EXP_OVERRIDES (มีค่าอยู่แล้ว)
// =========================

export const MOB_SCALING_CONFIG = {
  ENABLED: true,
  // แท็กที่ติดให้ entity เพื่อกันสเกลซ้ำ (entitySpawn อาจยิงซ้ำตอนโหลด chunk)
  TAG_PREFIX: "rpg_tier_",
  // health_boost 1 amplifier ≈ +4 HP; duration นานพอให้ไม่กระพริบระหว่าง tick
  EFFECT_DURATION_TICKS: 12000,
  // รีเฟรชก่อน effect หมดอายุเสมอ (10 นาที duration / 5 นาที refresh)
  EFFECT_REFRESH_TICKS: 6000,
  MAX_AMPLIFIER: 7,

  BANDS: [
    {
      id: "overworld_surface",
      dimension: "minecraft:overworld",
      minY: 60,
      maxY: 319,
      tier: 1,
      multiplier: 1.0,
    },
    {
      id: "overworld_cave",
      dimension: "minecraft:overworld",
      minY: 0,
      maxY: 59,
      tier: 2,
      multiplier: 1.35,
    },
    {
      id: "deep_dark",
      dimension: "minecraft:overworld",
      minY: -64,
      maxY: -1,
      tier: 4,
      multiplier: 2.5,
    },
    {
      id: "nether",
      dimension: "minecraft:nether",
      minY: 0,
      maxY: 127,
      tier: 3,
      multiplier: 1.9,
    },
    {
      id: "end",
      dimension: "minecraft:the_end",
      minY: 0,
      maxY: 255,
      tier: 5,
      multiplier: 3.0,
    },
  ],
};
