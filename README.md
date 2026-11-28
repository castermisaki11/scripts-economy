# Scripts Economy v1.6.4

Minecraft Bedrock Economy Addon (Script API) — เงิน/ร้านค้า/ตลาด/อาชีพ/เควส/สเตตัส/บ้าน/วาป ครบในแอดออนเดียว

- 📐 **[ARCHITECTURE.md](ARCHITECTURE.md)** — เอกสารอ้างอิงโค้ดทั้งหมด (121 ไฟล์ / 20,324 บรรทัด): startup, config/data, storage keys, 34 คำสั่ง, systems, quest lifecycle, UI, build/release และปัญหาที่พบในโค้ดปัจจุบัน
- 📘 `AGENTS.md` — กฎการพัฒนา/เวอร์ชัน/build/commit ของ repo นี้
- ✅ `mcs check` / `mcs test` ผ่านแล้ว (122 ไฟล์) หลังรอบแก้ missing-import + persistence + validator; รายละเอียดดูข้อ 13.5 ใน ARCHITECTURE.md

```bash
# จาก workspace root
bash termux/Tools/mcs/mcs check .          # ตรวจ repo
bash termux/Tools/mcs/mcs test .           # รัน validator (CJS shim)
bash termux/Tools/mcs/mcs build .          # check+test → dist/*.mcpack
bash termux/Tools/mcs/mcs verify-release . # ตรวจ zip
```
