# Scripts Economy v1.8.4

Minecraft Bedrock Economy Addon (Script API) — เงิน/ร้านค้า/ตลาด/อาชีพ/เควส/สเตตัส/บ้าน/วาป ครบในแอดออนเดียว

> **ก่อนเขียน/แก้ API หรือ command ของ Bedrock ให้เช็ค `docs/bedrock-db/` ก่อนเสมอ ห้ามเดา syntax/signature** (ดู `docs/bedrock-db/README.md`)

- 📐 **[ARCHITECTURE.md](ARCHITECTURE.md)** — เอกสารอ้างอิงโค้ดทั้งหมด (130 ไฟล์): startup, config/data, storage keys, 34 คำสั่ง, systems, quest lifecycle, UI, build/release และประวัติบัคที่แก้แล้ว (ข้อ 13.5–13.8)
- 📘 `AGENTS.md` — กฎการพัฒนา/เวอร์ชัน/build/commit ของ repo นี้
- ✅ `mcs check` / `mcs test` ผ่านแล้ว (130 ไฟล์) · `npm run balance` ตรวจ User/Job/Affinity + gear roll · `npm run test:runtime` ทดสอบโมดูลด้วย stub — รายละเอียดดูข้อ 13.5–13.11

```bash
# จาก workspace root
bash termux/Tools/mcs/mcs check .          # ตรวจ repo
bash termux/Tools/mcs/mcs test .           # รัน validator (ESM)
bash termux/Tools/mcs/mcs build .          # check+test → dist/*.mcpack
bash termux/Tools/mcs/mcs verify-release . # ตรวจ zip
npm run balance                     # User 1-150 + Job/Affinity 1-50 + gear rarity/source-id
npm run test:runtime                # โหลดทุกโมดูล + เทสต์พฤติกรรมด้วย stub Minecraft API
```
