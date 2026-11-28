// =========================
// database/Init.js
// ผูก lifecycle ของข้อมูลผู้เล่นเข้ากับ world event — ต้อง import จาก
// scripts/index.js เสมอไม่งั้นไม่มีใครโหลด/เซฟข้อมูลเลย (เดิมขาด import นี้)
// =========================

import { world } from "@minecraft/server";
import { subscribeSafe } from "../core/eventGuard";
import { Database } from "./Database";

// Load player data on first spawn
subscribeSafe(["playerSpawn"], (event) => {
  const player = event.player;
  if (!player?.isValid) return;
  // Only load on initial spawn (not respawn after death)
  if (event.initialSpawn) Database.load(player);
});

// Save before leaving and clear cache afterwards
//
// ⚠️ ต้องใช้ beforeEvents.playerLeave — afterEvents.playerLeave ให้แค่
// playerId/playerName (ผู้เล่นออกจาก entity list แล้ว) → Database.save()
// ไม่มี player object ให้เซฟ และการ clear cache ต่อมาจะลบข้อมูลที่ยัง dirty
const beforeLeave = world.beforeEvents?.playerLeave;
if (beforeLeave && typeof beforeLeave.subscribe === "function") {
  beforeLeave.subscribe((event) => {
    try {
      const player = event.player;
      if (player?.isValid) Database.save(player);
      Database.clear({ id: event.playerId ?? player?.id });
    } catch (error) {
      console.warn("[DatabaseInit] playerLeave handler error:", error);
    }
  });
} else {
  // runtime ไหนที่ไม่มี beforeEvents อย่างน้อยอย่าเก็บ cache ค้างไว้
  console.warn("[DatabaseInit] beforeEvents.playerLeave ไม่มี — เฉพาะ autosave ที่จะเซฟข้อมูล");
  subscribeSafe(["playerLeave"], ({ playerId }) => Database.clear({ id: playerId }), "DatabaseInit");
}
