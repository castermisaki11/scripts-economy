// =========================
// gearAffixConfig.js
// Affix ของไอเทม vanilla ที่ใช้ได้จริงกับระบบ RPG — แยกต่างหากจาก Affinity
// (ความเชี่ยวชาญจากการใช้ของ) และจากแต้มสเตตัสที่ผู้เล่นลงเอง
//
// หลักการ (Pattern 1 ของ @rpg): base stats เป็นความจริงเดียว โบนัสจากของ
// ถูก " recompute จากของที่สวมอยู่ตอนนี้" ทุกครั้ง ไม่เขียนทับ base —
// ถอดของออก = source หาย = ค่าเดิมกลับมาเป๊ะ (ไม่ต้องลบด้วยค่า value)
// =========================

export const GEAR_AFFIX_CONFIG = {
  ENABLED: true,

  // วัสดุ → tier (อ่านจาก prefix ของ typeId เช่น minecraft:diamond_sword)
  MATERIAL_TIERS: {
    leather: 1,
    chainmail: 2,
    wooden: 1,
    stone: 2,
    golden: 2,
    iron: 3,
    diamond: 4,
    netherite: 5,
  },

  // ค่าโบนัสตาม tier — sum ภายใน layer เดียวกัน (ไม่คูณซ้อน)
  TIER_VALUES: [
    { attackDamage: 0, projectileDamage: 0, criticalChance: 0, maxHealth: 0, damageReduction: 0 },
    { attackDamage: 2, projectileDamage: 2, criticalChance: 0, maxHealth: 0, damageReduction: 1 },
    { attackDamage: 4, projectileDamage: 4, criticalChance: 0.5, maxHealth: 1, damageReduction: 2 },
    { attackDamage: 6, projectileDamage: 6, criticalChance: 1, maxHealth: 2, damageReduction: 3 },
    { attackDamage: 9, projectileDamage: 9, criticalChance: 1.5, maxHealth: 3, damageReduction: 4 },
    { attackDamage: 12, projectileDamage: 12, criticalChance: 2, maxHealth: 4, damageReduction: 5 },
  ],

  // สถิติที่ใช้จริงต่อหมวด — weapon ธรรมดา/ธนู/เกราะไม่เหมือนกัน
  WEAPON_STATS: ["attackDamage", "criticalChance"],
  BOW_STATS: ["projectileDamage", "criticalChance"],
  ARMOR_STATS: ["maxHealth", "damageReduction"],

  // สล็อตที่สแกน — เกราะ 4 ช่อง + มือหลัก/มือรอง
  SLOTS: ["Mainhand", "Offhand", "Head", "Chest", "Legs", "Feet"],

  // Rarity + affix rolling (หลัก @rpg: common 60 / uncommon 25 / rare 10 /
  // epic 4 / legendary 1) — rarity คูณค่าฐานของ tier, อีกชั้นสุ่ม ±15%
  RARITY: {
    WEIGHTS: [
      { id: "common", weight: 60 },
      { id: "uncommon", weight: 25 },
      { id: "rare", weight: 10 },
      { id: "epic", weight: 4 },
      { id: "legendary", weight: 1 },
    ],
    MULTIPLIER: {
      common: 1,
      uncommon: 1.15,
      rare: 1.35,
      epic: 1.6,
      legendary: 2,
    },
  },
  ROLL_SPREAD: 0.15,
  // กัน dynamic property "gearRolls" โตไม่หยุด — เก็บแค่ source ล่าสุด
  MAX_ROLL_ENTRIES: 64,
};
