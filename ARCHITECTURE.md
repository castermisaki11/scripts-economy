# ARCHITECTURE.md — scripts-economy

> เอกสารอ้างอิงโครงสร้างโค้ดทั้งหมดของ addon (Script API, Minecraft Bedrock)
>
> **Bedrock API/Command reference:** ก่อนใช้หรือแก้ `@minecraft/server`, `@minecraft/server-ui` หรือ command ให้ค้นใน [`docs/bedrock-db/`](docs/bedrock-db/README.md) ก่อนเสมอ ห้ามเดา signature/syntax.
> อ่านโค้ดจริง 130 ไฟล์ / 22,367 บรรทัด (อัปเดต 2026-12-02) · version ตาม `package.json`

## สารบัญ

1. [ภาพรวม](#1-ภาพรวม)
2. [การเริ่มทำงาน (startup)](#2-การเริ่มทำงาน-startup)
3. [แผนที่โฟลเดอร์](#3-แผนที่โฟลเดอร์)
4. [Config](#4-config)
5. [Data](#5-data)
6. [Core utilities](#6-core-utilities)
7. [Database / storage keys](#7-database--storage-keys)
8. [คำสั่งผู้เล่น (command reference)](#8-คำสั่งผู้เล่น-command-reference)
9. [Systems](#9-systems)
10. [Quest subsystem](#10-quest-subsystem)
11. [UI](#11-ui)
12. [Build / release](#12-build--release)
13. [ปัญหาที่พบในโค้ดปัจจุบัน](#13-ปัญหาที่พบในโค้ดปัจจุบัน)
14. [แนวทางเพิ่มฟีเจอร์](#14-แนวทางเพิ่มฟีเจอร์)

## สถิติโค้ด

| โฟลเดอร์ | ไฟล์ | บรรทัด |
|---|---:|---:|
| `scripts/commands/` | 17 | 1,123 |
| `scripts/config/` | 15 | 1,523 |
| `scripts/core/` | 27 | 3,041 |
| `scripts/data/` | 14 | 1,845 |
| `scripts/database/` | 5 | 295 |
| `scripts/systems/` (ไม่รวม quests) | 21 | 7,171 |
| `scripts/systems/quests/` | 11 | 1,455 |
| `scripts/systems/quests/ui/` | 5 | 880 |
| `scripts/test/` | 1 | 258 |
| `scripts/ui/framework/` | 3 | 650 |
| `scripts/ui/components/` | 6 | 2,544 |
| `scripts/ui/locale/` | 2 | 1,242 |
| `scripts/ui/settings/` | 2 | 317 |
| `scripts/index.js` | 1 | 23 |
| **รวม** | **130** | **22,367** |

## 1. ภาพรวม

Minecraft Bedrock **behavior pack** แบบ Script API ล้วน ๆ (ES modules ไม่มี transpile/bundler) ให้เศรษฐกิจครบชุด: เงิน/ธนาคารกลาง ร้านซื้อ-ขาย ตลาดผู้เล่น อาชีพ คลาส/สเตตัส 3 ระบบเลเวล เควส 4 แบบ (Bounty/Daily/Weekly/Chain) + Achievement, บ้าน/วาป, เก็บของอัตโนมัติ, สแกนแร่, ระบบ admin

- **Entry:** `manifest.json` → `scripts/index.js` · dependencies `@minecraft/server 2.9.0`, `@minecraft/server-ui 2.1.0`, `min_engine_version [1,26,40]`, capability `script_eval`
- **version:** `package.json` → `1.8.4` → sync ไป `manifest.header.version`/`modules[].version` + `scripts/core/constants.js:ADDON_VERSION` (`tools/bump-version.mjs`) ทุกตัวตรงกันแล้ว
- **currency:** DP `"money"` ต่อ player + world DP `"bank"` (ภาษีทุกแหล่งเข้าธนาคารกลาง) + scoreboard objective `"prakan_money"` สำหรับ leaderboard
- **UI:** หนังสือ `minecraft:paper` nameTag `ZEN` + คำสั่ง `prakan:*` 34 คำสั่ง (build no-admin เหลือ 30) · ทุกข้อความผ่าน `t()` locale ภาษาไทย
- **Build:** `node tools/build-mcpack.mjs` → `dist/*.mcpack` 2 แบบ — full กับ no-admin (ต่างกันแค่ `ADMIN_FEATURES_ENABLED` ถูก rewrite ชั่วคราว)
- **✅ สถานะโค้ดปัจจุบัน (หลังรอบแก้บัค):** missing-import ทั้งหมด (`Database`, `safeAsync`, `getContainerSize`, `getBankBalance`, market UI) ถูกเติม/แยกโมดูลแล้ว · `Storage.js` persist ผ่าน player dynamic property จริง · `scripts/index.js` import `database/Init` แล้ว · `mcs check` = 0 error/0 warning · `mcs test` ผ่าน · โหลด `index.js` ด้วย stub `@minecraft/server` สำเร็จ — รายการบัคเดิมดูข้อ 13 เก็บไว้เป็นประวัติ
## 2. การเริ่มทำงาน (startup)

```
Bedrock → manifest.modules[].entry = scripts/index.js
   │  ES modules ถูก evaluate ทั้งหมดก่อน event ใด ๆ (ลำดับ import มีความสำคัญ)
   ├─ core/buffManager            → system.runInterval 20 ticks (reconcile buff)
   ├─ ui/components/mainUi        → globalThis.mainMenu = new MainMenu(); .initialize()
   ├─ systems/autoCollect         → class (instance ถูกสร้างโดย mainUi)
   ├─ systems/newPlayerRewards    → playerSpawn
   ├─ systems/scoreboard          → worldLoad + event
   ├─ systems/ownerSetup          → playerSpawn (auto-tag admin)
   ├─ systems/statSystem          → playerSpawn/Respawn + interval 20 ticks
   ├─ systems/playerLevel         → entityDie/blockBreak/spawn
   ├─ systems/combatAttributes    → entityHurt + interval 5 ticks
   ├─ systems/affinitySystem      → entityHurt + interval 20 ticks
   ├─ systems/effectResetOnJoinLeave → spawn/leave + beforeEvents.playerLeave
   ├─ systems/mobScaling          → system.runInterval 20 ticks (สเกล HP/damage ตามพื้นที่)
   ├─ systems/commandAutomation   → worldLoad rehydrate jobs/groups + runtime intervals/step chains (Admin command automation)
   └─ commands/registerCommands   → import 16 ไฟล์คำสั่ง → definePlayerCommand() ต่อคิว → installCommands()
                                     → system.beforeEvents.startup.subscribe(...)
```

- **ลำดับ load-bearing:** `registerCommands` ต้องมาหลัง `mainUi` · ทุกไฟล์คำสั่งต้อง `definePlayerCommand()` ก่อน `installCommands()` เพราะ `installed` guard ทำให้เรียกซ้ำไม่มีผล
- **startup event:** registry ทำ `registerEnum(name, values)` ทุกตัวก่อน `registerCommand` แล้ว try/catch ต่อคำสั่ง (`[Commands] registered <name>` / `FAILED ...`)
- **worldLoad event:** `core/worldLoad.js` log `[Addon] mcpe-economy-system v1.8.4[ (no-admin)]` แล้วรัน callback ตามลำดับ Register พร้อม try/catch — ได้แก่สร้าง objective `prakan_money` (`economyUtils`) และ `gamerule sendcommandfeedback false` (`index.js`)
- **subscribeSafe** (`core/eventGuard.js`) ใช้เฉพาะ `world.afterEvents[*]`: ลองชื่อ event ตาม array (เช่น `BLOCK_BREAK_EVENTS = ["playerBlockBreak","playerBreakBlock"]`) แล้ว warn ถ้าไม่มี · `system.beforeEvents.startup` subscribe ตรง ๆ
- `index.js` import `./database/Init` แล้ว → มี playerSpawn (โหลด) + `beforeEvents.playerLeave` (เซฟก่อนออก) ของชั้น database (ดูข้อ 7)
## 3. แผนที่โฟลเดอร์

| โฟลเดอร์ | บทบาท |
|---|---|
| `scripts/index.js` | entry เดียว — side-effect imports + ปิด command feedback |
| `scripts/config/` | ค่าสมดุล/UI/build flag 15 ไฟล์ (เพิ่ม `mobScalingConfig`, `gearAffixConfig`, `commandAutomationConfig`) |
| `scripts/data/` | ตารางคงที่ 14 ไฟล์ — 216 item, 11 หมวดร้าน, 14 effect, 3 อาชีพ/60 ตาราง, pool/objective/chain/achievement เควส, mob exp, whitelist, enchant, affinity map |
| `scripts/core/` | utilities ร่วม 27 ไฟล์ — economy, stat, affinity, buff, event guard, command registry, locale-backed message/confirm, item/time/scoreboard/player/container helpers, gear affix + roll, cache, worldLoad |
| `scripts/database/` | แยกชั้น persistence 5 ไฟล์ — Schema/Cache/Storage/Database/Init (Import เข้า entry ผ่าน `index.js` แล้ว) |
| `scripts/commands/` | 16 ไฟล์คำสั่ง + `registerCommands.js` (queue/install) |
| `scripts/systems/` | 21 ระบบหลัก (เพิ่ม `mobScaling`, `commandAutomation`) + `systems/quests/` (11 ไฟล์ + UI 5 ไฟล์) |
| `scripts/ui/` | framework 3 · components 6 · locale 2 · settings 2 |
| `scripts/test/validate.js` | validator แบบ ESM (syntax/import/cycle/duplicate export/safeAsync/`getContainerSize`/`getBankBalance`/player lookup) — รันด้วย `node scripts/test/validate.js` หรือ `mcs test` |
| `tools/` | `bump-version.mjs`, `build-mcpack.mjs`, `balance.mjs` (ตรวจ User/Job pacing + gear source-id) |
| `.github/workflows/build.yml` | build + release อัตโนมัติเมื่อ push tag `v*` |
## 4. Config

`scripts/config/index.js` เป็น barrel แต่ **ไม่มีโมดูลใด import จาก barrel จริง** (ทุกไฟล์ import ตรงที่ไฟล์ย่อย) ทำให้ `data/index.js:runValidation()` ไม่เคยถูกเรียกตอน world load

| ไฟล์ | export หลัก | ค่าสำคัญ |
|---|---|---|
| `economyConfig.js` | `ECONOMY_CONFIG` | `BUY_PRICE_MULTIPLIER: 1.4` → `buyPrice = ceil(sellPrice × 1.4)` · โอน: cooldown 5 วิ, ระยะ 150, ภาษี 10%, log 50 · TP: 10/บล็อก, ข้ามมิติ 10,000, request 30 วิ, channel 12 วิ, กัน TP 10 วิหลังโดนโจมตี · Home: 5 แห่ง, ตั้ง 1,000, 5/บล็อก, ข้ามมิติ 10,000, channel 8 วิ, cooldown คำสั่ง 3 วิ · auto-collect: 1/วินาที (item, xp), 10/วินาที (vacuum, XYZ), tag `vip` ×0.75 / `autocollect_surcharge` ×1.25 |
| `shopConfig.js` | `SHOP_CONFIG` | preset จำนวนซื้อ `[1,3,32,64]` · effect shop 60 วิ/หน่วย · NPC/market ภาษี 10% · ตลาด 200 listing, ราคาสูงสุด 1,000,000,000, หมดอายุ 1 วัน, คำอธิบาย 100 ตัว |
| `jobConfig.js` | `JOB_CONFIG` | เปลี่ยนอาชีพ cooldown `2*60*60` วิ (2 ชม.) + ค่าธรรมเนียม 50,000 (เฉพาะตอนเปลี่ยน) · เลเวลสูงสุด 50 · `expToNext = round(180 × 1.055^(level-1))` (จูน v1.6.7) · เงิน `×(1+(level-1)×0.02)` · tag `vip` money ×1.50 / exp ×2.25 · perk haste/speed/strength ที่เลเวล 15/30/50 (refresh 100 ticks, duration 140 ticks) |
| `questConfig.js` | `QUEST_CONFIG` | Bounty เงิน 50–500 / exp 20–150 · daily/weekly 3 slot, reroll ฟรี 1 ครั้ง, cost 200/1,000 + ภาษี 10% · difficulty easy 1.0 / normal 1.8 / hard 3.2 / epic 5.5 · exp→เงิน 1:5 ถ้าไม่มีอาชีพ · bounty reroll cooldown 600 วิ |
| `statConfig.js` | `STAT_CONFIG` | แต้มเริ่ม 2 · `expToNext = floor(300 × level)` (v1.6.6, ไม่ cap ผู้เล่น) · 1 แต้ม/เลเวล + 10,000 เงินทุก 10 เลเวล · คลาส warrior(str)/archer(agi)/adventurer(vit), เปลี่ยนคลาส 50,000 · 15 stat ย่อย (STR/AGI/VIT) พร้อม cap ต่อ stat, `DEFENSE_CAP_PERCENT: 70`, `CRITICAL_CHANCE_CAP_PERCENT: 100` · damage display/particle/execute/regen/jump configs |
| `uiConfig.js` | `PAGE_SIZE`, `ICONS`, `COLORS`, `TELEMETRY`, `CONFIRM_DIALOG_DEFAULTS`, `MAIN_MENU_ITEMS`, `SHOP_MENU_ITEMS`, `ADMIN_MENU_ITEMS`, `SOUND_CONFIG`, `ACTIONBAR_CATEGORIES`, `ADMIN_TP_*` | หน้าละ 10 · เมนูหลัก 12 รายการ (admin 2 รายการ) · เมนูร้าน 4 · เมนู admin 8 · actionbar 10 หมวด (scoreboard ปิดโดยค่าเริ่มต้น) · sound throttle 100 ms · TP มอนสเตอร์ range 5 |
| `menuToggleConfig.js` | `MENU_TOGGLE_GROUPS` | 26 กลุ่มสำหรับเปิด/ปิดปุ่มในฟอร์ม (main, shopMenu, buyCategory, adminMenu, statsMenu, effectMenu, market*, inventory*, adminGamemode/Gamerule, economyAdmin …) |
| `ownerConfig.js` | `OWNER_PLAYER_NAMES` | `["castermisaki897"]` → ได้แท็ก `admin` อัตโนมัติตอนเข้าเกมครั้งแรก |
| `oreScannerConfig.js` | `ORE_SCANNER_CONFIG` | ปิดโดยค่าเริ่มต้น · radius 1–8 (default 3) · scan ทุก 40 ticks (2 วิ) · 10 หมวดแร่ (coal→ancientDebris) |
| `buildConfig.js` | `ADMIN_FEATURES_ENABLED` | `true` ใน repo; build no-admin rewrite เป็น `false` → ไม่ลงทะเบียนคำสั่ง admin + ไม่แจกแท็ก admin |
| `affinityConfig.js` | `AFFINITY_CONFIG` | `expToNext = floor(100 × level^1.2)` · อาวุธ 6 หมวด / ชุดเกราะ 3 หมวด · passive 9 หมวด × 5 tier (level 5/10/20/30/50) · stat growth 9 หมวด × 5 level (10/20/30/40/50) · anti-farm cooldown 20 ticks, ติด entity เดิม 3/5/8 ครั้ง → ได้ exp 100%/50%/25% |
| `mobScalingConfig.js` | `MOB_SCALING_CONFIG` | สเกล HP/damage ของมอนสเตอร์ตาม level band ของพื้นที่ (ดู `systems/mobScaling.js`) |
| `gearAffixConfig.js` | `GEAR_AFFIX_CONFIG` | ค่ากำหนด affix/roll ของอุปกรณ์ที่สวมใส่ (ดู `core/gearAffixes.js`, `core/gearRolls.js`) |
| `commandAutomationConfig.js` | `COMMAND_AUTOMATION_CONFIG` | งานคอมมานอัตโนมัติ Admin: jobs/groups/presets/logs, trigger interval/event, interval 10-200 tick, โหมด forever/count/duration, เงื่อนไข, step chain (delay/stopOnFail/condition), scope (global/dimension/radius/playerTag), templates/import-export, template vars, blacklist คำสั่งเสี่ยง, key `cmdAuto:data` |

**เส้นโค้งเลเวล 3 ระบบแยกกัน:** player `floor(300×level)` ไม่ cap · job `round(180×1.055^(level-1))` cap 50 (~44k EXP ถึง L50) · affinity `round(120×1.05^(level-1))` cap 50 (~25k EXP/หมวด, จูน v1.7.0) — ตรวจทั้ง 3 เส้นด้วย `npm run balance`

**ข้อสังเกตจากโค้ดจริง:** `JOB_CONFIG.CHANGE` คอมเมนต์เขียน "24 ชม." แต่ค่าเป็น 2 ชม. (UI แสดง 2 ชม. ตามค่า) · `HOME.SET_HOME_COST` เป็น 1,000 แต่คอมเมนต์ยังบอก "0 = ฟรี" · `HOME.COST_PER_BLOCK` เป็น 5 แต่คอมเมนต์บอก "ตั้งเท่า TELEPORT" (10) · คอมเมนต์ tick ใน `statConfig.js` เขียน "20 วินาที" ทั้งที่ 20 ticks = 1 วินาที, `EXECUTE_DURATION_TICKS: 600` = 30 วินาทีไม่ใช่ 10 · `config/index.js` ไม่ re-export `STAT_CONFIG`, `QUEST_CONFIG`, `AFFINITY_CONFIG`, `OWNER_PLAYER_NAMES`, `ADMIN_FEATURES_ENABLED`, `ACTIONBAR_CATEGORIES`, `ADMIN_TP_*`
## 5. Data

`data/index.js` re-export 22 ชื่อจาก items/shops/effects/rewards/jobs + `runValidation()` (รวม `validateItems`, `validateEffects`, `validateJobs`) แต่ **ไม่มี caller** — และไม่ re-export ข้อมูลเควส/mob exp/enchant/affinity

| ไฟล์ | เนื้อหา |
|---|---|
| `items.js` | **216 รายการ / 11 หมวด** (ore 17, food 20, crop 18, block 34, stone 16, concrete 16, terracotta 16, wood 16, wool 16, aquatic 10, misc 37) shape `{id, nameKey, icon, sellPrice, buyPrice, category, enabled}` · ไม่มี item ใดกำหนด `buyPrice`/`nameKey` → ราคาซื้อคำนวณจากสูตร 1.4, ชื่อ fallback จาก typeId · ปิดการขาย 1 รายการ (`minecraft:elytra`) · helper: `hasItem`, `isItemEnabled`, `getItemData`, `getSellPrice`, `getBuyPrice`, `getItemIcon`, `getItemsByCategory`, `getItemDisplayName`, `itemIdToIndex`/`indexToItemId` (Map O(1) สำหรับบีบอัด backup), `getItemCount()` = 216 |
| `shops.js` | 11 หมวด: ore, food, crop, block, stone, concrete, terracotta, wood, wool, aquatic, misc + `isValidCategory()` |
| `effects.js` | 14 เอฟเฟกต์: invisibility 500 · jump_boost 500 · speed 700 · water_breathing 700 · night_vision/slow_falling/fire_resistance 1,000 · conduit_power 1,400 · haste 2,000 · village_hero 5,000 · strength/regeneration/resistance/health_boost 20,000 (6 แบบ single-level, 8 แบบมี level) |
| `rewards.js` | `REWARD_RULES` 2 กติกา — admin และ player ได้กระดาษ `minecraft:paper` ชื่อ `ZEN` 1 อัน พร้อมแท็ก `got_ui_admin` / `got_ui_player` |
| `jobs.js` | 3 อาชีพ / 60 ตาราง: `miner` (block, haste, 21 entries — coal 4/2 → ancient_debris 120/30) · `lumberjack` (block, speed, 10 entries — log 2–4/1–2) · `hunter` (entity, strength, 29 entries — zombie 6/3 → ender_dragon 500/150) |
| `quests.js` | pool Bounty: `MINE_POOL` 22 บล็อก · `KILL_POOL` 25 มอนสเตอร์ (ไม่มี pool `sell` — ดึงจาก items) |
| `questObjectives.js` | 8 ประเภท: `mine` 16–48, `kill` 6–20, `sell` 8–32, `buy` 4–16, `job_exp` 100–500, `job_levelup` 1–3, `market_sell` 4–16, `home_teleport` 1–5 · `null` = เป้าหมายใดก็ได้ |
| `questChains.js` | 10 สาย × 3 stage = 30 stage: `miner_path`, `hunter_path`, `market_tycoon_path`, `explorer_path`, `treasure_hunter`, `monster_bounty`, `shopaholic`, `stone_age`, `undead_purge`, `merchant_grind` · ทำได้ครั้งเดียวถาวร |
| `questAchievements.js` | 36 รายการ = 9 statKey × 4 tier (bronze/silver/gold/platinum) · statKey: mine, kill, sell, buy, marketSell, jobExpGained, jobLevelUps, questsCompleted, moneyRewardEarned · id จริงใช้ prefix `jobExp_*` / `moneyReward_*` · รางวัลสูงสุด 750,000 เงิน |
| `mobExpTable.js` | 75 มอนสเตอร์ + override (warden/ender_dragon 1,000, wither 1,750, elder_guardian 125) · cap 50 ต่อตัว, fallback 5 |
| `equipmentWhitelist.js` | อาวุธ 27 ตัว (sword/axe/shovel/hoe 6 ระดับ + bow/crossbow/shield) · ชุดเกราะ 24 ตัว · slot Head/Chest/Legs/Feet |
| `enchantTables.js` | `ENCHANT_MASTER_ORDER` 36 ตัวตามลำดับชนะ conflict · `ENCHANT_MAX_LEVEL` ทุกตัว = 10 |
| `affinityItems.js` | map อาวุธ 27 ตัว → blade/axe/tool/bow/crossbow/shield · เกราะ 24 ตัว → light/medium/heavy |

**ราคาขายเด่น:** netherite_ingot 14,000 · diamond 2,500 · gold_ingot 1,000 · iron_ingot 300 · ถังขยะ (stone/dirt/cobble) 1 · totem_of_undying 12,500 (ซื้อ 17,500)

**หมายเหตุ:** `getSellPrice`/`getBuyPrice` คืน `0` สำหรับ id ที่ไม่รู้จัก (silent failure) · ไม่มี targetId ใน `QUEST_CHAINS` ที่อ้างอิง pool/objective ไม่มีอยู่จริง · `ENCHANT_MASTER_ORDER` กับ `ENCHANT_MAX_LEVEL` ตรงกัน 36 ตัว
## 6. Core utilities

| ไฟล์ | สิ่งที่ให้ |
|---|---|
| `constants.js` | `TICKS_PER_SECOND=20`, `ADMIN_TAG="admin"`, `BANK_DYNAMIC_PROPERTY_KEY="bank"`, `MENU_BOOK_ITEM_ID="minecraft:paper"`, `MENU_BOOK_NAME_TAG="ZEN"`, `ADDON_VERSION="1.8.4"` |
| `economyUtils.js` | `getMoney/setMoney/changeMoney/addMoney/removeMoney` (DP `"money"`, clamp ≥0) · `depositToBank/withdrawFromBank` (world `"bank"`, ถอนเกิน clamp + warn) · inventory count/remove/add · `getTagPriceMultiplier` (คูณทุก tag ที่ตรง) · leaderboard `getTopMoney/getMoneyRank` (objective `"prakan_money"`) |
| `statUtils.js` | จุดเดียวของ 20 key `rpg:*` + `STAT_GROUP` + `getStatBonuses()` (รวม affinity) · สูตร `points × perPoint → clamp → ×1.25 ถ้าคลาสถนัด → +perk` · cache ต่อ tick |
| `affinityUtils.js` | `affinity:data` / `affinity:afk` · `expToNextLevel = floor(100×level^1.2)` cap 50 · กันฟาร์ม 100/50/25% ตามจำนวน hit ซ้ำ · `calculateStatGrowth` / `calculatePassiveBonuses` |
| `buffManager.js` | ระบบบัฟแบบบวกซ้อนตาม `sourceId` (`shopEffect`, `job:<id>`, `stat:vit`) · reconcile ทุก 20 ticks · persist ที่ `buffManagerState` · ต้อง purge คู่กับ `effect @s clear` ตอน spawn/leave |
| `commandRegistry.js` | `definePlayerCommand()` ต่อคิว → `installCommands()` ครั้งเดียวตอน `system.beforeEvents.startup` · `registerEnum` ก่อน `registerCommand` · guard player-only + try/catch ต่อคำสั่ง |
| `eventGuard.js` | `subscribeSafe(names, handler, tag)` — เลือก `world.afterEvents[name]` ตัวแรกที่มี · `BLOCK_BREAK_EVENTS` |
| `worldLoad.js` | `onWorldLoad/offWorldLoad` registry · subscribe `world.afterEvents.worldLoad` เพียงจุดเดียว · log version/variant |
| `asyncUtils.js` | `safeAsync(fn)` — ห่อ try/catch + `console.warn("[async] error:")` แล้ว swallow |
| `confirmDialog.js` | `showConfirm` / `showIconConfirm` (MessageForm / ActionForm) — cancel = `NavigationManager.back()` |
| `itemUtils.js` | `getInventoryContainer`, `countItem`, `hasEnoughItems`, `removeItems`, `giveItems`, `findItemStack`, `getGenericItemIcon` |
| `lastAttackerTracker.js` | เก็บ `{player, tick}` ต่อ entity 200 ticks + sweep 1200 ticks · `resolveLastAttacker(id, currentTick)` คืน **player** (คนละกับ `getLastAttacker()` ที่คืน wrapper) |
| `levelUtils.js` | `expToNext = floor(300×level)`, `addExp`, `isMilestone` (pure function, import `statConfig.js` แบบมี suffix เพื่อให้ Node รัน balance script ได้) |
| `timeUtils.js` | UTC+7 คงที่: `formatDate` (DD/MM/YYYY), `formatTime`, `bangkokDayIndex`, `bangkokWeekIndex`, `msUntilNextBangkokMidnight/WeekReset` |
| `playerUtils.js` | `isValidPlayer`, `isAdmin` (tag `admin` + build flag), `distanceBetween`, `findNearbyPlayers`, `resolveAttacker` (projectile → owner), `findOnlinePlayerById/Name/ByIdOrName` |
| `rankUtils.js` | ตัวคูณ VIP money/exp จาก `JOB_CONFIG.VIP.TAG_MODIFIERS` · `getPlayerRankTag` |
| `scoreboardUtils.js` | `safeGetScore`, `getOnlinePlayerNames`, `getTopObjective`, `getObjectiveRank` (คะแนนเท่ากัน = อันดับเดียวกัน) |
| `menuVisibility.js` | world DP `menuVisibilityConfig` + cache ต่อ tick · `filterEnabledItems(groupId, items)` |
| `actionBarSettings.js` | player DP `actionBarSettings` (10 หมวด, `scoreboard` ปิดโดยค่าเริ่มต้น) |
| `messageUtils.js` | `showSuccess/showError/showInfo/showActionBar/showTitle` — icon+สีมาตรฐาน + เช็ค category ก่อนยิง action bar |
| `soundUtils.js` | 12 เสียงจาก `SOUND_CONFIG` + throttle 100ms ต่อ player/sound |
| `shopUnlocks.js` | player DP `shopUnlocks` + world backup `backup_shop_<id>` แบบบีบอัด `{v:1,r:number[],u:number[]}` ใช้ index จาก `data/items` |
| `combatState.js` | ตัวกลางกัน cycle: `recordCrit/wasCriticalThisTick/clearCritState` |
| `Cache.js` | ESM + `Map` ในหน่วยความจำ (`Cache.get/set/has/delete/clear`) — ใช้เฉพาะ `shopSystem` |

**จุดเสี่ยงใน core (ที่เหลือ):** `worldLoad.onWorldLoad()` ไม่รันทันทีถ้าเรียกหลัง event ผ่านแล้ว && ไม่ await async callback · money mirror ใช้ world.scoreboard เป็นแค่ตัวจัดอันดับ ของจริงยังเป็น DP `"money"` · `Database.flush()` ใช้ `system.runInterval()` 100 ticks หลัง worldLoad (ไม่ใช่ `setInterval`) — ดูข้อ 7—
## 7. Database / storage keys

> ✅ **ชั้นนี้ทำงานแล้ว (หลัง hotfix v1.6.4/v1.6.5)** — รายการบัคเดิมด้านล่างเก็บไว้เป็นประวัติ อย่าอ่านเป็นสถานะปัจจุบัน

**ไฟล์:** `Init.js` (subscribe spawn/leave) → `Database.js` (facade + dirty flag + autosave) → `Cache.js` (`Map` ต่อ `player.id` + `Set` dirty), `Storage.js` (serialize/migrate), `Schema.js` (schema v1)

**Schema (`DEFAULT_SCHEMA`, version 1):** `{ version, money:0, level:1, exp:0, stats:{kills,deaths,blocksBroken,blocksPlaced}, upgrades:{weapon,armor}, quests:{}, settings:{} }` · `MIGRATIONS = {}` (ว่าง) · `migrate()` เป็น **shallow merge** → ไม่เติม subfield ที่ขาดใน `stats`/`upgrades`

**Key ที่ใช้จริง (ต้องอ่านให้ตรง group):**

| กลุ่ม | key | หมายเหตุ |
|---|---|---|
| Storage (player) | `player:<player.id>:core` | เก็บ JSON ของ schema เดียวกันใน cache object ของ player |
| ผ่าน `Database.get/set` | `money`, `rpg:strAtk`, `rpg:strProj`, `rpg:agiSpd`, `rpg:agiCrit`, `rpg:vitHp`, `rpg:vitRed`, `rpg:strCritDmg`, `rpg:agiEvasion`, `rpg:agiParry`, `rpg:vitBlock`, `rpg:strLifesteal`, `rpg:vitThorn`, `rpg:vitRegen`, `rpg:agiJump`, `rpg:strExecute`, `rpg:points`, `rpg:initialized`, `rpg:level`, `rpg:exp`, `rpg:class`, `uiSettings`, `shopUnlocks`, `prakan_homes`, `questData`, `jobData`, `buffManagerState`, `actionBarSettings`, `affinity:data`, `affinity:afk`, `affinity:growth`, `tpCombatBlockDisabled`, `tpDisabled` | field ใน cache object เดียวกันต่อ player (คนละที่กับ `DEFAULT_SCHEMA.money/level/exp`) |
| world dynamic property (ไม่ผ่านชั้นนี้) | `bank`, `GlobalMarket`, `menuVisibilityConfig`, `uiNavigationLog` | เรียก `world.getDynamicProperty/setDynamicProperty` ตรง ๆ |

**Flow ปัจจุบัน:** `Init.js` โหลดตอน `playerSpawn` (เฉพาะ `initialSpawn`) → `Storage.loadData()` อ่าน `player.getDynamicProperty("player:<id>:core")` → `JSON.parse` → `migrate()` → `Database.setCache()` + เคลียร์ dirty (กันเขียนซ้ำตอนเข้าเกม) · `Database.set()` → `markDirty()` → `system.runInterval(Database.flush, 100 ticks)` หลัง worldLoad → `processQueue()` สูงสุด 5 คน/รอบ → `Storage.saveData()` → `player.setDynamicProperty()` → `clearDirty()` · ตอนออกโลกใช้ **`world.beforeEvents.playerLeave`** (player ยัง valid) เซฟแล้วลบ cache — `afterEvents.playerLeave` ให้แค่ `playerId` ใช้เซฟไม่ได้

**ปัญหาวิกฤตเดิม (แก้แล้วใน 13.5 — เก็บเป็นประวัติ):**
1. `Storage.js` เคยใช้ `Database.get/set` โดยไม่ import → `ReferenceError`
2. `index.js` เคยไม่ import `database/Init.js` → ไม่มี spawn/leave handler
3. ~16 ไฟล์เคยใช้ `Database.*` แบบ bare → เงิน/stat/home/quest/affinity พัง
4. เคยไม่มี `getDynamicProperty`/`setDynamicProperty` ในชั้น database → ไม่ persist ข้าม session
5. `setInterval()` ใช้ไม่ได้บน Bedrock → autosave ไม่เริ่ม (ตอนนี้เป็น `system.runInterval()`)
6. `afterEvents.playerLeave` เซฟไม่ได้ (ตอนนี้เป็น `beforeEvents.playerLeave`)
7. `setCache()` เคย mark dirty ทันทีหลัง load (ตอนนี้ `clearDirty()` หลัง load)
## 8. คำสั่งผู้เล่น (command reference)

ลงทะเบียนผ่าน `definePlayerCommand()` → player-only, ไม่บังคับเปิด cheats · handler ไม่ได้ห่อ `system.run()` รวมศูนย์ (คำสั่งที่แตะ world ต้องเรียกเอง) · ไม่มี field `aliases` — เกมสร้างรูปแบบไม่มี namespace ให้เอง (`prakan:zen` → `/zen`)

**คำสั่งทั่วไป (30)**

| คำสั่ง | ทำอะไร |
|---|---|
| `/prakan:mainui`, `/prakan:zen` (`/zen`) | เปิดเมนูหลัก (หนังสือ ZEN) |
| `/prakan:shop`, `/prakan:ps` (`/ps`) | เมนูการเงิน (โอน/ซื้อ/ขาย/effect) |
| `/prakan:sell` | เปิดหน้าขายตรง ๆ |
| `/prakan:timezone [bar]` | ดูเวลา UTC+7 / toggle action bar เวลา |
| `/prakan:tpmenu`, `/prakan:tpa <player>`, `/prakan:tpaccept`, `/prakan:tpahelp` | TP ขอ-ยอมรับ + ช่วยเหลือ |
| `/prakan:sethome [name]`, `/prakan:home [name]`, `/prakan:delhome [name]`, `/prakan:homes`, `/prakan:homemenu`, `/prakan:homehelp`, `/prakan:ph` | บ้าน (5 แห่ง, channel 8 วิ) |
| `/prakan:job`, `/prakan:jobhelp`, `/prakan:pj` | อาชีพ miner/lumberjack/hunter |
| `/prakan:stats`, `/prakan:mystats` | เมนูสเตตัส / action bar สรุป stats |
| `/prakan:quest`, `/prakan:pq` | Bounty/Daily/Weekly/Chain/Achievement |
| `/prakan:autocollect` | ตั้งเก็บของ/XP/vacuum/XYZ |
| `/prakan:market`, `/prakan:pm` | ตลาดผู้เล่น |
| `/prakan:score`, `/prakan:pz` | Scoreboard เงิน/เลเวล/ขุด/ฆ่า/ตาย |
| `/prakan:menusettings` | จัดลำดับเมนู + action bar รายคน |

**คำสั่ง admin (4 — ไม่ลงทะเบียนใน build no-admin)**

| คำสั่ง | gate | ทำอะไร |
|---|---|---|
| `/prakan:admin` | `isAdmin()` | เมนู gamemode/gamerule/command/TP/ore scanner/reward/enchant |
| `/prakan:checkplayer` | `isAdmin()` | แก้ไข inventory ผู้เล่น |
| `/prakan:addexp <player> <int>` | `isAdmin()` + amount > 0 | เพิ่ม exp ผู้เล่น |
| `/prakan:addmoney <player> <int>` | `isAdmin()` + amount > 0 | เพิ่มเงินผู้เล่น |

`isAdmin()` ใช้ tag `admin` (ไม่ใช่ permissionLevel) และ `ADMIN_FEATURES_ENABLED` จาก `config/buildConfig.js` · owner ได้ tag อัตโนมัติจาก `ownerConfig.OWNER_PLAYER_NAMES = ["castermisaki897"]`

**ลำดับ register ใน `registerCommands.js`:** mainUi → tp → home → shop → time → job → stats → mystats → quest → autocollect → market → score → alias → admin* → menuSettings → reward* (`*` = conditional)
## 9. Systems

ข้อมูลไหล: `event → system logic → core/economyUtils | database/Database | core/buffManager → questSystem report API` · UI เป็นชั้นบาง ๆ ที่เรียก logic แล้วจัดการ NavigationManager

**State 2 แบบ:** ถาวร = world DP (`bank`, `taxRate`, `transactionLog`, `GlobalMarket`, `*_pending_*`, `market_watch_*`) หรือ player DP ผ่าน `Database` (`money`, `jobData`, `prakan_homes`, `rpg:*`, `affinity:*`) · ชั่วคราว = Map ในโมดูล (`lastHitMap`, `activeChannels`, `transferCooldown`, toggle ของ autoCollect/oreScanner)

| ระบบ | หน้าที่ / event / entry | จุดสำคัญ |
|---|---|---|
| `economy.js` | โอนเงิน + แผง admin (bank→player, setTax, log, search log) · `playerLeave` ล้าง cooldown | world DP `taxRate`, `transactionLog` (cap 50), `bank` · ภาษี `floor(amount × taxRate)` · **import `subscribeSafe` หาย → โมดูลพังตอน load** |
| `shopSystem.js` | ซื้อ/ขาย data-driven + ปลดล็อก (ขายเพื่อสิทธิ → จ่าย `sellPrice×5`) | `/prakan:shop`, `/prakan:sell` · `reportItemSold/Bought` → quest · ฝากเฉพาะภาษี 10% เข้าธนาคาร · ใช้ `getContainerSize()` ที่ **ไม่มีอยู่จริง** |
| `shopEffect.js` | ร้านเอฟเฟกต์ 14 ตัว ผ่าน `grantBuff` (ไม่ใช้ `runCommand`) | preset `[600,1200,1800,3600]` วิ หรือ level 1–5 · `safeAsync` **ไม่ได้ import** |
| `jobSystem.js` | 3 อาชีพ ขุด/ฆ่า → เงิน+exp, LEVEL 1–50, perk effect, bridge ให้เควส | `jobData` · เงิน `×(1+(level-1)×0.02)` · VIP `vip` ×1.50/×2.25 · `registerJobBridge({applyJobExp,getCurrentJobId})` · `Database`+`safeAsync` **ไม่ได้ import** |
| `homeSystem.js` | บ้าน 5 แห่ง + `HOME CHANNEL` 8 วิ (ยืนนิ่ง, กันเปลี่ยนมิติ/โดนตี, ยกเลิกคืนเงิน) | `prakan_homes` · 5/บล็อก, ข้ามมิติ 10,000, ตั้ง 1,000 · `reportHomeTeleport` เฉพาะหลัง teleport จริง · `Database` **ไม่ได้ import** |
| `tpBankSystem.js` | TP ขอ-ยอมรับ + `TP CHANNEL` 12 วิ + กัน TP ตอนต่อสู้ 10 วิ | `tpa/tpaccept/tpmenu` · 10/บล็อก, ข้ามมิติ 10,000, timeout 30 วิ · `Database`, `findOnlinePlayerById` **ไม่ได้ import** · toggle `tpDisabled` เขียนผ่าน Database แต่อ่านตรง ๆ → ไม่มีผล |
| `playerMarket.js` | **logic ล้วน** ของตลาด (DP, ภาษี, serialize item, notify) — UI อยู่ใน `marketUi.js` | world DP `GlobalMarket`, `money_pending_<id>`, `items_pending_<id>`, `quest_pending_marketSell_<id>`, `market_watch_*` · `world`, `ItemStack`, `EnchantmentType`, `BANK_DYNAMIC_PROPERTY_KEY` **ไม่ได้ import** · `clearBankBalance()` ถอนธนาคารทั้งหมด |
| `playerLevel.js` | exp ผู้เล่นจาก kill/mine/sell/quest → level, 1 แต้ม/เลเวล, 10,000 เงินทุก 10 เลเวล | mirror scoreboard objective `"level"` · `getMobKillExp` cap 50/ตัว · `/prakan:addexp` |
| `statSystem.js` | 15 stat ย่อย STR/AGI/VIT + 3 คลาส + effect สุขภาพ/regen/jump/strength | `/prakan:stats` · ผ่าน `core/statUtils` (`rpg:*`) · **ไม่มีปุ่มซื้อแต้มจริง** (ต่างจากคอมเมนต์) · โบนัส jump/execute อาจ off-by-one |
| `combatAttributes.js` | แปลง stat+affinity เป็น damage/speed/crit/dodge/parry/block/lifesteal/thorn | `entityHurt` + interval 5 ticks · cap defense 70% / crit 100% · parry ×1.5, block ÷2 · lifetime `lifestealChanceBonus` ใช้เป็น % ฮีลทุกครั้ง (ไม่สุ่ม) |
| `affinitySystem.js` | ความเชี่ยวชาญอาวุธ 6 + เกราะ 3 หมวด → exp/passive/stat growth | `entityHurt` + interval 20 ticks · `affinity:growth` · กันฟาร์ม 100/50/25% · `Database` **ไม่ได้ import** · `getAffinityProgress()` คืน 0 เสมอ |
| `autoCollect.js` | เก็บ drop, ดูด XP/ไอเทม, ส่งของไป XYZ — คิด 1/1/10/10 ต่อวินาที | `class AutoCollector` สร้างโดย `mainUi.js` เท่านั้น · tag vip ×0.75 · state หายตอน restart |
| `oreScanner.js` | สแกนแร่ลูกบาศก์ radius 1–8 ทุก 40 ticks แสดงบน action bar | `class OreScanner` สร้างโดย `mainUi.js` · `(2r+1)³` สูงสุด 4,913 blocks/รอบ |
| `scoreboard.js` | objective `kills/deaths/mined/level` + action bar 5 วิหลังตาย/ฆ่า | `ensureObjective()` **ไม่ได้ export** |
| `adminEnchant.js` | เอนช้านต์เกราะ+กระเป๋าทุกชิ้นตาม `ENCHANT_MASTER_ORDER` (level สูงสุด 10) | `safeAsync` + `getContainerSize` **ไม่ได้ import/ไม่มีอยู่จริง** → พังตอน evaluate |
| `commandAutomation.js` | คอมมานอัตโนมัติ Admin: Jobs, Groups/Profiles, Step Chain (delay/เงื่อนไขต่อขั้น/stopOnFail), Scope/Targeting (global/dimension/radius/playerTag), Trigger interval/event, Template Variables, เงื่อนไขก่อนรัน, Preset/Macro, Templates Library + Import/Export (schema v1, merge/replace), Log+Blacklist, โหมด forever/count/duration, Dashboard+Dry Run | world DP `cmdAuto:data` · event: playerJoin/playerLevelUp/questComplete/bossKill · rehydrate ตอน worldLoad (เฉพาะ `ADMIN_FEATURES_ENABLED`) · UI `ui/components/commandAutomationUi.js` |
| `newPlayerRewards.js` / `ownerSetup.js` | แจกหนังสือเมนูครั้งเดียว (tag `got_ui_*`) · auto-tag `admin` ให้ `castermisaki897` (ปิดใน no-admin) | `playerSpawn` เฉพาะ `initialSpawn` |
| `effectResetOnJoinLeave.js` | purge บัฟตอน spawn/leave ต้องคู่กับ `effect @s clear` | ไม่งั้น `buffManager` ใส่บัฟกลับภายใน 1 วิ |
| `questSystem.js` | **facade** re-export 13 API + `import "./quests/events"` | ดูข้อ 10 |

**Channel pattern** ซ้ำ 2 แห่ง (`startTpChannel` 12 วิ, `startHomeChannel` 8 วิ): หักเงินล่วงหน้า → ตรวจทุก 4 ticks (ยืนนิ่ง <0.6 block, ไม่เปลี่ยนมิติ, ไม่โดนตี) → คืนผ่าน `withdrawFromBank` ถ้ายกเลิก → รายงาน quest เฉพาะตอน teleport สำเร็จ

**Anti-double-count:** `core/lastAttackerTracker.js` เป็นจุดเดียวที่ฟัง `entityHurt` เพราะ `health.setCurrentValue()` ทำให้ `entityDie.damageSource` หาย — job/scoreboard/playerLevel ใช้ `resolveLastAttacker()` (quest ใช้ `getLastAttacker()` ผิด shape — ดูข้อ 10)
## 10. Quest subsystem

`systems/questSystem.js` เป็น **facade** (60 บรรทัด): `import "./quests/events"` (side-effect) + re-export 13 API (`generateQuest`, `rerollDailySlot`, `rerollWeeklySlot`, `advanceQuests`, `startChain`, `abandonChain`, `getChainStatuses`, `reportItemSold`, `reportItemBought`, `reportMarketSold`, `reportJobExpGained`, `reportJobLevelUp`, `reportHomeTeleport`, `openQuestUI`, `registerJobBridge`)

**โมดูลภายใน**

| ไฟล์ | หน้าที่ |
|---|---|
| `storage.js` | `questData` shape/migrate/sanitize + mirror world DP `backup_quest_<id>` |
| `generation.js` | `generateBountyQuest` (pool mine/kill/sell) · `generateQuest(type,difficulty)` data-driven · `generateUniqueQuest` พยายาม 20 รอบแล้วใช้ fallback ที่อาจซ้ำ |
| `reset.js` | lazy reset ตามวันไทย (`bangkokDayIndex`) / สัปดาห์ (`floor((day+3)/7)`) — ไม่มี interval |
| `engine.js` | `advanceQuests` dispatcher: read → reset → lifetime → bounty → daily → weekly → chain → save |
| `rerollEngine.js` | ฟรี 1 ครั้ง/รอบ, ต่อไป 200/1,000 + ภาษี 10%, ห้าม reroll slot ที่สำเร็จ |
| `progression.js` | `payReward`, `grantQuestReward`, `advanceLifetime`, `checkAchievementsForStat` |
| `chains.js` | 10 สาย × 3 stage, opt-in, ทำครั้งเดียวถาวร |
| `reportApi.js` | 6 report entry ให้ระบบอื่นเรียก |
| `display.js` | format/feedback action bar (cooldown 10 ticks) |
| `jobBridge.js` | DI กัน cycle กับ jobSystem |
| `events.js` | subscribe blockBreak/entityDie/playerSpawn (flush คิวขายตลาดค้าง) |
| `ui/{rootMenu,bountyUi,slotUi,achievementUi,chainUi}.js` | 5 หน้า ไม่เขียน state ยกเว้น roll/reroll/start/abandon |

**Shape `questData`:** `{ bounty:{active,lastRolledAt}, daily:{bangkokDay,slots,freeRerollsUsed}, weekly:{bangkokWeek,slots,freeRerollsUsed}, achievements:{unlocked[]}, chains:{active:{[id]:{stage,progress}},completed[]}, lifetime:{mine,kill,sell,buy,marketSell,jobExpGained,jobLevelUps,questsCompleted,moneyRewardEarned} }` · quest object = `{type,targetId,difficulty?,amountRequired,amountProgress,reward:{money,exp},completed}`

**วงจรชีวิต:** generate (roll/reset) → assign/reroll → tracking จาก event (blockBreak=mine, entityDie=kill, shop=buy/sell, market=market_sell, job=job_exp/job_levelup, home=home_teleport) → `tryProgressQuest`/`chainStageMatches` (clamp progress, `targetId:null` = เป้าหมายใดก็ได้) → reward ผ่าน `payReward` (exp เข้าอาชีพแบบ `system.run` กัน re-entrancy หรือแปลงเป็นเงิน 1:5 ถ้าไม่มีอาชีพ) → reset รอบถัดไป

**Anti-abuse / taxonomy:** chain/achievement จ่ายผ่าน `payReward` ตรง ๆ **ไม่**บวก `questsCompleted`/`moneyRewardEarned` และไม่เช็ค achievement ซ้อน · reward money ไม่ย้อนไปนับ objective · market นับตอนมีผู้ซื้อจริง (ถ้า seller offline เก็บคิวไว้ flush ตอน spawn) · `reportHomeTeleport` เรียกหลัง teleport สำเร็จเท่านั้น

**จุดเสี่ยง:** `safeAsync` ไม่ได้ import ใน UI ทั้ง 5 ไฟล์ → `ReferenceError` ตอน facade โหลด · `storage.js` ใช้ `Database` แบบเปล่า · `events.js` ใช้ `getLastAttacker()` (ได้ wrapper) แทน `resolveLastAttacker()` → kill fallback ไม่ทำงาน · `payReward` ทิ้ง exp ถ้า jobBridge ยังเป็น null · auto-renew bounty ไม่ reset `lastRolledAt` · ฟอร์มยืนยันอ่าน data เก่าอาจเขียนทับ progress
## 11. UI

**NavigationManager** (`ui/framework/NavigationManager.js`) — สแตกต่อ `player.id` (`Map<id, Array<() => void>>`, `MAX_STACK_DEPTH = 20`), `closeHandlers` ล้างตอน `close()` จริง, `playerLeave` ลบสแตกโดยไม่เรียก close
- `push(player, screenFn)` → เก็บฟังก์ชันวาดหน้าเดิม · เกิน 20 → warn + `close()`
- `back(player)` → `pop()` แล้ววาดหน้าก่อนหน้า; สแตกว่าง → `close()`
- `close(player)` → ลบสแตก + เรียก close handler · `replace()` = pop แล้ววาดใหม่ (ไม่เพิ่มความลึก)
- telemetry: `uiNavigationLog` (world DP, เก็บ 100 entry ล่าสุด) ผ่าน `logEvent(player, "screen-entered"|"dialog-confirmed"|"dialog-cancelled", screenKey)` + `getTelemetrySummary()`

**UIFramework** (`ui/framework/UIFramework.js`) — จุดเดียวที่สร้าง `ActionFormData`/`ModalFormData` (`MessageFormData` อยู่ใน `core/confirmDialog.js`)
- `createPagedList(items, page)` — แบ่งหน้า `PAGE_SIZE = 10`, `totalPages = max(1, ceil(n/10))`
- `createListMenu(player, opts)` — กรอง visibility ด้วย `menuGroup` → รายการ + `ui.prevPage`/`ui.nextPage`/`ui.back`/`ui.exitMenu`; X หรือ back เรียก `onCancel ?? NavigationManager.back()`, exit เรียก `close()` เสมอ; `onSelect` throw → warn + `showError(t("ui.errorOccurred"))` + `close()`
- `createResultMessage` (success/error/warning ด้วย `§a/§c/§e` + `[OK]/[X]/[!]`) · `createAmountPrompt` · `createTogglesPrompt` · `createModalPrompt` (toggle/slider/textField/dropdown)

**SearchService** — `normalize()` ตัดวรรณยุกต์ไทย `/[\u0E47-\u0E4E]/g` + lowercase · substring ก่อน fuzzy · `levenshtein` DP · ระยะอนุญาต ≤2→0, ≤5→1, อื่น→2 · `getDatabaseSearchSource(category)` และ `getMarketSearchSource(listings)` (adapter กัน circular import)

**Components**
| ไฟล์ | หน้าที่ |
|---|---|
| `mainUi.js` | `MainMenu` instance สร้างตอนโหลด (`globalThis.mainMenu`) · หนังสือ `minecraft:paper` nameTag `ZEN` ใช้เปิดเมนู (`uiOpenMap` กันเปิดซ้ำ) · ครั้งแรกบังคับ `openUISettings` · เมนูหลัก 12 รายการ + `settings` · เมนูการเงิน 4 รายการ (โอน/ซื้อ/ขาย/effect) |
| `adminUi.js` | `AdminUI` 8 เมนู: gamemode, gamerule, คอมมานอัตโนมัติ, TP player, TP all (slider range 1–30 + toggle players/passive/hostile/items), ore scanner, menu config, player rewards, enchant gear |
| `commandAutomationUi.js` | UI จัดการ Command Automation: Dashboard, Groups, Jobs (step chain/scope), Presets, Templates/Import-Export, Run once, Logs, Safety/Blacklist (admin-only) |
| `marketUi.js` | แยก UI ออกจาก `playerMarket.js` · หน้าตลาด/cancel/search/sort/own-listing/watchlist/watch-alerts/price/description · `purchaseLocks` กันซื้อซ้ำ · ภาษี `floor(price × 0.1)` เข้าธนาคาร · `pruneExpiredListings()` ทุกครั้งที่เปิดตลาด |
| `inventoryUi.js` | admin เลือกผู้เล่น → เลือก slot → ลบ/แก้จำนวน/replace ItemStack (ต้องขึ้นต้น `minecraft:`) |
| `moneyScoreboardUi.js` | 5 หมวด (money/level/mined/kills/deaths) · Top 10 + อันดับตัวเอง · `RANK_ICONS` 10 ระดับ |

**Locale** — `ui/locale/index.js` มี `LOCALES = { th }`, `CURRENT_LOCALE = "th"`, `t(key, vars)` แทน `{name}` ด้วย `replaceAll`, key หาย → `console.warn` แล้ว **คืน key เอง** (marketUi ใช้ fallback นี้ตั้งใจส่งข้อความประกอบเป็น `bodyKey`) · `th.js` ~1,242 บรรทัด flat object รวม key ทุกระบบ

**Settings / persist**
- `ui/settings/uiSettings.js` — ลำดับเมนูรายคน DP `uiSettings` = `{saved:true, order:[...]}` · ปุ่ม "เลื่อนขึ้น" + actionbar + save · id ใหม่ที่เพิ่มทีหลังจะต่อท้ายอัตโนมัติ
- `core/actionBarSettings.js` — DP `actionBarSettings`, 10 หมวด (`scoreboard` ปิดโดยค่าเริ่มต้น) · บันทึกทันทีตอน toggle · `messageUtils` เช็คก่อนยิง action bar
- `ui/settings/menuConfigSettings.js` — 26 กลุ่ม toggle ทั่วเซิร์ฟเวอร์ เก็บที่ world DP `menuVisibilityConfig` = `{groupId:{itemId:false}}` · ค่าที่ไม่มี = เปิด · `filterEnabledItems()` ถูกเรียกจาก `createListMenu` ผ่าน `menuGroup`

**จุดเสี่ยงจริง:** `UIFramework.js`, `marketUi.js`, `moneyScoreboardUi.js` ใช้ `safeAsync` โดยไม่ import จาก `core/asyncUtils` → `ReferenceError` ตอนโหลด/เรียกฟังก์ชัน · `marketUi.js` import ฟังก์ชันตลาดจาก `core/economyUtils` ทั้งที่อยู่ใน `systems/playerMarket.js` (และ import `findOnlinePlayerById/...` ซ้ำจาก `core/playerUtils`) · `locale/th.js` ใช้ `export default` ขัดกฎ named exports · หลายไฟล์ใช้ single quote/indent 4 spaces ขัดกฎ style ของ AGENTS.md
## 12. Build / release

```bash
cd termux/GITHUB/scripts-economy
npm install --no-bin-links     # ครั้งแรก (archiver 8)
node tools/bump-version.mjs    # หรือ npm run version:sync
node tools/build-mcpack.mjs    # หรือ npm run build
node tools/balance.mjs         # หรือ npm run balance — User/Job/Affinity + gear roll
npm run test:runtime           # stub @minecraft/server — โหลดโมดูล + เทสต์พฤติกรรม
```

- `bump-version.mjs`: อ่าน `package.json.version` (source of truth) → validate `x.y.z` → เขียน `manifest.header.version` + ทุก `modules[].version` + regex แก้ `constants.js:ADDON_VERSION` (ทั้ง 3 จุดตรงกันแล้ว)
- `balance.mjs`: เรียก `expToNext()` จาก `levelUtils.js` (pure function) → พิมพ์ตาราง level/EXP/EXP-per-minute/นาทีต่อเลเวล/แต้มสะสม → fail ถ้านอกเป้า ±20% (จุดตรวจ 1/5/10/25/50/100/150) · สมมติ XP/นาที = `100+4×level` · แจ้งเตือนเส้นโค้ง Job แยกต่างหาก
- `build-mcpack.mjs`: เรียก bump-version ซ้ำ → ลบ/สร้าง `dist/` → แพ็ก `manifest.json` + ทุกไฟล์ใน `scripts/` (ไม่มี resource pack) ด้วย `archiver.ZipArchive`
  - `scripts-economy-v<ver>.mcpack` — full (`ADMIN_FEATURES_ENABLED = true`)
  - `scripts-economy-v<ver>-no-admin.mcpack` — เขียนทับ flag ใน `buildConfig.js` ชั่วคราวแล้วคืนค่าใน close/error/catch
- `.gitignore`: `*.mcpack`, `dist/`, `node_modules/`, `.DS_Store`
- **CI** `.github/workflows/build.yml`: trigger push tag `v*` → checkout → setup-node 20 (cache npm) → `npm ci` → `version:sync` → `build` → `softprops/action-gh-release@v2` แนบ `dist/scripts-economy-*.mcpack` + release notes อัตโนมัติ · ไม่ได้ตรวจว่าชื่อ tag ตรงกับ `package.json.version`
- **กฎ git ของ repo:** ทุก commit ที่ push ต้องมี release tag → `mcs preflight` บังคับให้มี tag `v<version>` (ใช้ `--no-tag` ข้ามได้) · `mcs ship` ทำ preflight+build+verify แต่ไม่ push/tag ให้เอง
- `npm run lint` โหลดเฉพาะ `scripts/*.js` ระดับบนสุด (ไม่ recursive) — ไม่ครบ 130 ไฟล์; ใช้ `mcs check` / `mcs test` แทน
## 13. ปัญหาที่พบในโค้ด (ประวัติ — แก้แล้ว ดู 13.5)

> ข้อ 13.1–13.4 เป็นบันทึก "ก่อนแก้" ทั้งหมด — **ห้ามอ่านเป็นสถานะปัจจุบัน** · สถานะตอนนี้ดูข้อ 1, 7 และ 13.5

### 13.1 ระดับร้ายแรง — missing import (โมดูลพังตอน evaluate หรือตอนเรียกครั้งแรก)

| สิ่งที่ใช้โดยไม่ import | ไฟล์ (ตัวอย่าง) |
|---|---|
| `Database` | `database/Storage.js`, `database/Init.js` (`world` ก็ไม่ได้ import), `core/{economyUtils,statUtils,affinityUtils,buffManager,shopUnlocks,actionBarSettings}.js`, `systems/{economy,affinitySystem,jobSystem,homeSystem,tpBankSystem}.js`, `systems/quests/storage.js`, `ui/settings/uiSettings.js` และอื่น ๆ รวม ~16 ไฟล์ |
| `safeAsync` | `ui/framework/UIFramework.js`, `ui/components/{marketUi,moneyScoreboardUi}.js`, `systems/{adminEnchant,jobSystem,shopEffect}.js`, `systems/quests/ui/{rootMenu,bountyUi,slotUi,achievementUi,chainUi}.js` (11 จุด) |
| `getContainerSize` | `core/economyUtils.js`, `core/itemUtils.js`, `systems/shopSystem.js`, `systems/adminEnchant.js` — **ไม่มีคำนิยามใน repo เลย** |
| อื่น ๆ | `playerMarket.js`: `world`, `ItemStack`, `EnchantmentType`, `BANK_DYNAMIC_PROPERTY_KEY` · `marketUi.js`: import ฟังก์ชันตลาดจาก `core/economyUtils` ทั้งที่อยู่ใน `playerMarket.js` + duplicate binding ของ `findOnlinePlayerById` · `economy.js`: `subscribeSafe` · `tpBankSystem.js`: `findOnlinePlayerById` |

### 13.2 ระดับร้ายแรง — persistence ไม่ทำงาน

- ไม่มี `import "./database/Init"` ใน `index.js` → ไม่มี spawn/leave handler, ไม่มี `setInterval(Database.flush, 5000)`
- `Storage.js` เขียน/อ่านกลับเข้า cache (`Database.get/set`) **ไม่มี `world.getDynamicProperty/setDynamicProperty`** → ไม่ persist ข้าม session
- `setCache()` mark dirty ทันทีหลัง load · `migrate()` เป็น shallow merge · `MIGRATIONS = {}`

### 13.3 ตรรกะ / anti-abuse

- `quests/events.js` ใช้ `getLastAttacker()` (คืน `{player,tick}`) แทน `resolveLastAttacker()` → kill fallback ไม่ทำงาน
- `progression.payReward()` ทิ้ง EXP ถ้า jobBridge เป็น null (fallback เงินอยู่ในเงื่อนไขผิด)
- `affinityUtils.addAffinityExp()` assign ให้ `const expToNext` → TypeError ถ้าขึ้น >1 level
- `tpBankSystem` อ่าน `getDynamicProperty("tpDisabled")` ตรง ๆ แต่เขียนผ่าน `Database.set` → toggle ไม่มีผล
- `statSystem` ไม่มีปุ่มซื้อแต้มจริง · `combatAttributes` ใช้ `lifestealChanceBonus` เป็น % ฮีลทุกครั้ง (ไม่สุ่ม)
- `core/Cache.js` เป็น CommonJS (`require`/`module.exports`) ภายใต้ `"type": "module"` + Bedrock
- `marketUi.purchaseLocks` กันซื้อซ้ำได้ แต่ `clearBankBalance()` ใน `playerMarket` ถอนธนาคารทั้งหมด
- `bountyUi`/`slotUi` อ่าน data ก่อน showConfirm แล้วเขียนทับทั้งก้อน → stale overwrite

### 13.4 version / docs / style drift

- `package-lock.json` ยัง `"version": "1.6.2"` (package.json = 1.6.3) — `npm ci` ใน CI เสี่ยง
- `manifest.modules[].version` ค้าง `[1,4,43]` ทั้งที่ header = 1.6.3 · `constants.js` อ้างต้อง bump 3 ไฟล์ แต่ `AGENTS.md` บอก 2 ไฟล์
- `config/buildConfig.js` comment อ้าง `tools/make-variants.mjs` แต่ของจริงคือ `tools/build-mcpack.mjs`
- `JOB_CONFIG.CHANGE` comment "24 ชม." แต่ค่า 2 ชม. · `HOME.SET_HOME_COST = 1000` แต่ comment บอก "0 = ฟรี" · tick comment ใน statConfig เขียน "20 วินาที" ทั้งที่ 20 ticks = 1 วินาที
- `scripts/test/validate.js` เป็น CommonJS → `node scripts/test/validate.js` พัง (ใช้ `mcs test` )
- locale: key `ui.errorOccurred` ถูกใช้แต่ไม่มีใน `th.js` · `export default` ใน `th.js`/`Database.js` ขัดกฎ named exports
- หลายไฟล์ใช้ single quote, indent 4 spaces (`marketUi.js`), ไม่มี trailing comma — ขัด `AGENTS.md`
- `AGENTS.md` สอน import config ผ่าน barrel แต่ไม่มีไฟล์ได import barrel จริง → `data/index.js:runValidation()` ไม่เคยรัน
- `achievementUi.js` comment บอก 8 กลุ่ม แต่มี 9 statKey · `questConfig.js` comment Phase 3A ว่า "ยังไม่มี UI" ทั้งที่มี `slotUi.js` แล้ว

**ผลจาก `mcs test` ก่อนแก้ (121 ไฟล์):** syntax 2 · import 0 · duplicate export 0 · cycle 3 · safeAsync missing import 11 · `getContainerSize` ไม่เจอ · `getBankBalance` export ไม่เจอ · player lookup 3 → exit 1 (สอดคล้องกับข้อ 13.1)

### 13.5 รอบแก้บัค (working tree หลังจากนั้น)

- **syntax:** `economy.js` แก้ `async export const` → `export const` · `marketUi.js` ย้าย import ตลาดจาก `core/economyUtils` ไป `systems/playerMarket` + ลบ duplicate binding ของ `findOnlinePlayerById`
- **missing import:** เติม `Database` ให้ 13 ไฟล์ · `safeAsync` ให้ 11 ไฟล์ · `subscribeSafe` ให้ `economy.js`/`homeSystem.js` · `world`, `ItemStack`, `EnchantmentType`, `findOnlinePlayerById` ให้ `playerMarket.js`/`tpBankSystem.js` · `addLog` เปิด export จริง
- **helper ใหม่:** `core/containerUtils.js` (`getContainerSize`) + `getBankBalance()` ใน `economyUtils.js` — ใช้ `getBankBalance()` กับ `withdrawFromBank()` แทน `clearBankBalance()` ตอน admin เบิกเงิน
- **persistence (v1.6.4):** `database/Storage.js` อ่าน/เขียน player dynamic property ตรง ๆ (ตัด cycle Database ↔ Storage) · `database/Init.js` ใช้ named import · `scripts/index.js` import `./database/Init` · `Database.load()` เคลียร์ dirty หลังโหลด (ต่อมา v1.6.5 แก้ timer/event shape — ดู 13.6)
- **validator:** เปลี่ยน `scripts/test/validate.js` เป็น ESM (ไม่มี CommonJS) · ตัด comment ก่อนหา import (cycle 3 รอบที่เป็น false positive หาย) · แก้ regex `player lookup` (`\b` ใน template literal) · ตรวจ `node:*` เป็น external · รายงานชื่อไฟล์ที่ failing · นับ `export { ... }` ซ้ำด้วย
- **logic อื่น:** `affinityUtils.addAffinityExp()` ใช้ `let expToNext` · `quests/events.js` ใช้ `resolveLastAttacker()` · `progression.payReward()` จ่าย fallback เงินเมื่อไม่มีอาชีพ/bridge · `bountyUi` อ่านข้อมูลใหม่ตอนกดยืนยัน · `manifest.modules[].version` sync ตาม `package.json` · `core/Cache.js` เป็น ESM
- **ผลตรวจหลังแก้:** `mcs check` 0 error/0 warning · `mcs test` 122 ไฟล์ ALL CHECKS PASSED · โหลด `scripts/index.js` ผ่าน stub `@minecraft/server` สำเร็จ (จับ duplicate export `addLog` เจออีกชั้น)

### 13.6 hotfix v1.6.5 — สิ่งที่ audit เจอเพิ่ม (validator ไม่ครอบ)

- **persistence จริงใน Bedrock:** `Database.js` เปลี่ยน `setInterval()` → `system.runInterval(..., 100 ticks)` (Bedrock ไม่มี global timer) · `Init.js` เปลี่ยนเซฟตอนออกจาก `afterEvents.playerLeave` → **`world.beforeEvents.playerLeave`** (afterEvents ให้แค่ `playerId` เซฟไม่ได้ แล้ว `clear()` จะลบ dirty cache ทิ้ง)
- **market watch alert:** `notifyWatchers()` กรอง key ที่ขึ้นต้น `WATCH_ALERTS_KEY_PREFIX` ออกก่อน (prefix `market_watch_` กินทั้งสองแบบ → เคยสร้าง key ซ้อน `market_watch_alerts_alerts_<id>` ทุกครั้งที่มีของลงขาย)
- **tick loop:** `affinitySystem.js` และ `statSystem.js` เอา `tickCounter % CHECK_INTERVAL_TICKS` ซ้อนออก เพราะ `runInterval` รันทุก 20 ticks อยู่แล้ว (เดิม refresh จริง 20 วินาที) · คง modulo สำหรับ health-boost/cap ที่ตั้งใจให้ช้ากว่า
- **locale:** `tpBankSystem.js` ใช้ `tp.combatBlockEnabledMessage` (เดิมพิมพ์ `commit...` → โชว์ raw key)
- **dead code:** ลบ no-op `start()`/`startAutosave()` ใน `database/Cache.js`, `splitAndSave()` ใน `Storage.js`, `affinityCache` ที่ไม่เคยถูก populate · แก้ comment admin bank ให้ตรงกับพฤติกรรม "เบิกทั้งธนาคาร"
- **docs:** reconcile ARCHITECTURE ทุก section ที่ยังอ้าง 121 ไฟล์/1.6.3/CommonJS/`Database` bare/ไม่มี Init import ให้เป็นประวัติในข้อ 13.1–13.4

### 13.7 v1.6.6 — จูนเส้น EXP ผู้เล่น (ตาม `@rpg`)

- ปัญหา: `expToNext = 100×L^0.9` → Lv1 ใช้แค่ ~1 นาทีและ **ยิ่งเลเวลสูงยิ่งเร็วขึ้น** (exponent < 1) · ไม่มี cap · comment ใน `levelUtils.js` อ้าง Lv3=519 ทั้งที่โค้ดให้ 268
- เป้าที่ผู้ใช้เลือก: **ไม่ cap แต่ช้าลง** → เปลี่ยนเป็น `300×L` (Lv1 300, Lv50 15,000, Lv100 30,000 EXP) · ด้วยสมมติ XP/นาที `100+4×L` ได้ ~3/21/50/60 นาทีต่อเลเวลที่ Lv1/10/50/100
- เพิ่ม `tools/balance.mjs` + `npm run balance`: ตรวจทุกเลเวล 1–150 เทียบจุดตรวจ [1:3, 5:12.5, 10:21.5, 25:37.5, 50:50, 100:60, 150:68] นาที ±20% · ตรง invariant ของ `addExp()` · แจ้งเตือน (ไม่ fail) ว่า Job ถึง L50 ใช้ ~627k EXP แต่ reward 1–12 ต่อแอคชัน
- `levelUtils.js` import `statConfig.js` แบบมี `.js` เพื่อให้ Node รันสคริปต์นี้ได้โดยไม่ต้องมี loader พิเศษ

### 13.8 v1.6.7 — สี่อย่างที่เหลือจากรายการ @rpg

- **Job curve:** `100×1.15^(L-1)` → `180×1.055^(L-1)` (สมมติ 60 EXP/นาที) · Lv1 3 นาที / Lv25 11 / Lv50 41 · รวม ~44k EXP ถึง cap แทน ~627k · `balance.mjs` ตรวจ Job แยกชุด (±20%)
- **Quest XP:** `grantQuestReward()` เปลี่ยนจาก `addPlayerExp(EXP_PER_QUEST=20)` คงที่ → ใช้ `reward.exp` (bounty 20–150, daily/weekly 15–60 × difficulty 1–5.5) · fallback เฉพาะเควสเก่าที่ไม่มี field
- **Mob level band:** config ใหม่ `mobScalingConfig.js` + system `mobScaling.js` — สเกล attack_damage และ health_boost ตาม dimension/Y (surface/cave/deep dark/nether/end, ×1.0–3.0) ไม่ตามผู้เล่นตรง ๆ · กันซ้ำด้วย tag `rpg_tier_*` · ข้ามบอสใน `EXP_OVERRIDES`
- **Item affix source-id:** config `gearAffixConfig.js` + core `gearAffixes.js` — อ่าน equip slot (Mainhand/Offhand/4 armor) → tier ตามวัสดุ → modifier พร้อม `source = <slot>:<typeId>` · `statUtils.getStatBonuses()` รวมโบนัสแบบ sum ต่าง layer ไม่เขียนทับ base · ถอดของ = recompute ทำให้ค่าเดิมกลับมาเป๊ะ
- **ตรวจจริง:** `npm run balance` → User 1–150, Job 1–50 ผ่าน + equip/unequip 51 item และ source-isolation ผ่าน · `mcs check` 0/0 · stub-load `index.js` ผ่าน

### 13.9 v1.6.8 — ซ่อนพาร์ติเคิล effect ของ mob
- `mobScaling.js` ส่ง `showParticles:false` ให้ `entity.addEffect("health_boost", ...)` → mob ได้ stat จาก level band โดยไม่มีควัน/พาร์ติเคิลโชว์
- ไม่เปลี่ยนเงื่อนไขการสเกล (band/tag/boss exclusion เหมือน v1.6.7) · `mcs check` 0/0 + stub-load ผ่าน

### 13.10 v1.6.9 — admin enchant + จัดระเบียบเมนู + locale
- **Admin enchant:** `adminEnchant.js` ถาม `EnchantmentTypes.get(id).maxLevel` จาก runtime ก่อน (ค่าจากเกมจริง) แล้วเช็ก `canAddEnchantment()` ก่อนใส่ · `enchantTables.js` เปลี่ยนจาก "ทุกตัว level 10" เป็น cap แบบ vanilla (sharpness 5, protection 4, mending 1 ฯลฯ) เป็น fallback
- **เมนู:** ย้าย "เช็คของผู้เล่น" ไปเป็นปุ่มแรกของเมนู Admin (`ADMIN_MENU_ITEMS` + `AdminUI.invUI`) · ย้ายตลาดผู้เล่นเข้าเมนูการเงิน (`SHOP_MENU_ITEMS`) · รวม TP+บ้านเป็นเมนูใหม่ "การเดินทาง" (`TRAVEL_MENU_ITEMS`, `mainUi.showTravelMenu`, menuGroup `travelMenu`) · ลบ `tp`/`home`/`market`/`checkPlayer` ออกจากเมนูหลัก
- **Locale:** เพิ่ม 9 key `affinity.weapon.*` / `affinity.armor.*` ที่ `affinityConfig.js` อ้างแต่ไม่มีใน `th.js` (โชว์ raw key) + `transfer.targetOffline`, `main.travel`, `travel.*`, `shop.market`, `menuConfig.group.travelMenu`
- **ตรวจ:** `mcs check` 0/0 · stub-load `index.js` ผ่าน · ตรวจว่า nameKey/labelKey ทุกตัวใน config/menuToggle มี locale key ตรงกัน

### 13.11 v1.7.0 — effect refresh, Affinity, rarity roll, runtime test
- **Mob effect:** `mobScalingConfig.EFFECT_REFRESH_TICKS = 6000` (< duration 12000) + `scaledMobs` Map รีเฟรช health_boost ทุก 5 นาที · tier2 ได้ amplifier ขั้นต่ำ 1 (เดิมไม่ได้ effect เลย) · ยัง `showParticles:false`
- **Affinity:** `100×L^1.2` → `120×1.05^(L-1)` cap 50 (~25k EXP ถึงหมวด) · แก้ `affinityUtils.expToNextLevel()` ให้ใช้ GROWTH · เพิ่มเข้า `npm run balance` 3 เส้นครบ
- **Loot/rarity:** `gearAffixConfig.js` เพิ่มน้ำหนัก rarity 60/25/10/4/1 + ตัวคูณ 1–2 + ±15% spread · `core/gearRolls.js` สุ่ม rarity/c่าแบบ pure · roll เก็บใน player DP `gearRolls` ตาม source (cap 64 entry) · ของเดิมใส่ซ้ำได้ค่าเดิม
- **Runtime test:** `tools/runtime-check/{stub,loader,register,run}.mjs` + `npm run test:runtime` — โหลดทุกโมดูลด้วย stub, ตรวจเมนู, locale 123 key, mob scaling, admin enchant (sharpness 5/protection 4/mending 1), gear source-id
- **ตรวจจริง:** `npm run balance` ผ่าน User 1–150 / Job+Affinity 1–50 / 51 item roll · `npm run test:runtime` 6 กลุ่มผ่าน · `mcs check` 0/0 (127 ไฟล์)
## 14. แนวทางเพิ่มฟีเจอร์

- **ไอเทมขาย:** เพิ่มใน `data/items.js` → `RAW_ITEMS` `{sellPrice, category, icon}` (buyPrice คำนวณอัตโนมัติ ×1.4) + ต้องมี category ใน `data/shops.js`
- **หมวดร้าน:** `data/shops.js` → `SHOP_CATEGORIES` + locale key `category.<id>` + icon
- **คำสั่งใหม่:** ไฟล์ใหม่ใน `scripts/commands/` เรียก `definePlayerCommand({name:"prakan:xxx", ...})` แล้ว `import "./xxx"` ใน `registerCommands.js` **ก่อน** `installCommands()` · ถ้าแตะ world/UI ให้ห่อด้วย `system.run()`
- **เควส:** ประเภทใหม่เพิ่มใน `data/questObjectives.js` (pool/amountRange/lifetimeKey) + locale `quest.target.*` + icon ใน `slotUi.questTypeIcon` · chain ใหม่เพิ่มใน `data/questChains.js` (3 stage) · achievement ใหม่ใน `data/questAchievements.js`
- **config ใหม่:** ใส่ในไฟล์ที่เกี่ยวข้องใน `scripts/config/` แล้ว re-export ใน `config/index.js` ด้วย (แม้โค้ดปัจจุบันจะ import ตรงอยู่ก็ตาม) — ห้าม hardcode ในระบบ
- **UI ใหม่:** ใช้ `UIFramework.createListMenu/createModalPrompt`, ทุก string ผ่าน `t()`, push หน้าก่อนเปิดหน้าย่อยด้วย `NavigationManager.push`, ปิดด้วย `back/close`, ห่อ `safeAsync` **และ import จาก `core/asyncUtils`**
- **version:** แก้ `package.json.version` → `mcs version x.y.z .` (sync 4 ไฟล์) → commit → tag `vX.Y.Z` → push + push tags (GitHub Actions จะ build + release)
- **gate ก่อน ship:** `mcs check .` → `mcs test .` → `mcs build .` → `mcs verify-release .` → `mcs preflight .` · ห้าม commit `dist/*.mcpack` / `node_modules/`
- **กฎเหล็กอื่น:** id หลัก `ADMIN_TAG = "admin"` · namespace `prakan:` · build source ต้องมี `ADMIN_FEATURES_ENABLED = true` · comment ภาษาไทย · named exports เท่านั้น · 2 spaces/semicolons/double quotes/trailing comma · `if (!player?.isValid) return;`
