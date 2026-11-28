// =========================
// containerUtils.js
// ฟังก์ชันช่วยอ่าน "ขนาดของ container" (ช่องกระเป๋า) ของ Bedrock — เดิมโค้ด
// เรียก getContainerSize() จาก 4 ไฟล์โดยไม่มีคำนิยามเลย (พังตอนเรียกครั้งแรก)
// แยกเป็นโมดูลเล็ก ๆ เพื่อไม่ให้ core/economyUtils.js กับ core/itemUtils.js
// ต้อง import กันเองแล้วเกิด circular import
// =========================

// คืนจำนวนช่องของ container (0 ถ้า container ไม่มี) — Bedrock Container
// มี property size เป็นจำนวน slot อยู่แล้ว แค่กัน null ให้ปลอดภัย
export function getContainerSize(container) {
  return container?.size ?? 0;
}
