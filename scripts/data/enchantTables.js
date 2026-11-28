// =========================
// enchantTables.js
// แคตตาล็อกเอนช้านต์สำหรับระบบ Admin "เอนช้านต์ทั้งชุดในคลิกเดียว" —
// รายชื่อ + ระดับสูงสุดที่ถูกต้องของแต่ละเอนช้านต์ เก็บไว้ที่นี่จุดเดียว
// (data-driven ตาม CONTRIBUTING.md: catalog อยู่ใน data/ ไม่ hardcode
// กระจายใน systems/) ระบบที่เรียกใช้คือ systems/adminEnchant.js
//
// ENCHANT_MASTER_ORDER: ลำดับความสำคัญ (เอนช้านต์ที่ "ดีที่สุด" ของแต่ละ
//   กลุ่มความขัดแย้งอยู่หน้าสุด) — เวลาใส่จริงระบบจะลูปตามลำดับนี้ และใช้
//   try/catch ข้ามตัวที่ใส่ไม่ได้ (ชนกับชนิดไอเทม หรือขัดแย้งกันเอง เช่น
//   sharpness vs smite) ผลคือไอเทมได้เอนช้านต์ครบที่เกมอนุญาต โดยสายที่
//  อยู่หน้าสุดในลิสต์นี้จะเป็นผู้ชนะถ้ามี conflict
// ENCHANT_MAX_LEVEL: ค่า cap แบบ vanilla เป็นแค่ fallback — ระบบ adminEnchant
//   ถาม `EnchantmentTypes.get(id).maxLevel` จาก runtime ก่อนเสมอ (ค่าจากเกม
//   ที่ติดตั้งจริง) ถ้า API ไม่มีค่อยใช้ตารางนี้
// =========================

// ลำดับความสำคัญ: ดีที่สุดของแต่ละกลุ่มความขัดแย้งอยู่หน้าสุด
export const ENCHANT_MASTER_ORDER = [
  // ดาเมจอาวุธ (sharpness ชนะ smite/bane)
  "sharpness",
  "smite",
  "bane_of_arthropods",
  "fire_aspect",
  "looting",
  "knockback",
  "sweeping",
  // เกราะป้องกัน (protection ชนะ fire/blast/projectile)
  "protection",
  "fire_protection",
  "blast_protection",
  "projectile_protection",
  "thorns",
  "feather_falling",
  "depth_strider",
  "frost_walker",
  "soul_speed",
  "respiration",
  "aqua_affinity",
  "swift_sneak",
  // ตรีงอน (ไปด้วยกันได้ทั้งหมด)
  "loyalty",
  "impaling",
  "riptide",
  "channeling",
  // ธนู/หน้ามวย (multishot ชนะ piercing; infinity ชนะ mending บนธนู)
  "multishot",
  "piercing",
  "power",
  "punch",
  "flame",
  "infinity",
  // เครื่องมือ
  "fortune",
  "silk_touch",
  "efficiency",
  // สากล (ลูปท้ายสุด)
  "unbreaking",
  "mending",
  "vanishing_curse",
  "binding_curse"
];

// ระดับสูงสุด "ตามเกมต้นฉบับ" (vanilla cap) — ใช้เป็น fallback กรณี runtime
// ไม่มี API `EnchantmentTypes.get(id).maxLevel` ให้ถามค่าจริง (adminEnchant.js
// จะถาม API ก่อนเสมอ แล้วค่อยมาที่ตารางนี้)
export const ENCHANT_MAX_LEVEL = {
  sharpness: 5,
  smite: 5,
  bane_of_arthropods: 5,
  fire_aspect: 2,
  looting: 3,
  knockback: 2,
  sweeping: 3,
  protection: 4,
  fire_protection: 4,
  blast_protection: 4,
  projectile_protection: 4,
  thorns: 3,
  feather_falling: 4,
  depth_strider: 3,
  frost_walker: 2,
  soul_speed: 3,
  respiration: 3,
  aqua_affinity: 1,
  swift_sneak: 3,
  loyalty: 3,
  impaling: 5,
  riptide: 3,
  channeling: 1,
  multishot: 1,
  piercing: 4,
  power: 5,
  punch: 2,
  flame: 1,
  infinity: 1,
  fortune: 3,
  silk_touch: 1,
  efficiency: 5,
  unbreaking: 3,
  mending: 1,
  vanishing_curse: 1,
  binding_curse: 1
};
