// =========================
// commandAutomation.js
// ระบบ Command Automation สำหรับ Admin
// - งานรันคอมมานหลายรายการ (เปิด/ปิดรายงาน, interval 10-200 tick)
// - Preset/Macro (ชุดคอมมานกดรันเดียว)
// - เงื่อนไขก่อนรัน (ผู้เล่นออนไลน์/กลางคืน/entity/item เกินกำหนด)
// - Command Log & Safety Guard (blacklist + rolling log)
// - โหมดรันตลอด / รัน N ครั้ง / รันตามเวลา X วินาที
// =========================

import { world, system } from "@minecraft/server";
import { COMMAND_AUTOMATION_CONFIG } from "../config/commandAutomationConfig";
import { formatDateTime, nowMs } from "../core/timeUtils";
import { onWorldLoad } from "../core/worldLoad";
import { subscribeSafe } from "../core/eventGuard";
import { ADMIN_FEATURES_ENABLED } from "../config/buildConfig";

const CFG = COMMAND_AUTOMATION_CONFIG;
const STORAGE_KEY = CFG.STORAGE_KEY;

let data = { jobs: [], presets: [], logs: [] };
let loaded = false;
const runtimeIntervals = new Map(); // jobId -> intervalId

function clamp(n, min, max) {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function safeString(value, maxLen) {
  return String(value ?? "").trim().slice(0, maxLen);
}

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeCommand(cmd) {
  let value = safeString(cmd, CFG.MAX_COMMAND_LENGTH);
  if (value.startsWith("/")) value = value.slice(1).trim();
  return value;
}

function normalizeForMatch(cmd) {
  return normalizeCommand(cmd).toLowerCase().replace(/\s+/g, " ").trim();
}

function defaultData() {
  return { jobs: [], presets: [], logs: [] };
}

function loadData() {
  if (loaded) return data;
  try {
    const raw = world.getDynamicProperty(STORAGE_KEY);
    if (typeof raw === "string" && raw.length > 0) {
      const parsed = JSON.parse(raw);
      data = {
        jobs: Array.isArray(parsed?.jobs) ? parsed.jobs : [],
        presets: Array.isArray(parsed?.presets) ? parsed.presets : [],
        logs: Array.isArray(parsed?.logs) ? parsed.logs : [],
      };
    } else {
      data = defaultData();
    }
  } catch {
    data = defaultData();
  }
  loaded = true;
  return data;
}

function saveData() {
  try {
    world.setDynamicProperty(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch (error) {
    console.warn("[CommandAutomation] saveData failed:", error);
    return false;
  }
}

function getJobs() {
  return loadData().jobs;
}

function getPresets() {
  return loadData().presets;
}

function getLogs() {
  return loadData().logs;
}

function persist() {
  saveData();
}

function findJob(id) {
  return getJobs().find(j => j.id === id) ?? null;
}

function findPreset(id) {
  return getPresets().find(p => p.id === id) ?? null;
}

export function getCommandAutomationState() {
  loadData();
  return {
    jobs: getJobs().map(j => ({ ...j, condition: { ...normalizeCondition(j.condition) } })),
    presets: getPresets().map(p => ({ ...p, commands: Array.isArray(p.commands) ? p.commands.map(c => ({ ...c })) : [] })),
    logs: getLogs().map(l => ({ ...l })),
  };
}

export function isCommandBlacklisted(command) {
  const normalized = normalizeForMatch(command);
  if (!normalized) return { blocked: false };
  const hit = CFG.BLACKLIST.find(entry => normalized.includes(String(entry).toLowerCase().replace(/\s+/g, " ").trim()));
  if (hit) return { blocked: true, reason: hit };
  return { blocked: false };
}

function addLog(entry) {
  const logs = getLogs();
  logs.unshift({
    time: formatDateTime(),
    at: nowMs(),
    ...entry,
  });
  if (logs.length > CFG.MAX_LOGS) logs.length = CFG.MAX_LOGS;
  persist();
}

export function getCommandLogs() {
  loadData();
  return getLogs().map(l => ({ ...l }));
}

export function clearCommandLogs() {
  loadData();
  data.logs = [];
  persist();
}

function normalizeCondition(condition) {
  const type = CFG.CONDITION_TYPES.includes(condition?.type) ? condition.type : "none";
  const value = clamp(condition?.value ?? 0, 0, 9999);
  return { type, value };
}

function normalizeMode(mode) {
  return CFG.MODE_TYPES.includes(mode) ? mode : "forever";
}

function normalizeJob(input, existing = null) {
  const mode = normalizeMode(input?.mode ?? existing?.mode);
  const countLimit = clamp(input?.countLimit ?? existing?.countLimit ?? CFG.DEFAULT_COUNT, 1, CFG.MAX_COUNT);
  const durationSeconds = clamp(input?.durationSeconds ?? existing?.durationSeconds ?? CFG.DEFAULT_DURATION_SECONDS, 1, CFG.MAX_DURATION_SECONDS);
  const job = {
    id: existing?.id ?? makeId("cmd"),
    name: safeString(input?.name ?? existing?.name ?? "Command Job", CFG.MAX_NAME_LENGTH) || "Command Job",
    command: normalizeCommand(input?.command ?? existing?.command ?? ""),
    intervalTicks: clamp(input?.intervalTicks ?? existing?.intervalTicks ?? CFG.DEFAULT_INTERVAL_TICKS, CFG.MIN_INTERVAL_TICKS, CFG.MAX_INTERVAL_TICKS),
    enabled: Boolean(input?.enabled ?? existing?.enabled ?? false),
    mode,
    countLimit,
    durationSeconds,
    runCount: clamp(existing?.runCount ?? 0, 0, 1000000),
    endsAtMs: typeof existing?.endsAtMs === "number" ? existing.endsAtMs : null,
    condition: normalizeCondition(input?.condition ?? existing?.condition),
    createdBy: safeString(existing?.createdBy ?? input?.createdBy ?? "admin", 32),
    createdAt: typeof existing?.createdAt === "number" ? existing.createdAt : nowMs(),
    updatedAt: nowMs(),
  };
  return job;
}

function validateJob(job) {
  if (!job.command) return "emptyCommand";
  const blocked = isCommandBlacklisted(job.command);
  if (blocked.blocked) return "blacklisted";
  return null;
}

export function createCommandJob(input) {
  loadData();
  if (getJobs().length >= CFG.MAX_JOBS) return { ok: false, reason: "maxJobs" };
  const job = normalizeJob(input);
  const err = validateJob(job);
  if (err) return { ok: false, reason: err, detail: isCommandBlacklisted(job.command).reason };
  getJobs().push(job);
  persist();
  if (job.enabled) startJobRuntime(job.id);
  return { ok: true, job: { ...job } };
}

export function updateCommandJob(id, patch) {
  loadData();
  const jobs = getJobs();
  const idx = jobs.findIndex(j => j.id === id);
  if (idx < 0) return { ok: false, reason: "notFound" };
  const prev = jobs[idx];
  const next = normalizeJob({ ...prev, ...patch, id: prev.id, createdBy: prev.createdBy, createdAt: prev.createdAt, runCount: prev.runCount, endsAtMs: prev.endsAtMs }, prev);
  // if mode/limit changed while disabled, reset counters; if enabled keep counters unless explicitly reset
  if (patch?.resetRuntime) {
    next.runCount = 0;
    next.endsAtMs = null;
  }
  const err = validateJob(next);
  if (err) return { ok: false, reason: err, detail: isCommandBlacklisted(next.command).reason };
  jobs[idx] = next;
  persist();
  syncJobRuntime(next.id);
  return { ok: true, job: { ...next } };
}

export function removeCommandJob(id) {
  loadData();
  stopJobRuntime(id);
  const jobs = getJobs();
  const idx = jobs.findIndex(j => j.id === id);
  if (idx < 0) return { ok: false, reason: "notFound" };
  jobs.splice(idx, 1);
  persist();
  return { ok: true };
}

export function setCommandJobEnabled(id, enabled) {
  loadData();
  const job = findJob(id);
  if (!job) return { ok: false, reason: "notFound" };
  job.enabled = Boolean(enabled);
  job.updatedAt = nowMs();
  if (job.enabled) {
    if (job.mode === "count") job.runCount = 0;
    if (job.mode === "duration") job.endsAtMs = nowMs() + job.durationSeconds * 1000;
  } else {
    job.endsAtMs = null;
  }
  persist();
  syncJobRuntime(id);
  return { ok: true, job: { ...job } };
}

function isNightTime() {
  try {
    const t = world.getTimeOfDay();
    // Minecraft day: 0 sunrise-ish; night roughly 13000-23000
    return t >= 13000 && t <= 23000;
  } catch {
    return false;
  }
}

function countEntitiesByType(type) {
  let total = 0;
  for (const dimId of ["overworld", "nether", "the_end"]) {
    try {
      const dim = world.getDimension(dimId);
      const entities = dim.getEntities(type === "item" ? { type: "minecraft:item" } : undefined);
      total += entities.length;
    } catch {}
  }
  return total;
}

export function evaluateCondition(condition) {
  const cond = normalizeCondition(condition);
  switch (cond.type) {
    case "none":
      return { ok: true };
    case "playersOnlineGte": {
      const count = [...world.getPlayers()].length;
      return { ok: count >= cond.value, actual: count, expected: cond.value };
    }
    case "isNight":
      return { ok: isNightTime() };
    case "entityCountGt": {
      const count = countEntitiesByType("all");
      return { ok: count > cond.value, actual: count, expected: cond.value };
    }
    case "itemCountGt": {
      const count = countEntitiesByType("item");
      return { ok: count > cond.value, actual: count, expected: cond.value };
    }
    default:
      return { ok: true };
  }
}

function getCommandDimension(playerName) {
  if (playerName) {
    const owner = [...world.getPlayers()].find(p => p.name === playerName);
    if (owner?.isValid) return owner.dimension;
  }
  try { return world.getDimension("overworld"); } catch { return null; }
}

function runCommandString(command, actorName = "admin") {
  const cmd = normalizeCommand(command);
  if (!cmd) return { ok: false, reason: "emptyCommand" };
  const blocked = isCommandBlacklisted(cmd);
  if (blocked.blocked) return { ok: false, reason: "blacklisted", detail: blocked.reason };

  try {
    const dim = getCommandDimension(actorName);
    if (!dim) throw new Error("no dimension");
    dim.runCommand(cmd);
    return { ok: true, command: cmd };
  } catch (error) {
    return { ok: false, reason: "failed", command: cmd, error: String(error?.message ?? error) };
  }
}

export function runCommandOnce(command, actorName = "admin", source = "manual") {
  const result = runCommandString(command, actorName);
  addLog({
    type: "runOnce",
    source,
    actor: safeString(actorName, 32),
    command: normalizeCommand(command),
    ok: result.ok,
    reason: result.reason ?? null,
    detail: result.detail ?? result.error ?? null,
  });
  return result;
}

function finishJob(job, reason) {
  job.enabled = false;
  job.endsAtMs = null;
  job.updatedAt = nowMs();
  stopJobRuntime(job.id);
  persist();
  addLog({
    type: "jobFinished",
    source: "job",
    actor: job.createdBy ?? "system",
    jobId: job.id,
    jobName: job.name,
    command: job.command,
    ok: true,
    reason,
  });
}

function executeJob(job) {
  if (!job?.enabled) return;
  const cond = evaluateCondition(job.condition);
  if (!cond.ok) return; // เงื่อนไขไม่ตรง - ข้ามรอบนี้

  if (job.mode === "duration" && typeof job.endsAtMs === "number" && nowMs() >= job.endsAtMs) {
    finishJob(job, "durationReached");
    return;
  }

  const result = runCommandString(job.command, job.createdBy ?? "admin");
  job.runCount = clamp((job.runCount ?? 0) + 1, 0, 1000000);
  job.updatedAt = nowMs();

  addLog({
    type: "jobRun",
    source: "job",
    actor: job.createdBy ?? "admin",
    jobId: job.id,
    jobName: job.name,
    command: job.command,
    ok: result.ok,
    reason: result.reason ?? null,
    detail: result.detail ?? result.error ?? null,
  });

  if (job.mode === "count" && job.runCount >= clamp(job.countLimit, 1, CFG.MAX_COUNT)) {
    finishJob(job, "countReached");
    return;
  }
  if (job.mode === "duration" && typeof job.endsAtMs === "number" && nowMs() >= job.endsAtMs) {
    finishJob(job, "durationReached");
    return;
  }

  persist();
}

function stopJobRuntime(id) {
  const intervalId = runtimeIntervals.get(id);
  if (intervalId !== undefined) {
    try { system.clearRun(intervalId); } catch {}
    runtimeIntervals.delete(id);
  }
}

function startJobRuntime(id) {
  loadData();
  const job = findJob(id);
  if (!job || !job.enabled) return;
  stopJobRuntime(id);

  const err = validateJob(job);
  if (err) {
    job.enabled = false;
    job.updatedAt = nowMs();
    persist();
    addLog({ type: "jobDisabled", source: "job", actor: "system", jobId: job.id, jobName: job.name, command: job.command, ok: false, reason: err });
    return;
  }

  if (job.mode === "duration" && !job.endsAtMs) {
    job.endsAtMs = nowMs() + clamp(job.durationSeconds, 1, CFG.MAX_DURATION_SECONDS) * 1000;
    persist();
  }
  if (job.mode === "count" && (job.runCount ?? 0) >= clamp(job.countLimit, 1, CFG.MAX_COUNT)) {
    finishJob(job, "countReached");
    return;
  }
  if (job.mode === "duration" && typeof job.endsAtMs === "number" && nowMs() >= job.endsAtMs) {
    finishJob(job, "durationReached");
    return;
  }

  const intervalTicks = clamp(job.intervalTicks, CFG.MIN_INTERVAL_TICKS, CFG.MAX_INTERVAL_TICKS);
  const intervalId = system.runInterval(() => {
    try {
      const current = findJob(id);
      if (!current || !current.enabled) {
        stopJobRuntime(id);
        return;
      }
      executeJob(current);
    } catch (error) {
      console.warn("[CommandAutomation] job tick error:", error);
    }
  }, intervalTicks);
  runtimeIntervals.set(id, intervalId);
}

function syncJobRuntime(id) {
  const job = findJob(id);
  if (!job) { stopJobRuntime(id); return; }
  if (job.enabled) startJobRuntime(id);
  else stopJobRuntime(id);
}

export function stopAllCommandJobsRuntime() {
  for (const id of [...runtimeIntervals.keys()]) stopJobRuntime(id);
}

export function rehydrateCommandAutomation() {
  loadData();
  for (const job of getJobs()) {
    stopJobRuntime(job.id);
    if (job.enabled) {
      if (job.mode === "duration" && typeof job.endsAtMs === "number" && nowMs() >= job.endsAtMs) {
        job.enabled = false;
        job.endsAtMs = null;
        job.updatedAt = nowMs();
        continue;
      }
      if (job.mode === "count" && (job.runCount ?? 0) >= clamp(job.countLimit, 1, CFG.MAX_COUNT)) {
        job.enabled = false;
        job.updatedAt = nowMs();
        continue;
      }
      startJobRuntime(job.id);
    }
  }
  persist();
}

function normalizePreset(input, existing = null) {
  const rawCommands = Array.isArray(input?.commands) ? input.commands : (Array.isArray(existing?.commands) ? existing.commands : []);
  const commands = rawCommands
    .map(c => ({ command: normalizeCommand(typeof c === "string" ? c : c?.command) }))
    .filter(c => c.command)
    .slice(0, CFG.MAX_PRESET_COMMANDS);

  return {
    id: existing?.id ?? makeId("preset"),
    name: safeString(input?.name ?? existing?.name ?? "Preset", CFG.MAX_NAME_LENGTH) || "Preset",
    commands,
    confirmRequired: Boolean(input?.confirmRequired ?? existing?.confirmRequired ?? true),
    createdBy: safeString(existing?.createdBy ?? input?.createdBy ?? "admin", 32),
    createdAt: typeof existing?.createdAt === "number" ? existing.createdAt : nowMs(),
    updatedAt: nowMs(),
  };
}

function validatePreset(preset) {
  if (!preset.name) return "emptyName";
  if (!Array.isArray(preset.commands) || preset.commands.length === 0) return "emptyCommands";
  for (const entry of preset.commands) {
    if (!entry.command) return "emptyCommand";
    const blocked = isCommandBlacklisted(entry.command);
    if (blocked.blocked) return "blacklisted";
  }
  return null;
}

export function createCommandPreset(input) {
  loadData();
  if (getPresets().length >= CFG.MAX_PRESETS) return { ok: false, reason: "maxPresets" };
  const preset = normalizePreset(input);
  const err = validatePreset(preset);
  if (err) return { ok: false, reason: err };
  getPresets().push(preset);
  persist();
  return { ok: true, preset: { ...preset, commands: preset.commands.map(c => ({ ...c })) } };
}

export function updateCommandPreset(id, patch) {
  loadData();
  const presets = getPresets();
  const idx = presets.findIndex(p => p.id === id);
  if (idx < 0) return { ok: false, reason: "notFound" };
  const prev = presets[idx];
  const next = normalizePreset({ ...prev, ...patch, id: prev.id, createdBy: prev.createdBy, createdAt: prev.createdAt }, prev);
  const err = validatePreset(next);
  if (err) return { ok: false, reason: err };
  presets[idx] = next;
  persist();
  return { ok: true, preset: { ...next, commands: next.commands.map(c => ({ ...c })) } };
}

export function removeCommandPreset(id) {
  loadData();
  const presets = getPresets();
  const idx = presets.findIndex(p => p.id === id);
  if (idx < 0) return { ok: false, reason: "notFound" };
  presets.splice(idx, 1);
  persist();
  return { ok: true };
}

export function moveCommandPreset(id, direction) {
  loadData();
  const presets = getPresets();
  const idx = presets.findIndex(p => p.id === id);
  if (idx < 0) return { ok: false, reason: "notFound" };
  const target = direction === "up" ? idx - 1 : idx + 1;
  if (target < 0 || target >= presets.length) return { ok: false, reason: "boundary" };
  const [item] = presets.splice(idx, 1);
  presets.splice(target, 0, item);
  persist();
  return { ok: true };
}

export function runCommandPreset(id, actorName = "admin") {
  loadData();
  const preset = findPreset(id);
  if (!preset) return { ok: false, reason: "notFound" };
  const err = validatePreset(preset);
  if (err) return { ok: false, reason: err };

  const results = [];
  for (const entry of preset.commands) {
    const r = runCommandString(entry.command, actorName);
    results.push({ command: entry.command, ok: r.ok, reason: r.reason ?? null, detail: r.detail ?? r.error ?? null });
    addLog({
      type: "presetRun",
      source: "preset",
      actor: safeString(actorName, 32),
      presetId: preset.id,
      presetName: preset.name,
      command: entry.command,
      ok: r.ok,
      reason: r.reason ?? null,
      detail: r.detail ?? r.error ?? null,
    });
  }
  return { ok: results.every(r => r.ok), preset: { ...preset }, results };
}

export function getCommandJobRuntimeStatus(id) {
  loadData();
  const job = findJob(id);
  if (!job) return null;
  const cond = evaluateCondition(job.condition);
  return {
    id: job.id,
    enabled: job.enabled,
    running: runtimeIntervals.has(job.id),
    runCount: job.runCount ?? 0,
    countLimit: job.countLimit,
    endsAtMs: job.endsAtMs,
    conditionOk: cond.ok,
    condition: normalizeCondition(job.condition),
  };
}

export function formatJobStatusLine(job) {
  const status = getCommandJobRuntimeStatus(job.id);
  if (!status) return "";
  const parts = [];
  parts.push(status.enabled ? "ON" : "OFF");
  parts.push(`${clamp(job.intervalTicks, CFG.MIN_INTERVAL_TICKS, CFG.MAX_INTERVAL_TICKS)}t`);
  if (job.mode === "count") parts.push(`${status.runCount}/${clamp(job.countLimit, 1, CFG.MAX_COUNT)}`);
  if (job.mode === "duration") {
    const remain = typeof job.endsAtMs === "number" ? Math.max(0, Math.ceil((job.endsAtMs - nowMs()) / 1000)) : clamp(job.durationSeconds, 1, CFG.MAX_DURATION_SECONDS);
    parts.push(`${remain}s`);
  }
  if (job.condition?.type && job.condition.type !== "none") parts.push(status.conditionOk ? "cond:OK" : "cond:WAIT");
  return parts.join(" | ");
}

onWorldLoad(() => {
  if (!ADMIN_FEATURES_ENABLED) return;
  loadData();
  rehydrateCommandAutomation();
  console.warn("[CommandAutomation] initialized");
});

subscribeSafe(["playerLeave"], () => {
  // ไม่มี state per-player ที่ต้อง cleanup ที่นี่ (jobs เป็น global)
});
