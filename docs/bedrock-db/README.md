# Minecraft Bedrock DB (local reference)

ฐานข้อมูลอ้างอิงภายใน repo เพื่อไม่ต้องเดา API/คำสั่งของ Minecraft Bedrock

## วัตถุประสงค์
- เก็บข้อมูลอ้างอิงที่ตรวจจาก Microsoft Learn / แหล่งทางการ
- ใช้ค้นเร็วตอนพัฒนา addon นี้ (Script API + commands)
- ลดการเดา syntax/signature ที่เปลี่ยนตามเวอร์ชัน

## เวอร์ชันที่โปรเจกต์นี้ใช้ (source of truth: `manifest.json`)
- `@minecraft/server`: `2.9.0`
- `@minecraft/server-ui`: `2.1.0`
- Manifest format: `2`

> หมายเหตุ: เอกสารล่าสุดบน Microsoft Learn อาจแสดงเวอร์ชันใหม่กว่าโปรเจกต์เสมอ ให้ตรวจความเข้ากันได้ก่อนใช้ API ใหม่

## ไฟล์ในโฟลเดอร์นี้
| ไฟล์ | เนื้อหา |
|---|---|
| `commands.json` | คำสั่ง Bedrock ที่ใช้บ่อย/เกี่ยวข้องกับโปรเจกต์ (syntax, args, ตัวอย่าง, หมายเหตุ) |
| `script-api.server.json` | Index/สรุป `@minecraft/server` + ชี้ไปไฟล์ละเอียด |
| `script-api.server.classes.json` | คลาสหลัก: World, System, Player, Entity, Dimension, ItemStack, Container, Block, Scoreboard |
| `script-api.server.events.json` | WorldBefore/AfterEvents, SystemAfterEvents, event ที่ใช้บ่อย |
| `script-api.server.components.json` | EntityComponentTypes map + key components (Inventory, Equippable, Health, OnFire, Item) |
| `script-api.server.enums.json` | Enums/constants ที่ใช้บ่อย (GameMode, Direction, EquipmentSlot, WeatherType, ฯลฯ) |
| `script-api.server-ui.json` | `@minecraft/server-ui` (Action/Message/Modal form signatures) |
| `sources.json` | แหล่งอ้างอิงและวันที่ดึงข้อมูล |

## วิธีใช้
```bash
# ค้นเร็ว
rg -n "actionbar|runTimeout|ModalFormData|titleraw" docs/bedrock-db

# ดู class/method
rg -n "getDynamicProperty|setDynamicProperty" docs/bedrock-db/script-api.server.classes.json

# ดู events
rg -n "playerSpawn|entityHurt|worldLoad" docs/bedrock-db/script-api.server.events.json

# ดู component/enum
rg -n "Equippable|EquipmentSlot|GameMode" docs/bedrock-db
```

## การใช้งานในโปรเจกต์นี้ (จุดที่พบบ่อย)
- **UI**: `@minecraft/server-ui` ActionFormData/ModalFormData/MessageFormData
- **Scheduling**: `system.run`, `runInterval`, `runTimeout`, `clearRun` (ไม่มี setTimeout)
- **Persistence**: `world.getDynamicProperty` / `setDynamicProperty` (ผ่าน `database/Database.js`)
- **Player safety**: `if (!player?.isValid) return;`
- **Commands**: `dimension.runCommand` หรือ command automation; ระวัง parser-sensitive chars
- **Inventory**: `EntityInventoryComponent` → `container.getItem/setItem/addItem`
- **Equipment**: `EntityEquippableComponent` → `getEquipment/setEquipment` + `EquipmentSlot`
- **Scoreboard**: `world.scoreboard` + objectives/display slots

## กฎการอัปเดต
1. ดึงจากแหล่งทางการก่อน (Microsoft Learn)
2. ใส่ `source` URL และ `fetchedAt` ใน `sources.json` หรือ metadata ของไฟล์
3. ถ้า API มีความต่างตามเวอร์ชัน ให้เขียนหมายเหตุ `project uses ... / docs show ...`
4. เพิ่มเฉพาะข้อมูลที่ตรวจแล้ว หลีกเลี่ยงการเดา
5. หลังอัปเดต DB ให้รัน JSON validation:
```bash
for f in docs/bedrock-db/*.json; do node -e "JSON.parse(require('fs').readFileSync('$f','utf8'));console.log('OK','$f')"; done
```

## แหล่งทางการหลัก
- Script API overview: https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/
- @minecraft/server: https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/minecraft-server?view=minecraft-bedrock-stable
- @minecraft/server-ui: https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server-ui/minecraft-server-ui?view=minecraft-bedrock-stable
- Commands: https://learn.microsoft.com/en-us/minecraft/creator/commands/commands?view=minecraft-bedrock-stable
