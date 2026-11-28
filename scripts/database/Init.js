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
subscribeSafe(["playerLeave"], (event) => {
  // event.player อาจไม่ valid แล้วตอน leave — ใช้ world fallback เฉพาะกรณี
  // ที่ยังอยู่ในรายชื่อผู้เล่นเท่านั้น
  const player = event.player?.isValid
    ? event.player
    : world.getAllPlayers().find((p) => p.id === event.playerId);
  if (player?.isValid) Database.save(player);
  Database.clear({ id: event.playerId });
}, "DatabaseInit");
