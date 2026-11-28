# Scripts Economy v1.6.6

Minecraft Bedrock Economy Addon (Script API) — เงิน/ร้านค้า/ตลาด/อาชีพ/เควส/สเตตัส/บ้าน/วาป ครบในแอดออนเดียว

- 📐 **[ARCHITECTURE.md](ARCHITECTURE.md)** — เอกสารอ้างอิงโค้ดทั้งหมด (122 ไฟล์): startup, config/data, storage keys, 34 คำสั่ง, systems, quest lifecycle, UI, build/release และประวัติบัคที่แก้แล้ว (ข้อ 13.5–13.6)
- 📘 `AGENTS.md` — กฎการพัฒนา/เวอร์ชัน/build/commit ของ repo นี้
- ✅ `mcs check` / `mcs test` ผ่านแล้ว (122 ไฟล์) หลังแก้ missing-import, persistence, validator และ audit รอบ v1.6.5; รายละเอียดดูข้อ 13.5–13.6 ใน ARCHITECTURE.md

```bash
# จาก workspace root
bash termux/Tools/mcs/mcs check .          # ตรวจ repo
bash termux/Tools/mcs/mcs test .           # รัน validator (ESM)
bash termux/Tools/mcs/mcs build .          # check+test → dist/*.mcpack
bash termux/Tools/mcs/mcs verify-release . # ตรวจ zip
npm run balance                     # ตรวจจังหวะเลเวลผู้เล่น (level 1-150)
```
