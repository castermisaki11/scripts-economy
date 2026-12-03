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
- `commands.json` — คำสั่ง Bedrock ที่ใช้บ่อย/เกี่ยวข้องกับโปรเจกต์ (syntax, args, ตัวอย่าง, หมายเหตุ)
- `script-api.server.json` — สรุป `@minecraft/server` (modules, core objects, classes/enums ที่สำคัญ, patterns)
- `script-api.server-ui.json` — สรุป `@minecraft/server-ui` (Action/Message/Modal form signatures)
- `sources.json` — แหล่งอ้างอิงและวันที่ดึงข้อมูล

## วิธีใช้
```bash
# ค้นคำสั่ง/ฟิลด์
rg -n "actionbar|titleraw|ModalFormData|runTimeout" docs/bedrock-db

# ดู command
cat docs/bedrock-db/commands.json
```

## กฎการอัปเดต
1. ดึงจากแหล่งทางการก่อน (Microsoft Learn)
2. ใส่ `source` URL และ `fetchedAt` ใน `sources.json` หรือ metadata ของไฟล์
3. ถ้า API มีความต่างตามเวอร์ชัน ให้เขียนหมายเหตุ `project uses ... / docs show ...`
4. เพิ่มเฉพาะข้อมูลที่ตรวจแล้ว หลีกเลี่ยงการเดา

## แหล่งทางการหลัก
- Script API overview: https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/
- @minecraft/server: https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/minecraft-server?view=minecraft-bedrock-stable
- @minecraft/server-ui: https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server-ui/minecraft-server-ui?view=minecraft-bedrock-stable
- Commands: https://learn.microsoft.com/en-us/minecraft/creator/commands/commands?view=minecraft-bedrock-stable
