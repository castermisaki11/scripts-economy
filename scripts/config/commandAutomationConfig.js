// =========================
// commandAutomationConfig.js
// ค่าตั้งค่าระบบ Command Automation ของ Admin
// ครอบคลุม: งานรันซ้ำหลายรายการ, กลุ่มงาน, step chain, preset/macro,
// เงื่อนไขก่อนรัน, log & safety guard, และโหมดรันตามจำนวนครั้ง/เวลา
// =========================

export const COMMAND_AUTOMATION_CONFIG = {
  // World dynamic property key สำหรับเก็บ jobs/presets/logs
  STORAGE_KEY: "cmdAuto:data",

  // ขีดจำกัดข้อมูล (กัน dynamic property โตเกินและกัน UI ล้น)
  MAX_JOBS: 20,
  MAX_GROUPS: 10,
  MAX_PRESETS: 20,
  MAX_PRESET_COMMANDS: 10,
  MAX_LOGS: 100,
  MAX_NAME_LENGTH: 32,
  MAX_COMMAND_LENGTH: 256,
  MAX_STEPS: 5,
  MAX_STEP_DELAY_TICKS: 200,
  MAX_IMPORT_CHARS: 20000,
  EXPORT_SCHEMA_VERSION: 1,

  // ช่วงเวลา interval ของงานรันซ้ำ
  MIN_INTERVAL_TICKS: 10,
  MAX_INTERVAL_TICKS: 200,
  DEFAULT_INTERVAL_TICKS: 20,

  // โหมดรันตามจำนวนครั้ง/เวลา
  MAX_COUNT: 1000,
  MAX_DURATION_SECONDS: 3600,
  DEFAULT_COUNT: 10,
  DEFAULT_DURATION_SECONDS: 60,
  MODE_TYPES: ["forever", "count", "duration"],

  // ความเสถียร/สถิติ (Idea 13/19)
  MAX_AUTO_DISABLE_FAIL_STREAK: 20,
  DEFAULT_AUTO_DISABLE_FAIL_STREAK: 0, // 0 = ปิด

  // แจ้งเตือน event trigger (Idea 16)
  EVENT_NOTIFY_DEFAULT: false,

  // Trigger ของงาน
  TRIGGER_TYPES: ["interval", "event"],
  EVENT_TYPES: ["playerJoin", "playerLevelUp", "questComplete", "bossKill"],
  DEFAULT_EVENT_COOLDOWN_SECONDS: 30,
  MAX_EVENT_COOLDOWN_SECONDS: 3600,

  // เงื่อนไขก่อนรัน (แบบง่าย ใช้ใน UI)
  CONDITION_TYPES: [
    "none",
    "playersOnlineGte",
    "isNight",
    "entityCountGt",
    "itemCountGt",
    "xpOrbCountGt",
  ],

  // Scope / Targeting (Idea 2)
  SCOPE_TYPES: ["global", "dimension", "radius", "playerTag"],
  DIMENSION_IDS: ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"],
  MAX_RADIUS: 256,
  DEFAULT_RADIUS: 32,
  MAX_SCOPE_TARGETS: 20,

  // คำสั่งเสี่ยงที่บล็อกจากเมนูนี้ (ตรวจแบบ contains หลัง normalize lowercase)
  // Admin สามารถปรับรายการนี้ใน config ได้
  BLACKLIST: [
    "op ",
    "deop ",
    "permission",
    "allowlist",
    "whitelist",
    "ban",
    "kick",
    "stop",
    "reload",
    "script ",
    "scriptevent",
    "function ",
    "tag @a add admin",
    "tag @p add admin",
    "tag @s add admin",
  ],
};
