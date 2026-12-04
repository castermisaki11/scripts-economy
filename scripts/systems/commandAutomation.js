// =========================
// commandAutomation.js
// ระบบ Command Automation สำหรับ Admin
// - งานรันคอมมานหลายรายการ (เปิด/ปิดรายงาน, interval 10-200 tick)
// - Groups/Profiles (เปิด-ปิดทั้งกลุ่มได้ปุ่มเดียว)
// - Action Chain/Step Runner (หลายขั้นตอน, delay, เงื่อนไขต่อขั้น, stopOnFail)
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

let data = { jobs: [], presets: [], logs: [], groups: [] };
let loaded = false;
const runtimeIntervals = new Map(); // jobId -> intervalId
const runningChains = new Set(); // jobId currently executing step chain

function clamp(n, min, max) {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function scheduleDelay(fn, ticks) {
  const delay = Math.max(0, Math.floor(Number(ticks) || 0));
  if (delay <= 0) {
    // Execute immediately for delay 0; safer across stubs where system.run* may be no-op proxies.
    fn();
    return 0;
  }
  if (typeof system.runTimeout === "function") return system.runTimeout(fn, delay);
  // Fallback for stubs/environments without runTimeout: approximate delay with runInterval.
  if (typeof system.runInterval === "function" && typeof system.clearRun === "function") {
    let elapsed = 0;
    const id = system.runInterval(() => {
      elapsed += 1;
      if (elapsed >= delay) {
        try { system.clearRun(id); } catch {}
        fn();
      }
    }, 1);
    return id;
  }
  fn();
  return 0;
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

function sanitizeTemplateValue(value, maxLen = 48) {
  return String(value ?? "")
    .replace(/[\r\n\t]/g, " ")
    .replace(/[^\w\-.: ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function getTemplateContext(actorName = "admin", extra = {}) {
  let players = [];
  try {
    const raw = world.getAllPlayers?.() ?? world.getPlayers?.() ?? [];
    players = Array.isArray(raw) ? raw : [...raw];
  } catch {
    players = [];
  }

  const actor = players.find(p => p?.name === actorName) ?? null;
  const target = extra.player?.isValid ? extra.player : (extra.playerName ? players.find(p => p?.name === extra.playerName) : null);
  const ref = target?.isValid ? target : (actor?.isValid ? actor : null);
  const loc = ref?.isValid ? ref.location : { x: 0, y: 0, z: 0 };
  const dimId = ref?.isValid ? String(ref.dimension?.id ?? "minecraft:overworld") : "minecraft:overworld";
  const randomPlayer = players.length > 0 ? players[Math.floor(Math.random() * players.length)] : null;

  let timeOfDay = 0;
  try {
    const t = world.getTimeOfDay?.();
    timeOfDay = Number.isFinite(Number(t)) ? Math.floor(Number(t)) : 0;
  } catch {
    timeOfDay = 0;
  }

  const scopeTargets = Array.isArray(extra.scopeTargets) ? extra.scopeTargets.filter(p => p?.isValid) : [];
  const scopePrimary = extra.scopePrimaryPlayer?.isValid ? extra.scopePrimaryPlayer : (scopeTargets[0] ?? null);
  const scopeDim = sanitizeTemplateValue(extra.scopeDimension ?? dimId, 48);

  return {
    player: sanitizeTemplateValue(target?.name ?? actor?.name ?? actorName, 32),
    actor: sanitizeTemplateValue(actor?.name ?? actorName, 32),
    online: String(players.length),
    time: String(timeOfDay),
    randomPlayer: sanitizeTemplateValue(randomPlayer?.name ?? actor?.name ?? actorName, 32),
    x: String(Math.floor(Number(loc?.x ?? 0))),
    y: String(Math.floor(Number(loc?.y ?? 0))),
    z: String(Math.floor(Number(loc?.z ?? 0))),
    dimension: sanitizeTemplateValue(dimId, 48),
    event: sanitizeTemplateValue(extra.eventName ?? "", 32),
    targetPlayer: sanitizeTemplateValue(scopePrimary?.name ?? target?.name ?? actor?.name ?? actorName, 32),
    targetCount: String(Number.isFinite(Number(extra.scopeTargetCount)) ? Math.floor(Number(extra.scopeTargetCount)) : scopeTargets.length),
    scopeDimension: scopeDim,
  };
}

export function resolveCommandTemplate(command, actorName = "admin", extra = {}) {
  const raw = normalizeCommand(command);
  const ctx = getTemplateContext(actorName, extra);
  const resolved = raw.replace(/\{([a-zA-Z]+)\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(ctx, key)) return ctx[key];
    return match;
  });
  return normalizeCommand(resolved);
}

function defaultData() {
  return { jobs: [], presets: [], logs: [], groups: [] };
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
        groups: Array.isArray(parsed?.groups) ? parsed.groups : [],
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

function getGroups() {
  return loadData().groups;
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

function findGroup(id) {
  return getGroups().find(g => g.id === id) ?? null;
}

export function getCommandAutomationState() {
  loadData();
  return {
    jobs: getJobs().map(j => normalizeJob(j, j)),
    presets: getPresets().map(p => ({ ...p, commands: Array.isArray(p.commands) ? p.commands.map(c => ({ ...c })) : [] })),
    logs: getLogs().map(l => ({ ...l })),
    groups: getGroups().map(g => normalizeGroup(g, g)),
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

function normalizeScope(scope) {
  const src = scope && typeof scope === "object" ? scope : {};
  const type = (CFG.SCOPE_TYPES ?? ["global"]).includes(src.type) ? src.type : "global";
  const dimension = (CFG.DIMENSION_IDS ?? []).includes(src.dimension) ? src.dimension : "minecraft:overworld";
  const x = Number.isFinite(Number(src.x)) ? Math.floor(Number(src.x)) : 0;
  const y = Number.isFinite(Number(src.y)) ? Math.floor(Number(src.y)) : 0;
  const z = Number.isFinite(Number(src.z)) ? Math.floor(Number(src.z)) : 0;
  const radius = clamp(src.radius ?? CFG.DEFAULT_RADIUS ?? 32, 1, CFG.MAX_RADIUS ?? 256);
  const tag = safeString(src.tag ?? "", 32);
  const mode = src.mode === "allPlayers" ? "allPlayers" : "any";
  return { type, dimension, x, y, z, radius, tag, mode };
}

function normalizeMode(mode) {
  return CFG.MODE_TYPES.includes(mode) ? mode : "forever";
}

function normalizeStep(input, fallbackCommand = "") {
  const src = input && typeof input === "object" ? input : {};
  const command = normalizeCommand(src.command ?? fallbackCommand ?? "");
  const delayTicks = clamp(src.delayTicks ?? 0, 0, CFG.MAX_STEP_DELAY_TICKS ?? 200);
  const condition = normalizeCondition(src.condition ?? { type: "none", value: 0 });
  const stopOnFail = src.stopOnFail !== false;
  return { command, delayTicks, condition, stopOnFail };
}

function normalizeSteps(input, existingJob = null, fallbackCommand = "") {
  const raw = Array.isArray(input?.steps)
    ? input.steps
    : Array.isArray(existingJob?.steps)
      ? existingJob.steps
      : null;

  let steps = [];
  if (Array.isArray(raw) && raw.length > 0) {
    steps = raw.map((s, i) => normalizeStep(s, i === 0 ? fallbackCommand : "")).slice(0, CFG.MAX_STEPS ?? 5);
  } else {
    const cmd = normalizeCommand(input?.command ?? existingJob?.command ?? fallbackCommand ?? "");
    steps = [normalizeStep({ command: cmd, delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }, cmd)];
  }

  if (steps.length === 0) {
    steps = [normalizeStep({ command: fallbackCommand, delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }, fallbackCommand)];
  }

  // Ensure step 0 has command fallback
  if (!steps[0].command && fallbackCommand) steps[0].command = normalizeCommand(fallbackCommand);
  return steps;
}

function normalizeTrigger(trigger, existing = null) {
  const src = trigger ?? existing ?? { type: "interval" };
  const type = CFG.TRIGGER_TYPES.includes(src?.type) ? src.type : "interval";
  if (type === "event") {
    const event = CFG.EVENT_TYPES.includes(src?.event) ? src.event : "playerJoin";
    const cooldownSeconds = clamp(src?.cooldownSeconds ?? existing?.cooldownSeconds ?? CFG.DEFAULT_EVENT_COOLDOWN_SECONDS, 0, CFG.MAX_EVENT_COOLDOWN_SECONDS);
    return { type: "event", event, cooldownSeconds };
  }
  return { type: "interval" };
}

function normalizeGroup(input, existing = null) {
  return {
    id: existing?.id ?? makeId("grp"),
    name: safeString(input?.name ?? existing?.name ?? "Group", CFG.MAX_NAME_LENGTH) || "Group",
    enabled: Boolean(input?.enabled ?? existing?.enabled ?? false),
    createdBy: safeString(existing?.createdBy ?? input?.createdBy ?? "admin", 32),
    createdAt: typeof existing?.createdAt === "number" ? existing.createdAt : nowMs(),
    updatedAt: nowMs(),
  };
}

function normalizeJob(input, existing = null) {
  const mode = normalizeMode(input?.mode ?? existing?.mode);
  const countLimit = clamp(input?.countLimit ?? existing?.countLimit ?? CFG.DEFAULT_COUNT, 1, CFG.MAX_COUNT);
  const durationSeconds = clamp(input?.durationSeconds ?? existing?.durationSeconds ?? CFG.DEFAULT_DURATION_SECONDS, 1, CFG.MAX_DURATION_SECONDS);
  const trigger = normalizeTrigger(input?.trigger ?? existing?.trigger, existing?.trigger);
  const fallbackCommand = normalizeCommand(input?.command ?? existing?.command ?? "");
  const steps = normalizeSteps(input, existing, fallbackCommand);
  const primaryCommand = normalizeCommand(steps[0]?.command ?? fallbackCommand ?? "");
  const rawGroupId = input?.groupId !== undefined ? input.groupId : existing?.groupId;
  const groupId = typeof rawGroupId === "string" && rawGroupId ? rawGroupId : null;
  const scope = normalizeScope(input?.scope ?? existing?.scope);

  const job = {
    id: existing?.id ?? makeId("cmd"),
    name: safeString(input?.name ?? existing?.name ?? "Command Job", CFG.MAX_NAME_LENGTH) || "Command Job",
    command: primaryCommand,
    steps,
    groupId,
    scope,
    intervalTicks: clamp(input?.intervalTicks ?? existing?.intervalTicks ?? CFG.DEFAULT_INTERVAL_TICKS, CFG.MIN_INTERVAL_TICKS, CFG.MAX_INTERVAL_TICKS),
    enabled: Boolean(input?.enabled ?? existing?.enabled ?? false),
    mode,
    countLimit,
    durationSeconds,
    runCount: clamp(existing?.runCount ?? 0, 0, 1000000),
    endsAtMs: typeof existing?.endsAtMs === "number" ? existing.endsAtMs : null,
    condition: normalizeCondition(input?.condition ?? existing?.condition),
    trigger,
    autoDisableOnFailStreak: clamp(input?.autoDisableOnFailStreak ?? existing?.autoDisableOnFailStreak ?? CFG.DEFAULT_AUTO_DISABLE_FAIL_STREAK ?? 0, 0, CFG.MAX_AUTO_DISABLE_FAIL_STREAK ?? 20),
    notifyOnRun: Boolean(input?.notifyOnRun ?? existing?.notifyOnRun ?? CFG.EVENT_NOTIFY_DEFAULT ?? false),
    lastTriggeredAt: typeof existing?.lastTriggeredAt === "number" ? existing.lastTriggeredAt : 0,
    lastRunAt: typeof existing?.lastRunAt === "number" ? existing.lastRunAt : 0,
    lastRunOk: typeof existing?.lastRunOk === "boolean" ? existing.lastRunOk : null,
    lastRunReason: safeString(existing?.lastRunReason ?? "", 64) || null,
    lastResolvedCommand: safeString(existing?.lastResolvedCommand ?? "", CFG.MAX_COMMAND_LENGTH) || "",
    successCount: clamp(existing?.successCount ?? 0, 0, 1000000),
    failCount: clamp(existing?.failCount ?? 0, 0, 1000000),
    failStreak: clamp(existing?.failStreak ?? 0, 0, 1000000),
    lastSuccessAt: typeof existing?.lastSuccessAt === "number" ? existing.lastSuccessAt : 0,
    lastFailAt: typeof existing?.lastFailAt === "number" ? existing.lastFailAt : 0,
    createdBy: safeString(existing?.createdBy ?? input?.createdBy ?? "admin", 32),
    createdAt: typeof existing?.createdAt === "number" ? existing.createdAt : nowMs(),
    updatedAt: nowMs(),
  };
  return job;
}

function validateJob(job) {
  const steps = Array.isArray(job?.steps) && job.steps.length > 0 ? job.steps : [{ command: job?.command ?? "" }];
  if (steps.length === 0) return "emptyCommand";
  for (const step of steps) {
    const cmd = normalizeCommand(step?.command ?? "");
    if (!cmd) return "emptyCommand";
    const blocked = isCommandBlacklisted(cmd);
    if (blocked.blocked) return "blacklisted";
  }
  return null;
}

export function createCommandJob(input) {
  loadData();
  if (getJobs().length >= CFG.MAX_JOBS) return { ok: false, reason: "maxJobs" };
  const job = normalizeJob(input);
  const err = validateJob(job);
  const blockedStep = (job.steps ?? []).map(s => isCommandBlacklisted(s.command)).find(b => b.blocked);
  if (err) return { ok: false, reason: err, detail: blockedStep?.reason ?? isCommandBlacklisted(job.command).reason };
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
  const blockedStep = (next.steps ?? []).map(s => isCommandBlacklisted(s.command)).find(b => b.blocked);
  if (err) return { ok: false, reason: err, detail: blockedStep?.reason ?? isCommandBlacklisted(next.command).reason };
  jobs[idx] = next;
  persist();
  syncJobRuntime(next.id);
  return { ok: true, job: { ...next } };
}

export function duplicateCommandJob(id, actorName = "admin") {
  loadData();
  const src = findJob(id);
  if (!src) return { ok: false, reason: "notFound" };
  if (getJobs().length >= CFG.MAX_JOBS) return { ok: false, reason: "maxJobs" };
  const copy = normalizeJob({
    ...normalizeJob(src, src),
    id: undefined,
    name: `${safeString(src.name, CFG.MAX_NAME_LENGTH - 6) || "Job"} Copy`,
    enabled: false,
    runCount: 0,
    endsAtMs: null,
    lastRunAt: 0,
    lastRunOk: null,
    lastRunReason: null,
    lastResolvedCommand: "",
    successCount: 0,
    failCount: 0,
    failStreak: 0,
    lastSuccessAt: 0,
    lastFailAt: 0,
    createdBy: safeString(actorName, 32) || "admin",
    createdAt: undefined,
    updatedAt: undefined,
  });
  const err = validateJob(copy);
  const blockedStep = (copy.steps ?? []).map((s) => isCommandBlacklisted(s.command)).find((b) => b.blocked);
  if (err) return { ok: false, reason: err, detail: blockedStep?.reason ?? isCommandBlacklisted(copy.command).reason };
  getJobs().push(copy);
  persist();
  return { ok: true, job: { ...copy } };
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

export function resetCommandJobStats(id) {
  loadData();
  const job = findJob(id);
  if (!job) return { ok: false, reason: "notFound" };
  job.runCount = 0;
  job.successCount = 0;
  job.failCount = 0;
  job.failStreak = 0;
  job.lastRunAt = 0;
  job.lastRunOk = null;
  job.lastRunReason = null;
  job.lastSuccessAt = 0;
  job.lastFailAt = 0;
  job.lastResolvedCommand = "";
  job.updatedAt = nowMs();
  persist();
  return { ok: true, job: normalizeJob(job, job) };
}

export function createCommandGroup(input) {
  loadData();
  if (getGroups().length >= (CFG.MAX_GROUPS ?? 10)) return { ok: false, reason: "maxGroups" };
  const group = normalizeGroup(input);
  if (!group.name) return { ok: false, reason: "emptyName" };
  getGroups().push(group);
  persist();
  return { ok: true, group: normalizeGroup(group, group) };
}

export function updateCommandGroup(id, patch) {
  loadData();
  const groups = getGroups();
  const idx = groups.findIndex(g => g.id === id);
  if (idx < 0) return { ok: false, reason: "notFound" };
  const prev = groups[idx];
  const next = normalizeGroup({ ...prev, ...patch, id: prev.id, createdBy: prev.createdBy, createdAt: prev.createdAt }, prev);
  if (!next.name) return { ok: false, reason: "emptyName" };
  groups[idx] = next;
  persist();
  return { ok: true, group: normalizeGroup(next, next) };
}

export function removeCommandGroup(id) {
  loadData();
  const groups = getGroups();
  const idx = groups.findIndex(g => g.id === id);
  if (idx < 0) return { ok: false, reason: "notFound" };
  groups.splice(idx, 1);
  // Detach jobs from removed group
  const detached = [];
  for (const job of getJobs()) {
    if (job.groupId === id) {
      job.groupId = null;
      job.updatedAt = nowMs();
      detached.push(job.id);
    }
  }
  persist();
  for (const jobId of detached) syncJobRuntime(jobId);
  return { ok: true };
}

export function setCommandGroupEnabled(id, enabled) {
  loadData();
  const group = findGroup(id);
  if (!group) return { ok: false, reason: "notFound" };
  group.enabled = Boolean(enabled);
  group.updatedAt = nowMs();

  const affected = [];
  for (const job of getJobs()) {
    if (job.groupId !== id) continue;
    const res = setCommandJobEnabledInternal(job, group.enabled, { persist: false, resetRuntime: group.enabled });
    affected.push({ id: job.id, enabled: job.enabled, ok: res.ok });
  }
  persist();
  for (const job of getJobs()) {
    if (job.groupId === id) syncJobRuntime(job.id);
  }
  return { ok: true, group: normalizeGroup(group, group), affected };
}

function setCommandJobEnabledInternal(job, enabled, opts = {}) {
  if (!job) return { ok: false, reason: "notFound" };
  job.enabled = Boolean(enabled);
  job.updatedAt = nowMs();
  if (job.enabled) {
    if (opts.resetRuntime || job.mode === "count") job.runCount = 0;
    if (job.mode === "duration") job.endsAtMs = nowMs() + clamp(job.durationSeconds, 1, CFG.MAX_DURATION_SECONDS) * 1000;
  } else {
    job.endsAtMs = null;
  }
  if (opts.persist !== false) persist();
  return { ok: true, job };
}

export function getCommandGroup(id) {
  loadData();
  const g = findGroup(id);
  return g ? normalizeGroup(g, g) : null;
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
      const query = type === "item"
        ? { type: "minecraft:item" }
        : type === "xp_orb"
          ? { type: "minecraft:xp_orb" }
          : undefined;
      const entities = dim.getEntities(query);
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
    case "xpOrbCountGt": {
      const count = countEntitiesByType("xp_orb");
      return { ok: count > cond.value, actual: count, expected: cond.value };
    }
    default:
      return { ok: true };
  }
}

function getDimensionSafe(id) {
  try { return world.getDimension(id); } catch { return null; }
}

export function evaluateScope(scope, context = {}) {
  const s = normalizeScope(scope);
  if (s.type === "global") {
    return { ok: true, scope: s, targets: [], targetCount: [...world.getPlayers()].length, dimensionId: "minecraft:overworld" };
  }

  if (s.type === "dimension") {
    const dim = getDimensionSafe(s.dimension);
    if (!dim) return { ok: false, reason: "invalidDimension", scope: s, targets: [], targetCount: 0, dimensionId: s.dimension };
    const players = [...world.getPlayers()].filter(p => p?.isValid && p.dimension?.id === s.dimension);
    return { ok: true, scope: s, targets: players.slice(0, CFG.MAX_SCOPE_TARGETS ?? 20), targetCount: players.length, dimensionId: s.dimension };
  }

  if (s.type === "radius") {
    const dim = getDimensionSafe(s.dimension);
    if (!dim) return { ok: false, reason: "invalidDimension", scope: s, targets: [], targetCount: 0, dimensionId: s.dimension };
    const center = { x: s.x, y: s.y, z: s.z };
    let players = [];
    try {
      players = [...dim.getPlayers({ location: center, maxDistance: s.radius })];
    } catch {
      // Fallback: manual distance filter
      players = [...world.getPlayers()].filter(p => {
        if (!p?.isValid || p.dimension?.id !== s.dimension) return false;
        const loc = p.location;
        if (!loc) return false;
        const dx = loc.x - center.x;
        const dy = loc.y - center.y;
        const dz = loc.z - center.z;
        return (dx*dx + dy*dy + dz*dz) <= s.radius * s.radius;
      });
    }
    const valid = players.filter(p => p?.isValid);
    return { ok: valid.length > 0, reason: valid.length > 0 ? null : "noTarget", scope: s, targets: valid.slice(0, CFG.MAX_SCOPE_TARGETS ?? 20), targetCount: valid.length, dimensionId: s.dimension };
  }

  if (s.type === "playerTag") {
    const tag = safeString(s.tag, 32);
    if (!tag) return { ok: false, reason: "missingTag", scope: s, targets: [], targetCount: 0, dimensionId: s.dimension };
    let players = [];
    try {
      players = [...world.getPlayers({ tags: [tag] })];
    } catch {
      players = [...world.getPlayers()].filter(p => {
        try { return p?.isValid && p.hasTag(tag); } catch { return false; }
      });
    }
    const valid = players.filter(p => p?.isValid);
    return { ok: valid.length > 0, reason: valid.length > 0 ? null : "noTarget", scope: s, targets: valid.slice(0, CFG.MAX_SCOPE_TARGETS ?? 20), targetCount: valid.length, dimensionId: valid[0]?.dimension?.id ?? s.dimension };
  }

  return { ok: true, scope: s, targets: [], targetCount: 0, dimensionId: "minecraft:overworld" };
}

function getCommandDimension(playerName) {
  if (playerName) {
    const owner = [...world.getPlayers()].find(p => p.name === playerName);
    if (owner?.isValid) return owner.dimension;
  }
  try { return world.getDimension("overworld"); } catch { return null; }
}

function runActionBarScriptApi(targetSelector, text, context = {}) {
  const msg = String(text ?? "").trim();
  if (!msg) return { ok: false, reason: "emptyActionBar" };

  const selector = String(targetSelector ?? "").trim().toLowerCase();
  let targets = [];
  if (selector === "@a" || selector === "@a[]") {
    targets = [...world.getPlayers()].filter((p) => p?.isValid);
  } else if (selector === "@s" || selector === "@p") {
    const actor = [...world.getPlayers()].find((p) => p?.name === context.actorName || p?.name === context.playerName);
    targets = actor?.isValid ? [actor] : [];
  } else {
    const byName = [...world.getPlayers()].find((p) => p?.isValid && p.name.toLowerCase() === selector.toLowerCase());
    targets = byName ? [byName] : [];
  }

  if (targets.length === 0) return { ok: false, reason: "noTarget", command: `actionbar ${selector} ${msg}` };
  for (const p of targets) {
    try { p.onScreenDisplay.setActionBar(msg); } catch { /* skip invalid player */ }
  }
  return { ok: true, command: `actionbar ${selector} ${msg}`, via: "scriptApi", targetCount: targets.length };
}

function runCommandString(command, actorName = "admin", context = {}) {
  const template = normalizeCommand(command);
  if (!template) return { ok: false, reason: "emptyCommand" };

  const blockedTemplate = isCommandBlacklisted(template);
  if (blockedTemplate.blocked) return { ok: false, reason: "blacklisted", detail: blockedTemplate.reason, template };

  const cmd = resolveCommandTemplate(template, actorName, context);
  if (!cmd) return { ok: false, reason: "emptyCommand", template };

  const blocked = isCommandBlacklisted(cmd);
  if (blocked.blocked) return { ok: false, reason: "blacklisted", detail: blocked.reason, template, command: cmd };

  // ใช้ Script API สำหรับ actionbar แทนคำสั่ง /title ... actionbar (เสถียรกว่าใน automation)
  const actionbarMatch = cmd.match(/^title\s+(\S+)\s+actionbar\s+([\s\S]+)$/i);
  if (actionbarMatch) {
    const res = runActionBarScriptApi(actionbarMatch[1], actionbarMatch[2], { ...context, actorName });
    return { ...res, template };
  }

  try {
    const dim = getDimensionSafe(context.preferredDimensionId) ?? getCommandDimension(actorName);
    if (!dim) throw new Error("no dimension");
    dim.runCommand(cmd);
    return { ok: true, command: cmd, template };
  } catch (error) {
    return { ok: false, reason: "failed", command: cmd, template, error: String(error?.message ?? error) };
  }
}

export function runCommandOnce(command, actorName = "admin", source = "manual", context = {}) {
  const result = runCommandString(command, actorName, context);
  addLog({
    type: "runOnce",
    source,
    actor: safeString(actorName, 32),
    command: result.command ?? normalizeCommand(command),
    template: result.template ?? normalizeCommand(command),
    ok: result.ok,
    reason: result.reason ?? null,
    detail: result.detail ?? result.error ?? null,
  });
  return result;
}

export function runCommandJobNow(jobId, actorName = "admin", context = {}) {
  loadData();
  const job = findJob(jobId);
  if (!job) return { ok: false, reason: "notFound" };
  // Manual run: bypass interval trigger but still respect command safety and step logic.
  // We run as a one-off chain execution; do not require enabled.
  const normalized = normalizeJob(job, job);
  const fakeJob = { ...normalized, enabled: true, createdBy: safeString(actorName, 32) || normalized.createdBy };
  // Use executeJob logic on a temporary view? Easier: run steps directly here.
  const steps = Array.isArray(normalized.steps) && normalized.steps.length > 0 ? normalized.steps : [{ command: normalized.command, delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }];
  // For manual run with delays, schedule chain-like execution but don't touch runCount/mode counters.
  if (steps.length <= 1 && clamp(steps[0]?.delayTicks ?? 0, 0, CFG.MAX_STEP_DELAY_TICKS ?? 200) === 0) {
    const step = steps[0];
    const stepCond = evaluateCondition(step?.condition);
    if (!stepCond.ok) return { ok: true, reason: "stepConditionNotMet", command: normalizeCommand(step?.command ?? normalized.command) };
    const result = runCommandString(step?.command ?? normalized.command, actorName, context);
    addLog({ type: "jobRunNow", source: "manual", actor: safeString(actorName, 32), jobId: normalized.id, jobName: normalized.name, command: result.command ?? normalized.command, template: result.template ?? normalized.command, ok: result.ok, reason: result.reason ?? null, detail: result.detail ?? result.error ?? null });
    return result;
  }

  // Async chain for manual run
  let index = 0;
  const runNext = () => {
    if (index >= steps.length) return;
    const step = steps[index];
    const stepNo = index + 1;
    const stepCond = evaluateCondition(step?.condition);
    if (!stepCond.ok) {
      addLog({ type: "jobStep", source: "manual", actor: safeString(actorName, 32), jobId: normalized.id, jobName: normalized.name, command: step.command, template: step.command, ok: true, reason: "stepConditionNotMet", detail: `manual step ${stepNo}/${steps.length} skipped` });
      index += 1;
      runNext();
      return;
    }
    const exec = () => {
      const result = runCommandString(step.command, actorName, context);
      addLog({ type: "jobStep", source: "manual", actor: safeString(actorName, 32), jobId: normalized.id, jobName: normalized.name, command: result.command ?? step.command, template: result.template ?? step.command, ok: result.ok, reason: result.reason ?? null, detail: `manual step ${stepNo}/${steps.length}${result.detail || result.error ? ` | ${result.detail ?? result.error}` : ""}` });
      if (!result.ok && step.stopOnFail !== false) return;
      index += 1;
      if (index < steps.length) runNext();
    };
    const delay = clamp(step.delayTicks ?? 0, 0, CFG.MAX_STEP_DELAY_TICKS ?? 200);
    if (delay > 0) scheduleDelay(() => { try { exec(); } catch (e) { console.warn("[CommandAutomation] manual chain error:", e); } }, delay);
    else exec();
  };
  runNext();
  return { ok: true, pending: true, command: normalized.command };
}

export function dryRunCommandJob(jobId, actorName = "admin", context = {}) {
  loadData();
  const job = findJob(jobId);
  if (!job) return { ok: false, reason: "notFound" };

  const normalizedJob = normalizeJob(job, job);
  const scopeResult = evaluateScope(normalizedJob.scope, context);
  const execContext = {
    ...context,
    preferredDimensionId: scopeResult.dimensionId,
    scopeTargets: scopeResult.targets,
    scopeTargetCount: scopeResult.targetCount,
    scopePrimaryPlayer: scopeResult.targets?.[0] ?? context.player ?? null,
    scopeDimension: scopeResult.dimensionId,
  };

  const steps = normalizedJob.steps.map((step, idx) => {
    const template = normalizeCommand(step.command);
    const resolved = resolveCommandTemplate(template, actorName, execContext);
    const templateBlocked = isCommandBlacklisted(template);
    const resolvedBlocked = isCommandBlacklisted(resolved);
    const stepCond = evaluateCondition(step.condition);
    return {
      index: idx + 1,
      template,
      resolved,
      delayTicks: clamp(step.delayTicks, 0, CFG.MAX_STEP_DELAY_TICKS ?? 200),
      stopOnFail: step.stopOnFail !== false,
      condition: normalizeCondition(step.condition),
      conditionOk: stepCond.ok,
      blacklisted: templateBlocked.blocked || resolvedBlocked.blocked,
      blacklistDetail: templateBlocked.reason ?? resolvedBlocked.reason ?? null,
      ok: !templateBlocked.blocked && !resolvedBlocked.blocked,
    };
  });

  const template = steps[0]?.template ?? normalizeCommand(normalizedJob.command);
  const resolved = steps[0]?.resolved ?? resolveCommandTemplate(template, actorName, execContext);
  const cond = evaluateCondition(normalizedJob.condition);

  let triggerReady = true;
  let triggerReason = null;
  if (normalizedJob.trigger?.type === "event") {
    const ready = isEventJobReady(normalizedJob, normalizedJob.trigger.event);
    triggerReady = ready.ok;
    triggerReason = ready.reason ?? null;
  }

  const allStepsOk = steps.every(s => s.ok);
  return {
    ok: allStepsOk && scopeResult.ok,
    jobId: normalizedJob.id,
    name: normalizedJob.name,
    template,
    resolved,
    blacklisted: !allStepsOk,
    blacklistDetail: steps.find(s => s.blacklistDetail)?.blacklistDetail ?? null,
    conditionOk: cond.ok,
    condition: normalizeCondition(normalizedJob.condition),
    scope: normalizeScope(normalizedJob.scope),
    scopeOk: scopeResult.ok,
    scopeReason: scopeResult.reason ?? null,
    scopeTargetCount: scopeResult.targetCount ?? 0,
    trigger: normalizeTrigger(normalizedJob.trigger),
    triggerReady,
    triggerReason,
    enabled: Boolean(normalizedJob.enabled),
    mode: normalizedJob.mode,
    steps,
  };
}

function isJobGroupEnabled(job) {
  if (!job?.groupId) return true;
  const group = findGroup(job.groupId);
  if (!group) return true; // detached/unknown group -> don't block
  return Boolean(group.enabled);
}

function finishJob(job, reason) {
  job.enabled = false;
  job.endsAtMs = null;
  job.updatedAt = nowMs();
  stopJobRuntime(job.id);
  runningChains.delete(job.id);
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

function notifyJobRun(job, chainResult, context = {}) {
  if (!job?.notifyOnRun) return;
  if (job.trigger?.type !== "event" && !context.forceNotify) return;
  try {
    const ok = Boolean(chainResult?.ok);
    const icon = ok ? "§a✓" : "§c✕";
    const msg = `§7[CmdAuto] ${icon} §f${job.name}§7 ${ok ? "รันสำเร็จ" : "รันล้มเหลว"}`;
    for (const p of world.getAllPlayers()) {
      if (!p?.isValid) continue;
      try { p.onScreenDisplay.setActionBar(msg); } catch {}
    }
  } catch {}
}

function finalizeJobRun(job, chainResult, context = {}) {
  if (!job) return;
  const ok = Boolean(chainResult.ok);
  const now = nowMs();
  job.lastRunAt = now;
  job.lastRunOk = ok;
  job.lastRunReason = chainResult.reason ?? null;
  job.lastResolvedCommand = chainResult.lastResolvedCommand ?? job.lastResolvedCommand ?? normalizeCommand(job.command);
  job.updatedAt = now;
  if (ok) {
    job.successCount = clamp((job.successCount ?? 0) + 1, 0, 1000000);
    job.failStreak = 0;
    job.lastSuccessAt = now;
  } else {
    job.failCount = clamp((job.failCount ?? 0) + 1, 0, 1000000);
    job.failStreak = clamp((job.failStreak ?? 0) + 1, 0, 1000000);
    job.lastFailAt = now;
  }

  addLog({
    type: "jobRun",
    source: "job",
    trigger: job.trigger?.type ?? "interval",
    event: context.eventName ?? null,
    actor: job.createdBy ?? "admin",
    jobId: job.id,
    jobName: job.name,
    command: job.command,
    template: chainResult.lastTemplate ?? job.command,
    ok,
    reason: chainResult.reason ?? null,
    detail: chainResult.detail ?? null,
  });

  notifyJobRun(job, chainResult, context);

  const failThreshold = clamp(job.autoDisableOnFailStreak ?? 0, 0, CFG.MAX_AUTO_DISABLE_FAIL_STREAK ?? 20);
  if (!ok && failThreshold > 0 && (job.failStreak ?? 0) >= failThreshold) {
    addLog({
      type: "jobAutoDisabled",
      source: "job",
      actor: "system",
      jobId: job.id,
      jobName: job.name,
      command: job.command,
      ok: true,
      reason: "autoDisabledFailStreak",
      detail: `failStreak ${job.failStreak}/${failThreshold}`,
    });
    finishJob(job, "autoDisabledFailStreak");
    return { finished: "autoDisabledFailStreak" };
  }

  if (job.mode === "count" && (job.runCount ?? 0) >= clamp(job.countLimit, 1, CFG.MAX_COUNT)) {
    finishJob(job, "countReached");
    return { finished: "countReached" };
  }
  if (job.mode === "duration" && typeof job.endsAtMs === "number" && nowMs() >= job.endsAtMs) {
    finishJob(job, "durationReached");
    return { finished: "durationReached" };
  }

  persist();
  return { finished: null };
}

function runStepChain(jobId, context = {}) {
  const job = findJob(jobId);
  if (!job || !job.enabled) {
    runningChains.delete(jobId);
    return;
  }
  if (runningChains.has(jobId)) return;
  runningChains.add(jobId);

  const normalized = normalizeJob(job, job);
  const steps = normalized.steps.length > 0 ? normalized.steps : [normalizeStep({ command: normalized.command }, normalized.command)];
  const actor = normalized.createdBy ?? "admin";
  let index = 0;
  let stoppedReason = null;
  let anyOk = false;
  let lastResolvedCommand = normalized.lastResolvedCommand ?? "";
  let lastTemplate = normalized.command ?? "";

  const finishChain = (ok, reason, detail) => {
    runningChains.delete(jobId);
    const current = findJob(jobId);
    if (!current) return;
    finalizeJobRun(current, { ok, reason, detail, lastResolvedCommand, lastTemplate }, context);
  };

  const runNext = () => {
    try {
      const current = findJob(jobId);
      if (!current || !current.enabled) {
        runningChains.delete(jobId);
        return;
      }
      if (!isJobGroupEnabled(current)) {
        // Group disabled - skip this chain run quietly
        runningChains.delete(jobId);
        return;
      }
      if (current.mode === "duration" && typeof current.endsAtMs === "number" && nowMs() >= current.endsAtMs) {
        runningChains.delete(jobId);
        finishJob(current, "durationReached");
        return;
      }

      if (index >= steps.length) {
        finishChain(anyOk, stoppedReason, stoppedReason ? `stopped:${stoppedReason}` : `steps:${steps.length}`);
        return;
      }

      const step = steps[index];
      const stepNo = index + 1;
      const stepLabel = `${stepNo}/${steps.length}`;

      // Step condition
      const stepCond = evaluateCondition(step.condition);
      if (!stepCond.ok) {
        addLog({
          type: "jobStep",
          source: "job",
          trigger: current.trigger?.type ?? "interval",
          event: context.eventName ?? null,
          actor,
          jobId: current.id,
          jobName: current.name,
          command: step.command,
          template: step.command,
          ok: true,
          reason: "stepConditionNotMet",
          detail: `step ${stepLabel} skipped`,
        });
        index += 1;
        // continue immediately (no extra delay)
        runNext();
        return;
      }

      const exec = () => {
        const live = findJob(jobId);
        if (!live || !live.enabled) {
          runningChains.delete(jobId);
          return;
        }

        const result = runCommandString(step.command, live.createdBy ?? "admin", context);
        lastResolvedCommand = result.command ?? normalizeCommand(step.command);
        lastTemplate = result.template ?? step.command;
        if (result.ok) anyOk = true;

        addLog({
          type: "jobStep",
          source: "job",
          trigger: live.trigger?.type ?? "interval",
          event: context.eventName ?? null,
          actor: live.createdBy ?? "admin",
          jobId: live.id,
          jobName: live.name,
          command: result.command ?? step.command,
          template: result.template ?? step.command,
          ok: result.ok,
          reason: result.reason ?? null,
          detail: `step ${stepLabel}${result.detail || result.error ? ` | ${result.detail ?? result.error}` : ""}`,
        });

        if (!result.ok && step.stopOnFail !== false) {
          stoppedReason = "stepFailed";
          finishChain(false, "stepFailed", `step ${stepLabel}: ${result.reason ?? "failed"}`);
          return;
        }

        index += 1;
        if (index >= steps.length) {
          finishChain(anyOk || result.ok, stoppedReason, `steps:${steps.length}`);
          return;
        }
        runNext();
      };

      const delay = clamp(step.delayTicks ?? 0, 0, CFG.MAX_STEP_DELAY_TICKS ?? 200);
      if (delay > 0) {
        scheduleDelay(() => {
          try { exec(); } catch (e) {
            console.warn("[CommandAutomation] step timeout exec error:", e);
            runningChains.delete(jobId);
          }
        }, delay);
      } else {
        exec();
      }
    } catch (error) {
      console.warn("[CommandAutomation] runStepChain error:", error);
      runningChains.delete(jobId);
    }
  };

  runNext();
}

function executeJob(job, context = {}) {
  if (!job?.enabled) return { ran: false, reason: "disabled" };
  if (!isJobGroupEnabled(job)) return { ran: false, reason: "groupDisabled" };
  if (runningChains.has(job.id)) return { ran: false, reason: "chainRunning" };

  const cond = evaluateCondition(job.condition);
  if (!cond.ok) return { ran: false, reason: "conditionNotMet" };

  const scopeResult = evaluateScope(job.scope, context);
  if (!scopeResult.ok) return { ran: false, reason: scopeResult.reason ?? "scopeNotMet" };
  const execContext = {
    ...context,
    preferredDimensionId: scopeResult.dimensionId,
    scopeTargets: scopeResult.targets,
    scopeTargetCount: scopeResult.targetCount,
    scopePrimaryPlayer: scopeResult.targets?.[0] ?? context.player ?? null,
    scopeDimension: scopeResult.dimensionId,
  };

  if (job.mode === "duration" && typeof job.endsAtMs === "number" && nowMs() >= job.endsAtMs) {
    finishJob(job, "durationReached");
    return { ran: false, reason: "durationReached" };
  }
  if (job.mode === "count" && (job.runCount ?? 0) >= clamp(job.countLimit, 1, CFG.MAX_COUNT)) {
    finishJob(job, "countReached");
    return { ran: false, reason: "countReached" };
  }

  // Count a chain trigger as one run
  job.runCount = clamp((job.runCount ?? 0) + 1, 0, 1000000);
  job.updatedAt = nowMs();
  persist();

  const steps = Array.isArray(job.steps) && job.steps.length > 0 ? job.steps : [{ command: job.command, delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }];
  if (steps.length <= 1 && clamp(steps[0]?.delayTicks ?? 0, 0, CFG.MAX_STEP_DELAY_TICKS ?? 200) === 0) {
    // Fast path: single step, no delay - run synchronously for predictable behavior
    runningChains.add(job.id);
    try {
      const step = steps[0];
      const stepCond = evaluateCondition(step?.condition);
      if (!stepCond.ok) {
        runningChains.delete(job.id);
        finalizeJobRun(job, { ok: true, reason: "stepConditionNotMet", detail: "step 1/1 skipped", lastResolvedCommand: job.lastResolvedCommand, lastTemplate: job.command }, execContext);
        return { ran: true, ok: true, reason: "stepConditionNotMet" };
      }
      const result = runCommandString(step?.command ?? job.command, job.createdBy ?? "admin", execContext);
      addLog({
        type: "jobStep",
        source: "job",
        trigger: job.trigger?.type ?? "interval",
        event: execContext.eventName ?? null,
        actor: job.createdBy ?? "admin",
        jobId: job.id,
        jobName: job.name,
        command: result.command ?? job.command,
        template: result.template ?? job.command,
        ok: result.ok,
        reason: result.reason ?? null,
        detail: result.detail ?? result.error ?? null,
      });
      runningChains.delete(job.id);
      finalizeJobRun(job, { ok: result.ok, reason: result.reason ?? null, detail: result.detail ?? result.error ?? null, lastResolvedCommand: result.command ?? job.command, lastTemplate: result.template ?? job.command }, execContext);
      return { ran: true, ok: result.ok, result };
    } catch (e) {
      runningChains.delete(job.id);
      finalizeJobRun(job, { ok: false, reason: "failed", detail: String(e?.message ?? e), lastResolvedCommand: job.lastResolvedCommand, lastTemplate: job.command }, execContext);
      return { ran: true, ok: false, reason: "failed" };
    }
  }

  // Multi-step or delayed: async chain
  runStepChain(job.id, execContext);
  return { ran: true, ok: true, pending: true };
}

function isEventJobReady(job, eventName) {
  if (!job?.enabled) return { ok: false, reason: "disabled" };
  if (!isJobGroupEnabled(job)) return { ok: false, reason: "groupDisabled" };
  if (job.trigger?.type !== "event") return { ok: false, reason: "notEvent" };
  if (job.trigger?.event !== eventName) return { ok: false, reason: "eventMismatch" };

  const cooldownSec = clamp(job.trigger?.cooldownSeconds ?? CFG.DEFAULT_EVENT_COOLDOWN_SECONDS, 0, CFG.MAX_EVENT_COOLDOWN_SECONDS);
  const now = nowMs();
  const last = typeof job.lastTriggeredAt === "number" ? job.lastTriggeredAt : 0;
  if (cooldownSec > 0 && now - last < cooldownSec * 1000) {
    return { ok: false, reason: "cooldown" };
  }
  return { ok: true };
}

export function triggerCommandAutomationEvent(eventName, context = {}) {
  loadData();
  if (!ADMIN_FEATURES_ENABLED) return { ok: false, reason: "disabled" };
  const evt = CFG.EVENT_TYPES.includes(eventName) ? eventName : null;
  if (!evt) return { ok: false, reason: "unknownEvent" };

  const results = [];
  for (const job of getJobs()) {
    const ready = isEventJobReady(job, evt);
    if (!ready.ok) continue;
    job.lastTriggeredAt = nowMs();
    job.updatedAt = nowMs();
    const res = executeJob(job, { ...context, eventName: evt });
    results.push({ jobId: job.id, ok: res?.ok ?? false, ran: res?.ran ?? false, reason: res?.reason ?? null });
  }
  if (results.length > 0) persist();
  return { ok: true, event: evt, results };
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

  if (job.trigger?.type === "event") {
    // Event-triggered jobs ไม่มี interval runtime — รอ triggerCommandAutomationEvent()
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

export function duplicateCommandPreset(id, actorName = "admin") {
  loadData();
  const src = findPreset(id);
  if (!src) return { ok: false, reason: "notFound" };
  if (getPresets().length >= CFG.MAX_PRESETS) return { ok: false, reason: "maxPresets" };
  const copy = normalizePreset({
    ...normalizePreset(src, src),
    id: undefined,
    name: `${safeString(src.name, 24) || "Preset"} Copy`,
    createdBy: safeString(actorName, 32) || "admin",
    createdAt: undefined,
    updatedAt: undefined,
  });
  const err = validatePreset(copy);
  if (err) return { ok: false, reason: err };
  getPresets().push(copy);
  persist();
  return { ok: true, preset: { ...copy, commands: copy.commands.map((c) => ({ ...c })) } };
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
  const trigger = normalizeTrigger(job.trigger);
  const triggerReady = trigger.type === "event" ? isEventJobReady(job, trigger.event).ok : true;
  const groupEnabled = isJobGroupEnabled(job);
  const steps = Array.isArray(job.steps) ? job.steps : [];
  return {
    id: job.id,
    enabled: job.enabled,
    groupEnabled,
    groupId: job.groupId ?? null,
    running: job.enabled && groupEnabled && (trigger.type === "interval" ? runtimeIntervals.has(job.id) : triggerReady),
    chainRunning: runningChains.has(job.id),
    runCount: job.runCount ?? 0,
    countLimit: job.countLimit,
    endsAtMs: job.endsAtMs,
    conditionOk: cond.ok,
    condition: normalizeCondition(job.condition),
    trigger,
    triggerReady,
    stepCount: steps.length || 1,
    lastRunAt: job.lastRunAt ?? 0,
    lastRunOk: job.lastRunOk ?? null,
    lastRunReason: job.lastRunReason ?? null,
    lastResolvedCommand: job.lastResolvedCommand ?? "",
    successCount: job.successCount ?? 0,
    failCount: job.failCount ?? 0,
    failStreak: job.failStreak ?? 0,
    lastSuccessAt: job.lastSuccessAt ?? 0,
    lastFailAt: job.lastFailAt ?? 0,
    autoDisableOnFailStreak: job.autoDisableOnFailStreak ?? 0,
    notifyOnRun: Boolean(job.notifyOnRun),
  };
}

export function getCommandAutomationDashboard() {
  loadData();
  const jobs = getJobs().map((job) => {
    const normalized = normalizeJob(job, job);
    const status = getCommandJobRuntimeStatus(normalized.id);
    let state = "disabled";
    if (normalized.enabled && status?.groupEnabled !== false) {
      if (status?.lastRunOk === false) state = "failed";
      else if (status?.conditionOk === false) state = "waiting";
      else state = "running";
    } else if (normalized.enabled && status?.groupEnabled === false) {
      state = "groupDisabled";
    }
    return {
      id: normalized.id,
      name: normalized.name,
      enabled: normalized.enabled,
      state,
      trigger: normalizeTrigger(normalized.trigger),
      mode: normalized.mode,
      groupId: normalized.groupId ?? null,
      stepCount: Array.isArray(normalized.steps) ? normalized.steps.length : 1,
      runCount: normalized.runCount ?? 0,
      countLimit: normalized.countLimit,
      lastRunAt: normalized.lastRunAt ?? 0,
      lastRunOk: normalized.lastRunOk ?? null,
      lastRunReason: normalized.lastRunReason ?? null,
      successCount: normalized.successCount ?? 0,
      failCount: normalized.failCount ?? 0,
      failStreak: normalized.failStreak ?? 0,
      lastSuccessAt: normalized.lastSuccessAt ?? 0,
      lastFailAt: normalized.lastFailAt ?? 0,
      autoDisableOnFailStreak: normalized.autoDisableOnFailStreak ?? 0,
      notifyOnRun: Boolean(normalized.notifyOnRun),
    };
  });

  return {
    total: jobs.length,
    running: jobs.filter((j) => j.state === "running").length,
    waiting: jobs.filter((j) => j.state === "waiting").length,
    disabled: jobs.filter((j) => j.state === "disabled" || j.state === "groupDisabled").length,
    failed: jobs.filter((j) => j.state === "failed").length,
    totalSuccess: jobs.reduce((n, j) => n + (j.successCount ?? 0), 0),
    totalFail: jobs.reduce((n, j) => n + (j.failCount ?? 0), 0),
    jobs,
  };
}

export function formatJobStatusLine(job) {
  const status = getCommandJobRuntimeStatus(job.id);
  if (!status) return "";
  const parts = [];
  if (status.groupEnabled === false) parts.push("GROUP OFF");
  else parts.push(status.enabled ? "ON" : "OFF");
  if (status.trigger?.type === "event") parts.push(`evt:${status.trigger.event}`);
  else parts.push(`${clamp(job.intervalTicks, CFG.MIN_INTERVAL_TICKS, CFG.MAX_INTERVAL_TICKS)}t`);
  if ((status.stepCount ?? 1) > 1) parts.push(`${status.stepCount}st`);
  if (job.mode === "count") parts.push(`${status.runCount}/${clamp(job.countLimit, 1, CFG.MAX_COUNT)}`);
  if (job.mode === "duration") {
    const remain = typeof job.endsAtMs === "number" ? Math.max(0, Math.ceil((job.endsAtMs - nowMs()) / 1000)) : clamp(job.durationSeconds, 1, CFG.MAX_DURATION_SECONDS);
    parts.push(`${remain}s`);
  }
  if (job.condition?.type && job.condition.type !== "none") parts.push(status.conditionOk ? "cond:OK" : "cond:WAIT");
  if ((status.failStreak ?? 0) > 0) parts.push(`fail:${status.failStreak}`);
  return parts.join(" | ");
}

function stripRuntimeState(job) {
  const j = normalizeJob(job, job);
  return {
    name: j.name,
    command: j.command,
    steps: j.steps.map(s => ({ command: s.command, delayTicks: s.delayTicks, condition: normalizeCondition(s.condition), stopOnFail: s.stopOnFail !== false })),
    groupId: j.groupId ?? null,
    scope: normalizeScope(j.scope),
    intervalTicks: j.intervalTicks,
    enabled: Boolean(j.enabled),
    mode: j.mode,
    countLimit: j.countLimit,
    durationSeconds: j.durationSeconds,
    condition: normalizeCondition(j.condition),
    trigger: normalizeTrigger(j.trigger),
  };
}

function stripGroup(group) {
  const g = normalizeGroup(group, group);
  return { name: g.name, enabled: Boolean(g.enabled) };
}

function stripPreset(preset) {
  const p = normalizePreset(preset, preset);
  return {
    name: p.name,
    confirmRequired: p.confirmRequired !== false,
    commands: Array.isArray(p.commands) ? p.commands.map(c => ({ command: normalizeCommand(c.command) })).filter(c => c.command) : [],
  };
}

export function exportCommandAutomation(options = {}) {
  loadData();
  const includeGroups = options.includeGroups !== false;
  const includeJobs = options.includeJobs !== false;
  const includePresets = options.includePresets !== false;
  const payload = {
    schemaVersion: CFG.EXPORT_SCHEMA_VERSION ?? 1,
    type: "commandAutomation",
    exportedAt: nowMs(),
    groups: includeGroups ? getGroups().map(stripGroup) : [],
    jobs: includeJobs ? getJobs().map(stripRuntimeState) : [],
    presets: includePresets ? getPresets().map(stripPreset) : [],
  };
  return payload;
}

function validateImportCollection(arr, max, label) {
  if (!Array.isArray(arr)) return `${label}Invalid`;
  if (arr.length > max) return `${label}TooMany`;
  return null;
}

export function importCommandAutomation(payload, options = {}) {
  loadData();
  const mode = options.mode === "replace" ? "replace" : "merge";
  const actor = safeString(options.actor ?? "admin", 32) || "admin";

  if (!payload || typeof payload !== "object") return { ok: false, reason: "invalidPayload" };
  if (payload.type !== "commandAutomation") return { ok: false, reason: "invalidType" };
  if (Number(payload.schemaVersion) !== Number(CFG.EXPORT_SCHEMA_VERSION ?? 1)) return { ok: false, reason: "unsupportedSchema" };

  const inGroups = Array.isArray(payload.groups) ? payload.groups : [];
  const inJobs = Array.isArray(payload.jobs) ? payload.jobs : [];
  const inPresets = Array.isArray(payload.presets) ? payload.presets : [];

  if (inGroups.length > (CFG.MAX_GROUPS ?? 10)) return { ok: false, reason: "maxGroups" };
  if (inJobs.length > (CFG.MAX_JOBS ?? 20)) return { ok: false, reason: "maxJobs" };
  if (inPresets.length > (CFG.MAX_PRESETS ?? 20)) return { ok: false, reason: "maxPresets" };

  // Normalize & validate
  const groups = inGroups.map(g => normalizeGroup({ ...stripGroup(g), createdBy: actor }));
  const presets = inPresets.map(p => normalizePreset({ ...stripPreset(p), createdBy: actor }));
  const jobs = inJobs.map(j => normalizeJob({ ...stripRuntimeState(j), createdBy: actor, enabled: false, runCount: 0, endsAtMs: null }));

  for (const g of groups) { if (!g.name) return { ok: false, reason: "emptyName" }; }
  for (const p of presets) {
    const err = validatePreset(p);
    if (err) return { ok: false, reason: err };
  }
  for (const j of jobs) {
    const err = validateJob(j);
    if (err) {
      const blockedStep = (j.steps ?? []).map(s => isCommandBlacklisted(s.command)).find(b => b.blocked);
      return { ok: false, reason: err, detail: blockedStep?.reason ?? null };
    }
  }

  const remapped = { groups: {}, jobs: {}, presets: {} };

  if (mode === "replace") {
    stopAllCommandJobsRuntime();
    data.groups = [];
    data.jobs = [];
    data.presets = [];
  }

  // Groups
  const existingGroups = getGroups();
  const groupNameToId = new Map(existingGroups.map(g => [g.name.toLowerCase(), g.id]));
  for (const g of groups) {
    if (existingGroups.length >= (CFG.MAX_GROUPS ?? 10)) break;
    const existingId = groupNameToId.get(g.name.toLowerCase());
    if (mode === "merge" && existingId) {
      remapped.groups[g.id] = existingId;
      continue;
    }
    const fresh = normalizeGroup({ ...g, id: makeId("grp"), createdBy: actor });
    existingGroups.push(fresh);
    groupNameToId.set(fresh.name.toLowerCase(), fresh.id);
    remapped.groups[g.id] = fresh.id;
  }

  // Jobs - remap groupId
  const existingJobs = getJobs();
  for (const j of jobs) {
    if (existingJobs.length >= (CFG.MAX_JOBS ?? 20)) break;
    const mappedGroupId = j.groupId
      ? (remapped.groups[j.groupId] ?? (getGroups().some(g => g.id === j.groupId) ? j.groupId : null))
      : null;
    // If groupId not remapped and not an existing group, keep null for safety
    const fresh = normalizeJob({ ...j, id: makeId("cmd"), groupId: mappedGroupId, createdBy: actor, enabled: false, runCount: 0, endsAtMs: null }, null);
    const err = validateJob(fresh);
    if (err) continue;
    existingJobs.push(fresh);
    remapped.jobs[j.id] = fresh.id;
  }

  // Presets
  const existingPresets = getPresets();
  const presetNameToId = new Map(existingPresets.map(p => [p.name.toLowerCase(), p.id]));
  for (const p of presets) {
    if (existingPresets.length >= (CFG.MAX_PRESETS ?? 20)) break;
    const existingId = presetNameToId.get(p.name.toLowerCase());
    if (mode === "merge" && existingId) {
      remapped.presets[p.id] = existingId;
      continue;
    }
    const fresh = normalizePreset({ ...p, id: makeId("preset"), createdBy: actor });
    const err = validatePreset(fresh);
    if (err) continue;
    existingPresets.push(fresh);
    presetNameToId.set(fresh.name.toLowerCase(), fresh.id);
    remapped.presets[p.id] = fresh.id;
  }

  persist();
  return {
    ok: true,
    mode,
    imported: {
      groups: getGroups().length,
      jobs: getJobs().length,
      presets: getPresets().length,
    },
    remapped,
  };
}

const TEMPLATE_CATEGORIES = [
  { id: "cleanup", nameKey: "cmdauto.tplCat.cleanup", icon: "textures/items/lava_bucket", color: "§e" },
  { id: "events", nameKey: "cmdauto.tplCat.events", icon: "textures/items/fireworks", color: "§d" },
  { id: "world", nameKey: "cmdauto.tplCat.world", icon: "textures/items/clock_item", color: "§a" },
  { id: "announce", nameKey: "cmdauto.tplCat.announce", icon: "textures/items/paper", color: "§b" },
  { id: "presets", nameKey: "cmdauto.tplCat.presets", icon: "textures/items/book_writable", color: "§6" },
];

const BUILT_IN_TEMPLATES = [
  {
    id: "tpl_antilag",
    category: "cleanup",
    nameKey: "cmdauto.tpl.antilag.name",
    descKey: "cmdauto.tpl.antilag.desc",
    payload: {
      schemaVersion: 1, type: "commandAutomation",
      groups: [{ name: "Cleanup", enabled: false }],
      jobs: [
        {
          name: "Item Cleanup",
          command: "kill @e[type=item]",
          steps: [
            { command: "kill @e[type=item]", delayTicks: 0, condition: { type: "itemCountGt", value: 100 }, stopOnFail: true },
            { command: "title @a actionbar §l§e✦ Cleanup §r§fเคลียร์ไอเทมตกพื้นแล้ว §a✓", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: false },
          ],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 200, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "itemCountGt", value: 100 }, trigger: { type: "interval" },
        },
        {
          name: "XP Orb Cleanup",
          command: "kill @e[type=xp_orb]",
          steps: [
            { command: "kill @e[type=xp_orb]", delayTicks: 0, condition: { type: "xpOrbCountGt", value: 50 }, stopOnFail: true },
            { command: "title @a actionbar §l§b✦ Cleanup §r§fเคลียร์ลูกแก้ว XP แล้ว §a✓", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: false },
          ],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 400, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "xpOrbCountGt", value: 50 }, trigger: { type: "interval" },
        },
      ],
      presets: [
        { name: "Clear Items", confirmRequired: true, commands: [{ command: "kill @e[type=item]" }, { command: "title @a actionbar §l§e✦ Cleanup §r§fเคลียร์ไอเทมตกพื้นแล้ว §a✓" }] },
        { name: "Clear XP Orbs", confirmRequired: true, commands: [{ command: "kill @e[type=xp_orb]" }, { command: "title @a actionbar §l§b✦ Cleanup §r§fเคลียร์ลูกแก้ว XP แล้ว §a✓" }] },
        { name: "Clear Ground Combo", confirmRequired: true, commands: [{ command: "kill @e[type=item]" }, { command: "kill @e[type=xp_orb]" }, { command: "title @a actionbar §l§a✦ Cleanup §r§fเคลียร์ของตกพื้นทั้งหมดแล้ว §a✓" }] },
      ],
    },
  },
  {
    id: "tpl_event_welcome",
    category: "events",
    nameKey: "cmdauto.tpl.eventWelcome.name",
    descKey: "cmdauto.tpl.eventWelcome.desc",
    payload: {
      schemaVersion: 1, type: "commandAutomation",
      groups: [{ name: "Player Events", enabled: false }],
      jobs: [
        {
          name: "Join Welcome",
          command: "title @a actionbar §l§a✦ ยินดีต้อนรับ §r§f{player} §7เข้าสู่เซิร์ฟเวอร์!",
          steps: [{ command: "title @a actionbar §l§a✦ ยินดีต้อนรับ §r§f{player} §7เข้าสู่เซิร์ฟเวอร์!", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 20, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "none", value: 0 }, trigger: { type: "event", event: "playerJoin", cooldownSeconds: 5 },
        },
        {
          name: "Level Up Celebrate",
          command: "title @a actionbar §l§e✦ ยินดีด้วย §r§f{player} §7เลเวลอัพแล้ว!",
          steps: [{ command: "title @a actionbar §l§e✦ ยินดีด้วย §r§f{player} §7เลเวลอัพแล้ว!", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 20, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "none", value: 0 }, trigger: { type: "event", event: "playerLevelUp", cooldownSeconds: 3 },
        },
        {
          name: "Quest Complete",
          command: "title @a actionbar §l§d✦ เควสสำเร็จ §r§f{player} §7ทำเควสเสร็จแล้ว!",
          steps: [{ command: "title @a actionbar §l§d✦ เควสสำเร็จ §r§f{player} §7ทำเควสเสร็จแล้ว!", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 20, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "none", value: 0 }, trigger: { type: "event", event: "questComplete", cooldownSeconds: 3 },
        },
        {
          name: "Boss Kill Announce",
          command: "title @a actionbar §l§c✦ Boss Down §r§f{player} §7กำจัดบอสสำเร็จ!",
          steps: [{ command: "title @a actionbar §l§c✦ Boss Down §r§f{player} §7กำจัดบอสสำเร็จ!", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 20, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "none", value: 0 }, trigger: { type: "event", event: "bossKill", cooldownSeconds: 5 },
        },
      ],
      presets: [],
    },
  },
  {
    id: "tpl_daily_reset",
    category: "world",
    nameKey: "cmdauto.tpl.dailyReset.name",
    descKey: "cmdauto.tpl.dailyReset.desc",
    payload: {
      schemaVersion: 1, type: "commandAutomation",
      groups: [{ name: "World Care", enabled: false }],
      jobs: [
        {
          name: "Morning Reset",
          command: "time set day",
          steps: [
            { command: "time set day", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: false },
            { command: "weather clear", delayTicks: 20, condition: { type: "none", value: 0 }, stopOnFail: false },
            { command: "title @a actionbar §l§e✦ World §r§fรีเซ็ตเวลาเช้าและเคลียร์อากาศแล้ว §a✓", delayTicks: 20, condition: { type: "none", value: 0 }, stopOnFail: false },
          ],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 6000, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "none", value: 0 }, trigger: { type: "interval" },
        },
        {
          name: "Weather Guard",
          command: "weather clear",
          steps: [{ command: "weather clear", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 6000, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "none", value: 0 }, trigger: { type: "interval" },
        },
        {
          name: "Night Alert",
          command: "title @a actionbar §l§6✦ Night §r§fตอนนี้เป็นกลางคืน ระวังมอนสเตอร์!",
          steps: [{ command: "title @a actionbar §l§6✦ Night §r§fตอนนี้เป็นกลางคืน ระวังมอนสเตอร์!", delayTicks: 0, condition: { type: "isNight", value: 0 }, stopOnFail: true }],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 1200, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "isNight", value: 0 }, trigger: { type: "interval" },
        },
      ],
      presets: [
        { name: "Day + Clear Weather", confirmRequired: true, commands: [{ command: "time set day" }, { command: "weather clear" }, { command: "title @a actionbar §l§e✦ World §r§fตั้งเวลาเช้าและเคลียร์อากาศแล้ว §a✓" }] },
      ],
    },
  },
  {
    id: "tpl_daytime_keeper",
    category: "world",
    nameKey: "cmdauto.tpl.daytimeKeeper.name",
    descKey: "cmdauto.tpl.daytimeKeeper.desc",
    payload: {
      schemaVersion: 1, type: "commandAutomation",
      groups: [{ name: "Daytime Keeper", enabled: false }],
      jobs: [
        {
          name: "Keep Daytime",
          command: "time set day",
          steps: [
            { command: "time set day", delayTicks: 0, condition: { type: "isNight", value: 0 }, stopOnFail: true },
            { command: "title @a actionbar §l§e✦ Daytime §r§fบังคับกลับเป็นกลางวันแล้ว", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: false },
          ],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 200, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "isNight", value: 0 }, trigger: { type: "interval" },
        },
      ],
      presets: [],
    },
  },
  {
    id: "tpl_announce_pack",
    category: "announce",
    nameKey: "cmdauto.tpl.announcePack.name",
    descKey: "cmdauto.tpl.announcePack.desc",
    payload: {
      schemaVersion: 1, type: "commandAutomation",
      groups: [{ name: "Announcements", enabled: false }],
      jobs: [
        {
          name: "Server Tip 1",
          command: "title @a actionbar §l§b✦ Tip §r§fใช้ /prakan:menu เพื่อเปิดเมนูหลักของเซิร์ฟเวอร์",
          steps: [{ command: "title @a actionbar §l§b✦ Tip §r§fใช้ /prakan:menu เพื่อเปิดเมนูหลักของเซิร์ฟเวอร์", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 6000, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "none", value: 0 }, trigger: { type: "interval" },
        },
        {
          name: "Server Tip 2",
          command: "title @a actionbar §l§b✦ Tip §r§fอย่าลืมรับเควสและเช็คตลาดผู้เล่นเป็นประจำ",
          steps: [{ command: "title @a actionbar §l§b✦ Tip §r§fอย่าลืมรับเควสและเช็คตลาดผู้เล่นเป็นประจำ", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 9000, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "none", value: 0 }, trigger: { type: "interval" },
        },
        {
          name: "Rules Reminder",
          command: "title @a actionbar §l§e✦ Rules §r§fเล่นสุภาพ เคารพผู้เล่นอื่น และสนุกกับเซิร์ฟเวอร์",
          steps: [{ command: "title @a actionbar §l§e✦ Rules §r§fเล่นสุภาพ เคารพผู้เล่นอื่น และสนุกกับเซิร์ฟเวอร์", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }],
          groupId: "__g0__", scope: { type: "global" }, intervalTicks: 12000, enabled: false, mode: "forever", countLimit: 10, durationSeconds: 60, condition: { type: "none", value: 0 }, trigger: { type: "interval" },
        },
      ],
      presets: [],
    },
  },
  {
    id: "tpl_admin_presets_pack",
    category: "presets",
    nameKey: "cmdauto.tpl.adminPresetsPack.name",
    descKey: "cmdauto.tpl.adminPresetsPack.desc",
    payload: {
      schemaVersion: 1, type: "commandAutomation",
      groups: [],
      jobs: [],
      presets: [
        { name: "Day + Clear", confirmRequired: true, commands: [{ command: "time set day" }, { command: "weather clear" }, { command: "title @a actionbar §l§e✦ Admin §r§fตั้งเวลาเช้าและเคลียร์อากาศแล้ว §a✓" }] },
        { name: "Set Night", confirmRequired: true, commands: [{ command: "time set night" }, { command: "title @a actionbar §l§6✦ Admin §r§fตั้งเวลาเป็นกลางคืนแล้ว" }] },
        { name: "Clear Dropped Items", confirmRequired: true, commands: [{ command: "kill @e[type=item]" }, { command: "title @a actionbar §l§e✦ Admin §r§fเคลียร์ไอเทมตกพื้นแล้ว §a✓" }] },
        { name: "Clear XP Orbs", confirmRequired: true, commands: [{ command: "kill @e[type=xp_orb]" }, { command: "title @a actionbar §l§b✦ Admin §r§fเคลียร์ลูกแก้ว XP แล้ว §a✓" }] },
        { name: "Weather Rain", confirmRequired: true, commands: [{ command: "weather rain" }, { command: "title @a actionbar §l§9✦ Admin §r§fเปลี่ยนอากาศเป็นฝนแล้ว" }] },
        { name: "Maintenance Notice", confirmRequired: true, commands: [{ command: "title @a actionbar §l§c✦ Notice §r§fเซิร์ฟเวอร์จะมีการปรับปรุงในไม่ช้า โปรดเตรียมตัว" }] },
      ],
    },
  },
];

export function getCommandAutomationTemplates() {
  return BUILT_IN_TEMPLATES.map((t) => ({
    id: t.id,
    category: t.category ?? "other",
    categoryKey: TEMPLATE_CATEGORIES.find((c) => c.id === (t.category ?? "other"))?.nameKey ?? "cmdauto.tplCat.other",
    nameKey: t.nameKey,
    descKey: t.descKey,
  }));
}

export function getCommandAutomationTemplate(templateId) {
  const tpl = BUILT_IN_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) return null;
  const payload = JSON.parse(JSON.stringify(tpl.payload ?? {}));
  const groups = Array.isArray(payload.groups) ? payload.groups : [];
  const jobs = Array.isArray(payload.jobs) ? payload.jobs : [];
  const presets = Array.isArray(payload.presets) ? payload.presets : [];
  return {
    id: tpl.id,
    category: tpl.category ?? "other",
    categoryKey: TEMPLATE_CATEGORIES.find((c) => c.id === (tpl.category ?? "other"))?.nameKey ?? "cmdauto.tplCat.other",
    nameKey: tpl.nameKey,
    descKey: tpl.descKey,
    summary: {
      groupCount: groups.length,
      jobCount: jobs.length,
      presetCount: presets.length,
      jobNames: jobs.map((j) => safeString(j?.name ?? "", 32)).filter(Boolean).slice(0, 8),
      presetNames: presets.map((p) => safeString(p?.name ?? "", 32)).filter(Boolean).slice(0, 8),
    },
    payload,
  };
}

export function getCommandAutomationTemplateCategories() {
  return TEMPLATE_CATEGORIES.map((c) => ({ ...c }));
}

export function applyCommandTemplate(templateId, options = {}) {
  loadData();
  const tpl = BUILT_IN_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) return { ok: false, reason: "notFound" };
  const actor = safeString(options.actor ?? "admin", 32) || "admin";

  // Deep clone and remap placeholder groupId __g0__ to real id after group creation
  const payload = JSON.parse(JSON.stringify(tpl.payload));
  payload.schemaVersion = CFG.EXPORT_SCHEMA_VERSION ?? 1;
  payload.type = "commandAutomation";

  // Pre-create groups to get IDs for mapping
  const groupIdMap = {};
  const createdGroupIds = [];
  for (let i = 0; i < (payload.groups ?? []).length; i++) {
    const g = payload.groups[i];
    const res = createCommandGroup({ name: g.name, enabled: Boolean(options.groupEnabled ?? g.enabled), createdBy: actor });
    if (res.ok) {
      groupIdMap[`__g${i}__`] = res.group.id;
      createdGroupIds.push(res.group.id);
    }
  }

  for (const j of (payload.jobs ?? [])) {
    if (typeof j.groupId === "string" && groupIdMap[j.groupId]) j.groupId = groupIdMap[j.groupId];
    else j.groupId = null;
  }

  const importRes = importCommandAutomation({ ...payload, groups: [] }, { mode: "merge", actor }); // groups already created
  if (!importRes.ok) {
    // rollback groups
    for (const gid of createdGroupIds) removeCommandGroup(gid);
    return importRes;
  }

  return { ok: true, templateId, groupIds: createdGroupIds, import: importRes };
}

const BOSS_TYPE_IDS = new Set([
  "minecraft:ender_dragon",
  "minecraft:wither",
  "minecraft:warden",
  "minecraft:elder_guardian",
]);

onWorldLoad(() => {
  if (!ADMIN_FEATURES_ENABLED) return;
  loadData();
  rehydrateCommandAutomation();
  console.warn("[CommandAutomation] initialized");
});

subscribeSafe(["playerSpawn"], (event) => {
  try {
    if (!ADMIN_FEATURES_ENABLED) return;
    if (!event?.initialSpawn) return;
    const player = event.player;
    if (!player?.isValid) return;
    triggerCommandAutomationEvent("playerJoin", { player, playerName: player.name, eventName: "playerJoin" });
  } catch (error) {
    console.warn("[CommandAutomation] playerJoin trigger error:", error);
  }
});

subscribeSafe(["entityDie"], (event) => {
  try {
    if (!ADMIN_FEATURES_ENABLED) return;
    const dead = event?.deadEntity;
    if (!dead?.isValid) return;
    if (!BOSS_TYPE_IDS.has(dead.typeId)) return;
    const killer = event?.damageSource?.damagingEntity;
    const player = killer?.typeId === "minecraft:player" ? killer : null;
    triggerCommandAutomationEvent("bossKill", {
      player: player?.isValid ? player : undefined,
      playerName: player?.isValid ? player.name : undefined,
      eventName: "bossKill",
    });
  } catch (error) {
    console.warn("[CommandAutomation] bossKill trigger error:", error);
  }
});
