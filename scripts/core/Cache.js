// =========================
// Cache.js
// แคชในหน่วยความจำสำหรับราคาสินค้าของร้านค้า — เดิมเป็น CommonJS
// (require("fs")/module.exports) ซึ่งใช้ไม่ได้เลยภายใต้ "type": "module"
// ของ repo นี้และบน Bedrock Script API (ไม่มี fs/process) จึง rewritten เป็น
// ESM + Map ธรรมดา ไม่ persist ลงไฟล์ (ข้อมูลราคาคำนวณใหม่ได้เสมอ)
// =========================

const store = new Map();

// อ่านค่าแคช (undefined ถ้าไม่มี/หมดอายุ) พร้อมลบ entry ที่หมดอายุ
export function get(key) {
  const entry = store.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt && entry.expiresAt <= Date.now()) {
    store.delete(key);
    return undefined;
  }
  return entry.value;
}

// เขียนแคช พร้อม TTL (มิลลิวินาที) —— ไม่ระบุ expiresAt = ค้างจนกลับมา reset
export function set(key, value, ttlMs) {
  store.set(key, {
    value,
    expiresAt: ttlMs ? Date.now() + ttlMs : null,
  });
}

export function has(key) {
  return get(key) !== undefined;
}

export function del(key) {
  return store.delete(key);
}

export function clear() {
  store.clear();
}

// named export รูปแบบ object เข้ากันได้กับโค้ดเดิมที่ใช้ `Cache.get()/Cache.set()`
export const Cache = { get, set, has, delete: del, clear };
