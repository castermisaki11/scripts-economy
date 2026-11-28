// Cache + dirty-set ของ Database — autosave อยู่ที่ Database.js ผ่าน
// system.runInterval() (Bedrock ไม่มี setInterval) ไม่ต้องมี timer ตรงนี้
const cache = new Map();
const dirty = new Set();

export function getCache(playerId) {
  return cache.get(playerId);
}

export function setCache(playerId, data) {
  cache.set(playerId, data);
  dirty.add(playerId);
}

export function markDirty(playerId) {
  dirty.add(playerId);
}

export function isDirty(playerId) {
  return dirty.has(playerId);
}

export function clearDirty(playerId) {
  dirty.delete(playerId);
}

export function clearCache(playerId) {
  cache.delete(playerId);
  dirty.delete(playerId);
}

export function getAllDirty() {
  return Array.from(dirty);
}

