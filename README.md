# Scripts Economy v1.6.7

Minecraft Bedrock Economy Addon (Script API) — เงิน/ร้านค้า/ตลาด/อาชีพ/เควส/สเตตัส/บ้าน/วาป ครบในแอดออนเดียว

- 📐 **[ARCHITECTURE.md](ARCHITECTURE.md)** — เอกสารอ้างอิงโค้ดทั้งหมด (126 ไฟล์): startup, config/data, storage keys, 34 คำสั่ง, systems, quest lifecycle, UI, build/release และประวัติบัคที่แก้แล้ว (ข้อ 13.5–13.8)
- 📘 `AGENTS.md` — กฎการพัฒนา/เวอร์ชัน/build/commit ของ repo นี้
- ✅ `mcs check` / `mcs test` ผ่านแล้ว (126 ไฟล์) · `npm run balance` ตรวจ User + Job pacing และ gear source-id; รายละเอียดดูข้อ 13.5–13.8 ใน ARCHITECTURE.md

```bash
# จาก workspace root
bash termux/Tools/mcs/mcs check .          # ตรวจ repo
bash termux/Tools/mcs/mcs test .           # รัน validator (ESM)
bash termux/Tools/mcs/mcs build .          # check+test → dist/*.mcpack
bash termux/Tools/mcs/mcs verify-release . # ตรวจ zip
npm run balance                     # ตรวจ User 1-150 + Job 1-50 + gear source-id
```
