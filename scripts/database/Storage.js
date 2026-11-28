// =========================
// Storage.js
// ชั้น persist จริงของ addon — อ่าน/เขียน player dynamic property
//
// เดิมไฟล์นี้เรียก Database.get/set (ซึ่งเป็นแค่ in-memory cache) ทำให้ข้อมูล
// หายทุกครั้งที่ออกจาก world และเกิด circular import Database ↔ Storage
// ตอนนี้ใช้ API ของ Player โดยตรง → Database เป็นคนถ่ายโอน cache ↔ storage
// ตามลำทางเดียว (ไม่มี cycle)
// =========================

import { migrate } from "./Schema";

const PREFIX = "player";

function playerKey(id, chunk) {
  return `${PREFIX}:${id}:${chunk}`;
}

export function loadData(player) {
  if (!player?.isValid) return null;
  const id = player.id;
  let raw;
  try {
    raw = player.getDynamicProperty(playerKey(id, "core"));
  } catch (error) {
    console.warn(`[Storage] ไม่สามารถอ่านข้อมูลผู้เล่น ${id}:`, error);
    return null;
  }
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    return migrate(parsed);
  } catch (error) {
    console.warn(`Failed to parse player data for ${id}:`, error);
    return null;
  }
}

export function saveData(player, data) {
  if (!player?.isValid) return false;
  const id = player.id;
  try {
    const serialized = JSON.stringify(data);
    player.setDynamicProperty(playerKey(id, "core"), serialized);
    return true;
  } catch (error) {
    console.warn(`Failed to save player data for ${id}:`, error);
    return false;
  }
}

// Helper to split large objects into chunks if needed (placeholder)
export function splitAndSave(player, data) {
  // For now, store whole object in one key
  return saveData(player, data);
}
