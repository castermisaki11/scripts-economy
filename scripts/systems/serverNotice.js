// =========================
// serverNotice.js
// ประกาศ/กติกาเซิร์ฟเวอร์ (เก็บใน world dynamic property)
// - ผู้เล่นอ่านได้
// - แอดมินแก้ไขได้
// =========================

import { world } from "@minecraft/server";

const NOTICE_KEY = "server:notice";
const NOTICE_META_KEY = "server:noticeMeta";
const MAX_NOTICE_LENGTH = 1500;

function safeString(value, max = MAX_NOTICE_LENGTH) {
  return String(value ?? "").replace(/\r\n/g, "\n").slice(0, max);
}

export function getServerNotice() {
  try {
    const raw = world.getDynamicProperty(NOTICE_KEY);
    const text = typeof raw === "string" ? raw : "";
    let meta = { updatedBy: "", updatedAt: 0 };
    try {
      const rawMeta = world.getDynamicProperty(NOTICE_META_KEY);
      if (typeof rawMeta === "string" && rawMeta) {
        const parsed = JSON.parse(rawMeta);
        if (parsed && typeof parsed === "object") {
          meta = {
            updatedBy: typeof parsed.updatedBy === "string" ? parsed.updatedBy : "",
            updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
          };
        }
      }
    } catch {}
    return { text, ...meta };
  } catch (error) {
    console.warn("[ServerNotice] get error:", error);
    return { text: "", updatedBy: "", updatedAt: 0 };
  }
}

export function setServerNotice(text, actorName = "admin") {
  try {
    const next = safeString(text, MAX_NOTICE_LENGTH).trim();
    world.setDynamicProperty(NOTICE_KEY, next);
    world.setDynamicProperty(NOTICE_META_KEY, JSON.stringify({
      updatedBy: String(actorName ?? "admin").slice(0, 32),
      updatedAt: Date.now(),
    }));
    return { ok: true, text: next };
  } catch (error) {
    console.warn("[ServerNotice] set error:", error);
    return { ok: false, reason: "saveFailed" };
  }
}

export function clearServerNotice(actorName = "admin") {
  return setServerNotice("", actorName);
}

export function getServerNoticeMaxLength() {
  return MAX_NOTICE_LENGTH;
}
