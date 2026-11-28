// Runtime smoke + behavior checks ด้วย stub @minecraft/server
// รันผ่าน: npm run test:runtime
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const src = (rel) => pathToFileURL(join(ROOT, "scripts", rel)).href;
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

let checks = 0;
const ok = (label) => {
  checks++;
  console.log(`  OK ${label}`);
};

// 1) โหลดทุกโมดูลจริง — จับ missing export / duplicate export / cycle ตอน link
await import(src("index.js"));
ok("load scripts/index.js กับทุกโมดูล");

// 2) โครงสร้างเมนูตามที่จัดระเบียบไว้ใน v1.6.9
const uiConfig = await import(src("config/uiConfig.js"));
assert.equal(uiConfig.ADMIN_MENU_ITEMS[0].id, "checkPlayer");
assert.ok(uiConfig.SHOP_MENU_ITEMS.some((item) => item.id === "market"));
assert.deepEqual(uiConfig.TRAVEL_MENU_ITEMS.map((item) => item.id), ["tp", "home"]);
assert.ok(!uiConfig.MAIN_MENU_ITEMS.some((item) => ["tp", "home", "market", "checkPlayer"].includes(item.id)));
ok("menu layout: Admin[0]=checkPlayer, การเงินมี market, travel=[tp,home]");

// 3) ทุก locale key ที่ config อ้างต้องมีใน th.js
const locale = read("scripts/ui/locale/th.js");
const localeKeys = new Set([...locale.matchAll(/^\s*"([^"]+)"\s*:/gm)].map((m) => m[1]));
const configFiles = ["config/uiConfig.js", "config/menuToggleConfig.js", "config/affinityConfig.js"];
const referenced = [];
for (const file of configFiles) {
  const text = read(`scripts/${file}`);
  for (const m of text.matchAll(/(?:labelKey|titleKey|nameKey):\s*"([^"]+)"/g)) referenced.push(m[1]);
}
const missingLocale = [...new Set(referenced.filter((key) => !localeKeys.has(key)))];
assert.deepEqual(missingLocale, []);
ok(`locale ตรงกัน ${referenced.length} key (affinity/menu ครบ)`);

// 4) Mob scaling — ได้ band, damage ถูกคูณ, effect ไม่โชว์พาร์ติเคิล
const { scaleMob } = await import(src("systems/mobScaling.js"));
const effectCalls = [];
const attack = { value: 3 };
const fakeMob = {
  isValid: true,
  id: "fake-mob-1",
  typeId: "minecraft:zombie",
  dimension: { id: "minecraft:nether" },
  location: { x: 0, y: 64, z: 0 },
  hasTag: () => false,
  addTag() {},
  getComponent: (name) => (name === "minecraft:attack_damage" ? attack : null),
  addEffect: (id, duration, options) => effectCalls.push({ id, duration, options }),
};
const band = scaleMob(fakeMob);
assert.equal(band?.id, "nether");
assert.equal(attack.value, 5.7);
assert.equal(effectCalls.length, 1);
assert.equal(effectCalls[0].id, "health_boost");
assert.equal(effectCalls[0].options.showParticles, false);
assert.ok(effectCalls[0].options.amplifier > 0);
assert.equal(scaleMob({ ...fakeMob, typeId: "minecraft:player" }), null);
assert.equal(scaleMob({ ...fakeMob, typeId: "minecraft:warden" }), null);
const mobConfig = await import(src("config/mobScalingConfig.js"));
assert.ok(mobConfig.MOB_SCALING_CONFIG.EFFECT_REFRESH_TICKS < mobConfig.MOB_SCALING_CONFIG.EFFECT_DURATION_TICKS);
ok("mobScaling: nether band, damage 3→5.7, effect ไม่มีพาร์ติเคิล + รีเฟรชก่อนหมดอายุ");

// 5) Admin enchant ใช้ level จาก EnchantmentTypes (stub = ค่า vanilla)
const { enchantItemStack } = await import(src("systems/adminEnchant.js"));
const added = [];
const fakeStack = {
  getComponent: (name) =>
    name === "minecraft:enchantable"
      ? {
          canAddEnchantment: () => true,
          addEnchantment: (entry) => added.push(entry),
        }
      : null,
};
assert.equal(await enchantItemStack(fakeStack), true);
const levelOf = (id) => added.find((entry) => entry.type?.id === id)?.level;
assert.equal(levelOf("minecraft:sharpness"), 5);
assert.equal(levelOf("minecraft:protection"), 4);
assert.equal(levelOf("minecraft:mending"), 1);
ok("adminEnchant: sharpness 5 / protection 4 / mending 1 (ค่าจาก API)");

// 6) Gear affix ยังอยู่กับ source-id หลังเพิ่ม rarity roll
const { collectGearModifiers, sumGearModifier } = await import(src("core/gearAffixes.js"));
const fakePlayer = (equipment) => ({
  getComponent: (name) =>
    name === "minecraft:equippable" ? { getEquipment: (slot) => equipment[slot] } : null,
});
const rollStore = {};
const onRoll = (source, roll) => { rollStore[source] = roll; };
const before = collectGearModifiers(fakePlayer({ Mainhand: { typeId: "minecraft:diamond_sword" } }), { rollStore, onRoll });
assert.ok(before.length > 0);
assert.ok(before.every((mod) => mod.source === "Mainhand:minecraft:diamond_sword" && mod.value > 0));
assert.ok(before.some((mod) => mod.rarity));
const after = collectGearModifiers(fakePlayer({}), { rollStore, onRoll });
assert.equal(sumGearModifier(after, "attackDamage"), 0);
ok("gear affix: rarity roll + source-id ถอดของแล้วค่าเป็น 0");

console.log(`\nRUNTIME OK — ${checks} กลุ่มตรวจผ่าน`);
