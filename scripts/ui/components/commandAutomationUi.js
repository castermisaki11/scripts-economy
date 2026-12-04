// =========================
// commandAutomationUi.js
// เมนู Admin สำหรับ Command Automation
// ครอบคลุม: Dashboard, Groups, Jobs+Steps, Presets, Logs, Safety/Blacklist
// =========================

import { createListMenu, createAmountPrompt, createModalPrompt } from "../framework/UIFramework";
import { NavigationManager } from "../framework/NavigationManager";
import { t } from "../locale/index";
import { showSuccess, showError } from "../../core/messageUtils";
import { showConfirm } from "../../core/confirmDialog";
import { ICONS } from "../../config/uiConfig";
import { COMMAND_AUTOMATION_CONFIG } from "../../config/commandAutomationConfig";
import {
  getCommandAutomationState,
  createCommandJob,
  updateCommandJob,
  removeCommandJob,
  setCommandJobEnabled,
  resetCommandJobStats,
  duplicateCommandJob,
  getCommandJobRuntimeStatus,
  formatJobStatusLine,
  getCommandAutomationDashboard,
  dryRunCommandJob,
  createCommandPreset,
  updateCommandPreset,
  removeCommandPreset,
  duplicateCommandPreset,
  moveCommandPreset,
  runCommandPreset,
  runCommandOnce,
  runCommandJobNow,
  getCommandLogs,
  clearCommandLogs,
  isCommandBlacklisted,
  createCommandGroup,
  updateCommandGroup,
  removeCommandGroup,
  setCommandGroupEnabled,
  getCommandAutomationTemplates,
  getCommandAutomationTemplate,
  getCommandAutomationTemplateCategories,
  applyCommandTemplate,
} from "../../systems/commandAutomation";

const CFG = COMMAND_AUTOMATION_CONFIG;

const CONDITION_LABEL_KEYS = {
  none: "cmdauto.condition.none",
  playersOnlineGte: "cmdauto.condition.playersOnlineGte",
  isNight: "cmdauto.condition.isNight",
  entityCountGt: "cmdauto.condition.entityCountGt",
  itemCountGt: "cmdauto.condition.itemCountGt",
  xpOrbCountGt: "cmdauto.condition.xpOrbCountGt",
};

const MODE_LABEL_KEYS = {
  forever: "cmdauto.mode.forever",
  count: "cmdauto.mode.count",
  duration: "cmdauto.mode.duration",
};

const TRIGGER_LABEL_KEYS = {
  interval: "cmdauto.trigger.interval",
  event: "cmdauto.trigger.event",
};

const EVENT_LABEL_KEYS = {
  playerJoin: "cmdauto.event.playerJoin",
  playerLevelUp: "cmdauto.event.playerLevelUp",
  questComplete: "cmdauto.event.questComplete",
  bossKill: "cmdauto.event.bossKill",
};

const SCOPE_LABEL_KEYS = {
  global: "cmdauto.scope.global",
  dimension: "cmdauto.scope.dimension",
  radius: "cmdauto.scope.radius",
  playerTag: "cmdauto.scope.playerTag",
};

function conditionTypeFromIndex(index) {
  return CFG.CONDITION_TYPES[Math.max(0, Math.min(CFG.CONDITION_TYPES.length - 1, Math.floor(Number(index) || 0)))] ?? "none";
}

function modeFromIndex(index) {
  return CFG.MODE_TYPES[Math.max(0, Math.min(CFG.MODE_TYPES.length - 1, Math.floor(Number(index) || 0)))] ?? "forever";
}

function triggerFromIndex(index) {
  return CFG.TRIGGER_TYPES[Math.max(0, Math.min(CFG.TRIGGER_TYPES.length - 1, Math.floor(Number(index) || 0)))] ?? "interval";
}

function eventFromIndex(index) {
  return CFG.EVENT_TYPES[Math.max(0, Math.min(CFG.EVENT_TYPES.length - 1, Math.floor(Number(index) || 0)))] ?? "playerJoin";
}

function conditionIndex(type) {
  const idx = CFG.CONDITION_TYPES.indexOf(type);
  return idx >= 0 ? idx : 0;
}

function modeIndex(mode) {
  const idx = CFG.MODE_TYPES.indexOf(mode);
  return idx >= 0 ? idx : 0;
}

function triggerIndex(type) {
  const idx = CFG.TRIGGER_TYPES.indexOf(type);
  return idx >= 0 ? idx : 0;
}

function eventIndex(event) {
  const idx = CFG.EVENT_TYPES.indexOf(event);
  return idx >= 0 ? idx : 0;
}

function scopeTypeFromIndex(index) {
  const arr = CFG.SCOPE_TYPES ?? ["global"];
  return arr[Math.max(0, Math.min(arr.length - 1, Math.floor(Number(index) || 0)))] ?? "global";
}

function scopeIndex(type) {
  const arr = CFG.SCOPE_TYPES ?? ["global"];
  const idx = arr.indexOf(type);
  return idx >= 0 ? idx : 0;
}

function dimensionFromIndex(index) {
  const arr = CFG.DIMENSION_IDS ?? ["minecraft:overworld"];
  return arr[Math.max(0, Math.min(arr.length - 1, Math.floor(Number(index) || 0)))] ?? "minecraft:overworld";
}

function dimensionIndex(dim) {
  const arr = CFG.DIMENSION_IDS ?? ["minecraft:overworld"];
  const idx = arr.indexOf(dim);
  return idx >= 0 ? idx : 0;
}

function clampNum(value, min, max, fallback) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function reasonToError(player, reason, detail) {
  const key = {
    maxJobs: "cmdauto.error.maxJobs",
    maxPresets: "cmdauto.error.maxPresets",
    maxGroups: "cmdauto.error.maxGroups",
    maxSteps: "cmdauto.error.maxSteps",
    minSteps: "cmdauto.error.minSteps",
    notFound: "cmdauto.error.notFound",
    emptyCommand: "cmdauto.error.emptyCommand",
    emptyCommands: "cmdauto.error.emptyCommands",
    emptyName: "cmdauto.error.emptyName",
    blacklisted: "cmdauto.error.blacklisted",
    boundary: "cmdauto.error.boundary",
    invalidPayload: "cmdauto.error.invalidPayload",
    invalidType: "cmdauto.error.invalidType",
    unsupportedSchema: "cmdauto.error.unsupportedSchema",
    importTooLarge: "cmdauto.error.importTooLarge",
    missingTag: "cmdauto.error.missingTag",
    scopeNotMet: "cmdauto.error.scopeNotMet",
    noTarget: "cmdauto.error.noTarget",
    invalidDimension: "cmdauto.error.invalidDimension",
    failed: "adminui.commandError",
  }[reason] ?? "cmdauto.error.generic";
  showError(player, t(key, { detail: detail ?? "" }));
}

export class CommandAutomationUI {
  showMainMenu(player) {
    if (!player?.isValid) return;

    const items = [
      { id: "dashboard", labelKey: "cmdauto.dashboardButton", icon: "textures/items/compass_item" },
      { id: "groups", labelKey: "cmdauto.groupsButton", icon: "textures/items/name_tag" },
      { id: "jobs", labelKey: "cmdauto.jobsButton", icon: "textures/items/repeater" },
      { id: "presets", labelKey: "cmdauto.presetsButton", icon: "textures/items/book_normal" },
      { id: "templates", labelKey: "cmdauto.templatesButton", icon: "textures/items/book_writable" },
      { id: "runOnce", labelKey: "cmdauto.runOnceButton", icon: "textures/items/paper" },
      { id: "logs", labelKey: "cmdauto.logsButton", icon: "textures/items/map_filled" },
      { id: "safety", labelKey: "cmdauto.safetyButton", icon: "textures/ui/lock_color" },
      { id: "help", labelKey: "cmdauto.helpButton", icon: "textures/items/book_enchanted" },
    ];

    return createListMenu(player, {
      titleKey: "cmdauto.mainTitle",
      bodyKey: "cmdauto.mainBody",
      items,
      onSelect: (item) => {
        if (item.id === "dashboard") {
          NavigationManager.push(player, () => this.showMainMenu(player));
          return this.showDashboard(player);
        }
        if (item.id === "groups") {
          NavigationManager.push(player, () => this.showMainMenu(player));
          return this.showGroupsMenu(player);
        }
        if (item.id === "jobs") {
          NavigationManager.push(player, () => this.showMainMenu(player));
          return this.showJobsMenu(player);
        }
        if (item.id === "presets") {
          NavigationManager.push(player, () => this.showMainMenu(player));
          return this.showPresetsMenu(player);
        }
        if (item.id === "templates") {
          NavigationManager.push(player, () => this.showMainMenu(player));
          return this.showTemplatesMenu(player);
        }
        if (item.id === "runOnce") {
          return this.showRunOnceUI(player);
        }
        if (item.id === "logs") {
          NavigationManager.push(player, () => this.showMainMenu(player));
          return this.showLogsMenu(player);
        }
        if (item.id === "safety") {
          NavigationManager.push(player, () => this.showMainMenu(player));
          return this.showSafetyMenu(player);
        }
        if (item.id === "help") {
          NavigationManager.push(player, () => this.showMainMenu(player));
          return this.showHelpMenu(player);
        }
      },
    });
  }

  showDashboard(player, filter = "all") {
    if (!player?.isValid) return;
    const dash = getCommandAutomationDashboard();
    const filterKeys = ["all", "running", "waiting", "failed", "disabled"];
    const current = filterKeys.includes(filter) ? filter : "all";
    const filtered = dash.jobs.filter((job) => {
      if (current === "all") return true;
      if (current === "disabled") return job.state === "disabled" || job.state === "groupDisabled";
      return job.state === current;
    });

    const items = [
      ...filterKeys.map((key) => ({
        id: `__filter__:${key}`,
        labelKey: "cmdauto.dashboardFilterItem",
        labelVars: {
          name: t(`cmdauto.dashboardFilter.${key}`),
          selected: current === key ? "§a●" : "§8○",
        },
        icon: current === key ? "textures/ui/realms_green_check" : "textures/ui/circle",
      })),
      ...filtered.map((job) => {
        const icon = job.state === "running" ? "textures/ui/realms_green_check"
          : job.state === "waiting" ? "textures/items/clock_item"
          : job.state === "failed" ? "textures/ui/cancel"
          : "textures/blocks/barrier";
        const triggerLabel = job.trigger?.type === "event"
          ? t(EVENT_LABEL_KEYS[job.trigger.event] ?? "cmdauto.event.playerJoin")
          : t("cmdauto.trigger.interval");
        return {
          id: job.id,
          labelKey: "cmdauto.dashboardItem",
          labelVars: { name: job.name, state: t(`cmdauto.state.${job.state}`), trigger: triggerLabel },
          icon,
        };
      }),
    ];

    return createListMenu(player, {
      titleKey: "cmdauto.dashboardTitle",
      bodyKey: "cmdauto.dashboardBody",
      bodyVars: {
        total: dash.total,
        running: dash.running,
        waiting: dash.waiting,
        failed: dash.failed,
        disabled: dash.disabled,
        success: dash.totalSuccess ?? 0,
        fail: dash.totalFail ?? 0,
      },
      items,
      onSelect: (item) => {
        const id = String(item.id);
        if (id.startsWith("__filter__:")) {
          return this.showDashboard(player, id.slice("__filter__:".length));
        }
        NavigationManager.push(player, () => this.showDashboard(player, current));
        return this.showJobDetail(player, id);
      },
    });
  }

  showJobsMenu(player, query = "") {
    if (!player?.isValid) return;
    const { jobs } = getCommandAutomationState();
    const q = String(query ?? "").trim().toLowerCase();
    const filtered = q
      ? jobs.filter((job) => {
          const hay = `${job.name} ${job.command} ${job.groupId ?? ""} ${(job.steps ?? []).map((s) => s.command).join(" ")}`.toLowerCase();
          return hay.includes(q);
        })
      : jobs;
    const items = [
      { id: "__add__", labelKey: "cmdauto.jobAddButton", icon: ICONS.save },
      { id: "__search__", labelKey: "cmdauto.jobSearchButton", icon: "textures/items/spyglass" },
      ...filtered.map((job) => {
        const status = formatJobStatusLine(job);
        return {
          id: job.id,
          labelKey: "cmdauto.jobItem",
          labelVars: { name: job.name, status },
          icon: job.enabled ? "textures/ui/realms_green_check" : "textures/ui/cancel",
        };
      }),
    ];

    return createListMenu(player, {
      titleKey: "cmdauto.jobsTitle",
      bodyKey: "cmdauto.jobsBody",
      bodyVars: { count: filtered.length, max: CFG.MAX_JOBS, query: q || "-" },
      items,
      onSelect: (item) => {
        if (item.id === "__add__") {
          NavigationManager.push(player, () => this.showJobsMenu(player, q));
          return this.showJobEditor(player, null);
        }
        if (item.id === "__search__") {
          NavigationManager.push(player, () => this.showJobsMenu(player, q));
          return this.showJobSearch(player, q);
        }
        const job = jobs.find((j) => j.id === item.id);
        if (!job) {
          showError(player, t("cmdauto.error.notFound"));
          return this.showJobsMenu(player, q);
        }
        NavigationManager.push(player, () => this.showJobsMenu(player, q));
        return this.showJobDetail(player, job.id);
      },
    });
  }

  showJobSearch(player, current = "") {
    if (!player?.isValid) return;
    return createModalPrompt(player, {
      titleKey: "cmdauto.jobSearchTitle",
      fields: [
        { type: "textField", labelKey: "cmdauto.jobSearchLabel", placeholder: t("cmdauto.jobSearchPlaceholder"), defaultValue: current ?? "" },
      ],
      onCancel: () => NavigationManager.back(player),
      onSubmit: ([q]) => {
        NavigationManager.back(player);
        return this.showJobsMenu(player, String(q ?? ""));
      },
    });
  }

  showJobDetail(player, jobId) {
    if (!player?.isValid) return;
    const { jobs, groups } = getCommandAutomationState();
    const job = jobs.find(j => j.id === jobId);
    if (!job) {
      showError(player, t("cmdauto.error.notFound"));
      return NavigationManager.back(player);
    }

    const runtime = getCommandJobRuntimeStatus(job.id);
    const stepCount = Array.isArray(job.steps) ? job.steps.length : 1;
    const groupName = job.groupId ? (groups.find(g => g.id === job.groupId)?.name ?? job.groupId) : t("cmdauto.groupNone");
    const scope = job.scope ?? { type: "global" };
    const scopeLabel = t(SCOPE_LABEL_KEYS[scope.type] ?? "cmdauto.scope.global");
    const items = [
      { id: "toggle", labelKey: job.enabled ? "cmdauto.jobDisable" : "cmdauto.jobEnable", icon: job.enabled ? "textures/ui/cancel" : "textures/ui/realms_green_check" },
      { id: "runNow", labelKey: "cmdauto.jobRunNow", icon: "textures/items/paper" },
      { id: "dryRun", labelKey: "cmdauto.jobDryRun", icon: "textures/items/spyglass" },
      { id: "steps", labelKey: "cmdauto.jobStepsButton", labelVars: { count: stepCount }, icon: "textures/items/map_filled" },
      { id: "group", labelKey: "cmdauto.jobGroupButton", labelVars: { group: groupName }, icon: "textures/items/name_tag" },
      { id: "scope", labelKey: "cmdauto.jobScopeButton", labelVars: { scope: scopeLabel }, icon: "textures/items/compass_item" },
      { id: "edit", labelKey: "cmdauto.jobEdit", icon: "textures/ui/icon_setting" },
      { id: "duplicate", labelKey: "cmdauto.jobDuplicate", icon: "textures/items/paper" },
      { id: "resetStats", labelKey: "cmdauto.jobResetStats", icon: "textures/ui/refresh" },
      { id: "delete", labelKey: "cmdauto.jobDelete", icon: "textures/ui/trash" },
    ];

    const cond = job.condition ?? { type: "none", value: 0 };
    const condLabel = t(CONDITION_LABEL_KEYS[cond.type] ?? "cmdauto.condition.none");
    const modeLabel = t(MODE_LABEL_KEYS[job.mode] ?? "cmdauto.mode.forever");
    const trig = job.trigger ?? { type: "interval" };
    const triggerLabel = trig.type === "event"
      ? `${t("cmdauto.trigger.event")}: ${t(EVENT_LABEL_KEYS[trig.event] ?? "cmdauto.event.playerJoin")} (${trig.cooldownSeconds ?? 0}s)`
      : t("cmdauto.trigger.interval");
    const lastRun = runtime?.lastRunAt ? `${runtime.lastRunOk ? "OK" : "FAIL"}${runtime.lastRunReason ? ` (${runtime.lastRunReason})` : ""}` : "-";
    const bodyKey = "cmdauto.jobDetailBody";
    const bodyVars = {
      name: job.name,
      cmd: job.command,
      interval: job.intervalTicks,
      trigger: triggerLabel,
      mode: modeLabel,
      runCount: runtime?.runCount ?? 0,
      countLimit: job.countLimit,
      duration: job.durationSeconds,
      cond: condLabel,
      condValue: cond.value ?? 0,
      enabled: job.enabled ? t("ui.toggleOn") : t("ui.toggleOff"),
      lastRun,
      lastCmd: runtime?.lastResolvedCommand || "-",
      group: groupName,
      steps: stepCount,
      scope: scopeLabel,
      scopeDetail: scope.type === "radius" ? `${scope.dimension} ${scope.x},${scope.y},${scope.z} r=${scope.radius}` : (scope.type === "playerTag" ? scope.tag || "-" : (scope.type === "dimension" ? scope.dimension : "-")),
      success: runtime?.successCount ?? job.successCount ?? 0,
      fail: runtime?.failCount ?? job.failCount ?? 0,
      failStreak: runtime?.failStreak ?? job.failStreak ?? 0,
      autoDisable: job.autoDisableOnFailStreak ?? 0,
      notify: job.notifyOnRun ? t("ui.toggleOn") : t("ui.toggleOff"),
    };

    return createListMenu(player, {
      titleKey: "cmdauto.jobDetailTitle",
      bodyKey,
      bodyVars,
      items,
      onSelect: (item) => {
        if (item.id === "toggle") {
          const res = setCommandJobEnabled(job.id, !job.enabled);
          if (!res.ok) reasonToError(player, res.reason, res.detail);
          else showSuccess(player, t(job.enabled ? "cmdauto.jobDisabledMsg" : "cmdauto.jobEnabledMsg", { name: job.name }));
          return this.showJobDetail(player, job.id);
        }
        if (item.id === "runNow") {
          const res = runCommandJobNow(job.id, player.name, { player, playerName: player.name, eventName: "manual" });
          if (res.ok) showSuccess(player, t(res.pending ? "cmdauto.jobRunStarted" : "adminui.commandSuccess", { cmd: res.command ?? job.command }));
          else reasonToError(player, res.reason, res.detail);
          return this.showJobDetail(player, job.id);
        }
        if (item.id === "dryRun") {
          NavigationManager.push(player, () => this.showJobDetail(player, job.id));
          return this.showJobDryRun(player, job.id);
        }
        if (item.id === "steps") {
          NavigationManager.push(player, () => this.showJobDetail(player, job.id));
          return this.showJobStepsMenu(player, job.id);
        }
        if (item.id === "group") {
          NavigationManager.push(player, () => this.showJobDetail(player, job.id));
          return this.showJobGroupPicker(player, job.id);
        }
        if (item.id === "scope") {
          NavigationManager.push(player, () => this.showJobDetail(player, job.id));
          return this.showJobScopeEditor(player, job.id);
        }
        if (item.id === "edit") {
          NavigationManager.push(player, () => this.showJobDetail(player, job.id));
          return this.showJobEditor(player, job);
        }
        if (item.id === "duplicate") {
          const res = duplicateCommandJob(job.id, player.name);
          if (!res.ok) {
            reasonToError(player, res.reason, res.detail);
            return this.showJobDetail(player, job.id);
          }
          showSuccess(player, t("cmdauto.jobDuplicatedMsg", { name: res.job.name }));
          return this.showJobDetail(player, res.job.id);
        }
        if (item.id === "resetStats") {
          return showConfirm({
            player,
            titleKey: "cmdauto.jobResetStatsTitle",
            bodyKey: "cmdauto.jobResetStatsBody",
            bodyVars: { name: job.name },
            onCancel: () => this.showJobDetail(player, job.id),
            onConfirm: () => {
              const res = resetCommandJobStats(job.id);
              if (!res.ok) reasonToError(player, res.reason, res.detail);
              else showSuccess(player, t("cmdauto.jobResetStatsMsg", { name: job.name }));
              return this.showJobDetail(player, job.id);
            },
          });
        }
        if (item.id === "delete") {
          return showConfirm({
            player,
            titleKey: "cmdauto.jobDeleteTitle",
            bodyKey: "cmdauto.jobDeleteBody",
            bodyVars: { name: job.name },
            onCancel: () => this.showJobDetail(player, job.id),
            onConfirm: () => {
              const res = removeCommandJob(job.id);
              if (!res.ok) reasonToError(player, res.reason, res.detail);
              else showSuccess(player, t("cmdauto.jobDeletedMsg", { name: job.name }));
              return NavigationManager.back(player);
            },
          });
        }
      },
    });
  }

  showJobGroupPicker(player, jobId) {
    if (!player?.isValid) return;
    const { jobs, groups } = getCommandAutomationState();
    const job = jobs.find(j => j.id === jobId);
    if (!job) {
      showError(player, t("cmdauto.error.notFound"));
      return NavigationManager.back(player);
    }

    const items = [
      { id: "__none__", labelKey: "cmdauto.groupNone", icon: job.groupId ? "textures/blocks/barrier" : "textures/ui/realms_green_check" },
      ...groups.map(g => ({
        id: g.id,
        labelKey: "cmdauto.groupPickItem",
        labelVars: { name: g.name, state: g.enabled ? t("ui.toggleOn") : t("ui.toggleOff") },
        icon: job.groupId === g.id ? "textures/ui/realms_green_check" : "textures/items/name_tag",
      })),
    ];

    return createListMenu(player, {
      titleKey: "cmdauto.jobGroupPickTitle",
      bodyKey: "cmdauto.jobGroupPickBody",
      bodyVars: { name: job.name },
      items,
      onSelect: (item) => {
        const groupId = item.id === "__none__" ? null : String(item.id);
        const res = updateCommandJob(job.id, { groupId, resetRuntime: false });
        if (!res.ok) reasonToError(player, res.reason, res.detail);
        else showSuccess(player, t("cmdauto.jobGroupSetMsg", { name: job.name }));
        return NavigationManager.back(player);
      },
    });
  }

  showJobScopeEditor(player, jobId) {
    if (!player?.isValid) return;
    const { jobs } = getCommandAutomationState();
    const job = jobs.find(j => j.id === jobId);
    if (!job) {
      showError(player, t("cmdauto.error.notFound"));
      return NavigationManager.back(player);
    }

    const scope = job.scope ?? { type: "global" };
    const dimIds = CFG.DIMENSION_IDS ?? ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];
    const dimLabels = dimIds.map(id => id.replace("minecraft:", ""));

    return createModalPrompt(player, {
      titleKey: "cmdauto.scopeEditTitle",
      fields: [
        { type: "dropdown", labelKey: "cmdauto.scopeTypeLabel", optionKeys: (CFG.SCOPE_TYPES ?? ["global"]).map(tk => SCOPE_LABEL_KEYS[tk] ?? "cmdauto.scope.global"), defaultIndex: scopeIndex(scope.type) },
        { type: "dropdown", labelKey: "cmdauto.scopeDimensionLabel", optionKeys: dimLabels, defaultIndex: dimensionIndex(scope.dimension) },
        { type: "textField", labelKey: "cmdauto.scopeXLabel", placeholder: "0", defaultValue: String(scope.x ?? 0) },
        { type: "textField", labelKey: "cmdauto.scopeYLabel", placeholder: "0", defaultValue: String(scope.y ?? 0) },
        { type: "textField", labelKey: "cmdauto.scopeZLabel", placeholder: "0", defaultValue: String(scope.z ?? 0) },
        { type: "slider", labelKey: "cmdauto.scopeRadiusLabel", min: 1, max: CFG.MAX_RADIUS ?? 256, step: 1, defaultValue: clampNum(scope.radius, 1, CFG.MAX_RADIUS ?? 256, CFG.DEFAULT_RADIUS ?? 32) },
        { type: "textField", labelKey: "cmdauto.scopeTagLabel", placeholder: t("cmdauto.scopeTagPlaceholder"), defaultValue: String(scope.tag ?? "") },
      ],
      onCancel: () => NavigationManager.back(player),
      onSubmit: ([typeIdx, dimIdx, x, y, z, radius, tag]) => {
        const nextScope = {
          type: scopeTypeFromIndex(typeIdx),
          dimension: dimensionFromIndex(dimIdx),
          x: Math.floor(Number(x) || 0),
          y: Math.floor(Number(y) || 0),
          z: Math.floor(Number(z) || 0),
          radius: clampNum(radius, 1, CFG.MAX_RADIUS ?? 256, CFG.DEFAULT_RADIUS ?? 32),
          tag: String(tag ?? "").trim().slice(0, 32),
        };

        if (nextScope.type === "playerTag" && !nextScope.tag) {
          showError(player, t("cmdauto.error.missingTag"));
          return this.showJobScopeEditor(player, jobId);
        }

        const res = updateCommandJob(jobId, { scope: nextScope, resetRuntime: false });
        if (!res.ok) {
          reasonToError(player, res.reason, res.detail);
          return this.showJobScopeEditor(player, jobId);
        }
        showSuccess(player, t("cmdauto.scopeUpdatedMsg"));
        return NavigationManager.back(player);
      },
    });
  }

  showJobStepsMenu(player, jobId) {
    if (!player?.isValid) return;
    const { jobs } = getCommandAutomationState();
    const job = jobs.find(j => j.id === jobId);
    if (!job) {
      showError(player, t("cmdauto.error.notFound"));
      return NavigationManager.back(player);
    }
    const steps = Array.isArray(job.steps) && job.steps.length > 0 ? job.steps : [{ command: job.command, delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }];
    const items = [
      { id: "__add__", labelKey: "cmdauto.stepAddButton", icon: ICONS.save },
      ...steps.map((step, idx) => {
        const cond = step.condition?.type && step.condition.type !== "none"
          ? t(CONDITION_LABEL_KEYS[step.condition.type] ?? "cmdauto.condition.none")
          : t("cmdauto.condition.none");
        return {
          id: `step:${idx}`,
          labelKey: "cmdauto.stepItem",
          labelVars: { index: idx + 1, cmd: String(step.command ?? "").slice(0, 28), delay: step.delayTicks ?? 0, cond },
          icon: "textures/items/paper",
        };
      }),
    ];

    return createListMenu(player, {
      titleKey: "cmdauto.stepsTitle",
      bodyKey: "cmdauto.stepsBody",
      bodyVars: { name: job.name, count: steps.length, max: CFG.MAX_STEPS ?? 5 },
      items,
      onSelect: (item) => {
        if (item.id === "__add__") {
          if (steps.length >= (CFG.MAX_STEPS ?? 5)) {
            showError(player, t("cmdauto.error.maxSteps"));
            return this.showJobStepsMenu(player, job.id);
          }
          NavigationManager.push(player, () => this.showJobStepsMenu(player, job.id));
          return this.showJobStepEditor(player, job.id, null);
        }
        if (String(item.id).startsWith("step:")) {
          const idx = Number(String(item.id).slice(5));
          NavigationManager.push(player, () => this.showJobStepsMenu(player, job.id));
          return this.showJobStepDetail(player, job.id, idx);
        }
      },
    });
  }

  showJobStepDetail(player, jobId, index) {
    if (!player?.isValid) return;
    const { jobs } = getCommandAutomationState();
    const job = jobs.find(j => j.id === jobId);
    const steps = Array.isArray(job?.steps) ? job.steps : [];
    const step = steps[index];
    if (!job || !step) {
      showError(player, t("cmdauto.error.notFound"));
      return NavigationManager.back(player);
    }

    const condLabel = t(CONDITION_LABEL_KEYS[step.condition?.type] ?? "cmdauto.condition.none");
    return createListMenu(player, {
      titleKey: "cmdauto.stepDetailTitle",
      bodyKey: "cmdauto.stepDetailBody",
      bodyVars: {
        index: index + 1,
        total: steps.length,
        cmd: step.command ?? "",
        delay: step.delayTicks ?? 0,
        cond: condLabel,
        condValue: step.condition?.value ?? 0,
        stop: step.stopOnFail !== false ? t("ui.toggleOn") : t("ui.toggleOff"),
      },
      items: [
        { id: "edit", labelKey: "cmdauto.jobEdit", icon: "textures/ui/icon_setting" },
        { id: "up", labelKey: "cmdauto.presetMoveUp", icon: ICONS.prevPage },
        { id: "down", labelKey: "cmdauto.presetMoveDown", icon: ICONS.nextPage },
        { id: "delete", labelKey: "cmdauto.jobDelete", icon: "textures/ui/trash" },
      ],
      onSelect: (item) => {
        if (item.id === "edit") {
          return this.showJobStepEditor(player, jobId, index);
        }
        if (item.id === "up" || item.id === "down") {
          const latest = getCommandAutomationState().jobs.find(j => j.id === jobId);
          const arr = Array.isArray(latest?.steps) ? [...latest.steps] : [];
          const target = item.id === "up" ? index - 1 : index + 1;
          if (target < 0 || target >= arr.length) return this.showJobStepDetail(player, jobId, index);
          const [moved] = arr.splice(index, 1);
          arr.splice(target, 0, moved);
          const res = updateCommandJob(jobId, { steps: arr, command: arr[0]?.command ?? "", resetRuntime: false });
          if (!res.ok) reasonToError(player, res.reason, res.detail);
          return this.showJobStepDetail(player, jobId, target);
        }
        if (item.id === "delete") {
          const latest = getCommandAutomationState().jobs.find(j => j.id === jobId);
          const arr = Array.isArray(latest?.steps) ? [...latest.steps] : [];
          if (arr.length <= 1) {
            showError(player, t("cmdauto.error.minSteps"));
            return this.showJobStepDetail(player, jobId, index);
          }
          arr.splice(index, 1);
          const res = updateCommandJob(jobId, { steps: arr, command: arr[0]?.command ?? "", resetRuntime: false });
          if (!res.ok) reasonToError(player, res.reason, res.detail);
          else showSuccess(player, t("cmdauto.stepDeletedMsg"));
          return NavigationManager.back(player);
        }
      },
    });
  }

  showJobStepEditor(player, jobId, stepIndex) {
    if (!player?.isValid) return;
    const { jobs } = getCommandAutomationState();
    const job = jobs.find(j => j.id === jobId);
    if (!job) {
      showError(player, t("cmdauto.error.notFound"));
      return NavigationManager.back(player);
    }
    const steps = Array.isArray(job.steps) ? [...job.steps] : [{ command: job.command, delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true }];
    const isEdit = Number.isInteger(stepIndex) && steps[stepIndex];
    const step = isEdit ? steps[stepIndex] : { command: "", delayTicks: 0, condition: { type: "none", value: 0 }, stopOnFail: true };

    return createModalPrompt(player, {
      titleKey: isEdit ? "cmdauto.stepEditTitle" : "cmdauto.stepAddTitle",
      fields: [
        { type: "textField", labelKey: "cmdauto.stepCommandLabel", placeholder: t("adminui.commandPlaceholder"), defaultValue: step.command ?? "" },
        { type: "slider", labelKey: "cmdauto.stepDelayLabel", min: 0, max: CFG.MAX_STEP_DELAY_TICKS ?? 200, step: 5, defaultValue: clampNum(step.delayTicks, 0, CFG.MAX_STEP_DELAY_TICKS ?? 200, 0) },
        { type: "dropdown", labelKey: "cmdauto.jobConditionLabel", optionKeys: CFG.CONDITION_TYPES.map(c => CONDITION_LABEL_KEYS[c]), defaultIndex: conditionIndex(step.condition?.type) },
        { type: "slider", labelKey: "cmdauto.jobConditionValueLabel", min: 0, max: 500, step: 1, defaultValue: clampNum(step.condition?.value, 0, 500, 0) },
        { type: "toggle", labelKey: "cmdauto.stepStopOnFailLabel", defaultValue: step.stopOnFail !== false },
      ],
      onCancel: () => NavigationManager.back(player),
      onSubmit: ([command, delay, condIdx, condValue, stopOnFail]) => {
        const cmd = String(command ?? "").trim();
        if (!cmd) {
          showError(player, t("cmdauto.error.emptyCommand"));
          return this.showJobStepEditor(player, jobId, stepIndex);
        }
        const blocked = isCommandBlacklisted(cmd);
        if (blocked.blocked) {
          showError(player, t("cmdauto.error.blacklistedDetail", { detail: blocked.reason }));
          return this.showJobStepEditor(player, jobId, stepIndex);
        }

        const nextStep = {
          command: cmd,
          delayTicks: clampNum(delay, 0, CFG.MAX_STEP_DELAY_TICKS ?? 200, 0),
          condition: { type: conditionTypeFromIndex(condIdx), value: clampNum(condValue, 0, 500, 0) },
          stopOnFail: Boolean(stopOnFail),
        };

        const nextSteps = [...steps];
        if (isEdit) nextSteps[stepIndex] = nextStep;
        else nextSteps.push(nextStep);

        const res = updateCommandJob(jobId, { steps: nextSteps, command: nextSteps[0]?.command ?? cmd, resetRuntime: false });
        if (!res.ok) {
          reasonToError(player, res.reason, res.detail);
          return this.showJobStepEditor(player, jobId, stepIndex);
        }
        showSuccess(player, t(isEdit ? "cmdauto.stepUpdatedMsg" : "cmdauto.stepAddedMsg"));
        return NavigationManager.back(player);
      },
    });
  }

  showJobDryRun(player, jobId) {
    if (!player?.isValid) return;
    const res = dryRunCommandJob(jobId, player.name, { player, playerName: player.name, eventName: "dryRun" });
    if (!res || res.reason === "notFound") {
      showError(player, t("cmdauto.error.notFound"));
      return NavigationManager.back(player);
    }

    const condLabel = t(CONDITION_LABEL_KEYS[res.condition?.type] ?? "cmdauto.condition.none");
    const triggerLabel = res.trigger?.type === "event"
      ? `${t("cmdauto.trigger.event")}: ${t(EVENT_LABEL_KEYS[res.trigger.event] ?? "cmdauto.event.playerJoin")}`
      : t("cmdauto.trigger.interval");

    const stepLines = Array.isArray(res.steps) ? res.steps.map(s =>
      `#${s.index} ${s.ok ? "OK" : "BLOCK"} d${s.delayTicks} ${s.stopOnFail ? "STOP" : "CONT"} ${s.conditionOk ? "COND" : "COND!"}\n  /${s.resolved}${s.blacklistDetail ? `\n  ! ${s.blacklistDetail}` : ""}`
    ) : [];

    const scope = res.scope ?? { type: "global" };
    const scopeLabel = t(SCOPE_LABEL_KEYS[scope.type] ?? "cmdauto.scope.global");
    const scopeDetail = scope.type === "radius" ? `${scope.dimension} ${scope.x},${scope.y},${scope.z} r=${scope.radius}` : (scope.type === "playerTag" ? scope.tag || "-" : (scope.type === "dimension" ? scope.dimension : "-"));

    const body = [
      `${t("cmdauto.dryRunFieldTemplate")}: /${res.template}`,
      `${t("cmdauto.dryRunFieldResolved")}: /${res.resolved}`,
      `${t("cmdauto.dryRunFieldBlacklist")}: ${res.blacklisted ? t("cmdauto.logFail") : t("cmdauto.logOk")}${res.blacklistDetail ? ` (${res.blacklistDetail})` : ""}`,
      `${t("cmdauto.dryRunFieldCondition")}: ${res.conditionOk ? t("cmdauto.logOk") : t("cmdauto.logFail")} (${condLabel})`,
      `${t("cmdauto.dryRunFieldScope")}: ${res.scopeOk ? t("cmdauto.logOk") : t("cmdauto.logFail")} (${scopeLabel}${scopeDetail && scopeDetail !== "-" ? ` ${scopeDetail}` : ""})${res.scopeReason ? ` [${res.scopeReason}]` : ""} targets=${res.scopeTargetCount ?? 0}`,
      `${t("cmdauto.dryRunFieldTrigger")}: ${triggerLabel} ${res.triggerReady ? "" : `(${res.triggerReason ?? ""})`}`,
      `${t("cmdauto.dryRunFieldEnabled")}: ${res.enabled ? t("ui.toggleOn") : t("ui.toggleOff")}`,
      "",
      ...(stepLines.length > 0 ? [t("cmdauto.dryRunStepsHeader"), ...stepLines, ""] : []),
      res.ok && res.conditionOk && res.scopeOk ? t("cmdauto.dryRunReady") : t("cmdauto.dryRunBlocked"),
    ].join("\n");

    return createListMenu(player, {
      titleKey: "cmdauto.dryRunTitle",
      bodyKey: "cmdauto.dryRunBody",
      bodyVars: { body },
      items: [
        { id: "run", labelKey: "cmdauto.jobRunNow", icon: "textures/items/paper" },
      ],
      onSelect: (item) => {
        if (item.id === "run") {
          const job = getCommandAutomationState().jobs.find(j => j.id === jobId);
          if (!job) return NavigationManager.back(player);
          const runRes = runCommandJobNow(job.id, player.name, { player, playerName: player.name, eventName: "manual" });
          if (runRes.ok) showSuccess(player, t(runRes.pending ? "cmdauto.jobRunStarted" : "adminui.commandSuccess", { cmd: runRes.command ?? job.command }));
          else reasonToError(player, runRes.reason, runRes.detail);
          return this.showJobDryRun(player, jobId);
        }
      },
    });
  }

  async showJobEditor(player, existingJob) {
    if (!player?.isValid) return;
    const isEdit = !!existingJob;
    const job = existingJob ?? {
      name: "",
      command: "",
      intervalTicks: CFG.DEFAULT_INTERVAL_TICKS,
      mode: "forever",
      countLimit: CFG.DEFAULT_COUNT,
      durationSeconds: CFG.DEFAULT_DURATION_SECONDS,
      condition: { type: "none", value: 0 },
      trigger: { type: "interval", event: "playerJoin", cooldownSeconds: CFG.DEFAULT_EVENT_COOLDOWN_SECONDS },
      autoDisableOnFailStreak: CFG.DEFAULT_AUTO_DISABLE_FAIL_STREAK ?? 0,
      notifyOnRun: CFG.EVENT_NOTIFY_DEFAULT ?? false,
      enabled: true,
    };

    try {
      return await createModalPrompt(player, {
      titleKey: isEdit ? "cmdauto.jobEditTitle" : "cmdauto.jobCreateTitle",
      fields: [
        { type: "textField", labelKey: "cmdauto.jobNameLabel", placeholder: t("cmdauto.jobNamePlaceholder"), defaultValue: job.name ?? "" },
        { type: "textField", labelKey: "cmdauto.jobCommandLabel", placeholder: t("adminui.commandPlaceholder"), defaultValue: job.command ?? "" },
        { type: "dropdown", labelKey: "cmdauto.jobTriggerLabel", optionKeys: CFG.TRIGGER_TYPES.map(tg => TRIGGER_LABEL_KEYS[tg]), defaultIndex: triggerIndex(job.trigger?.type) },
        { type: "dropdown", labelKey: "cmdauto.jobEventLabel", optionKeys: CFG.EVENT_TYPES.map(ev => EVENT_LABEL_KEYS[ev]), defaultIndex: eventIndex(job.trigger?.event) },
        { type: "slider", labelKey: "cmdauto.jobEventCooldownLabel", min: 0, max: CFG.MAX_EVENT_COOLDOWN_SECONDS, step: 5, defaultValue: clampNum(job.trigger?.cooldownSeconds, 0, CFG.MAX_EVENT_COOLDOWN_SECONDS, CFG.DEFAULT_EVENT_COOLDOWN_SECONDS) },
        { type: "slider", labelKey: "cmdauto.jobIntervalLabel", min: CFG.MIN_INTERVAL_TICKS, max: CFG.MAX_INTERVAL_TICKS, step: 10, defaultValue: clampNum(job.intervalTicks, CFG.MIN_INTERVAL_TICKS, CFG.MAX_INTERVAL_TICKS, CFG.DEFAULT_INTERVAL_TICKS) },
        { type: "dropdown", labelKey: "cmdauto.jobModeLabel", optionKeys: CFG.MODE_TYPES.map(m => MODE_LABEL_KEYS[m]), defaultIndex: modeIndex(job.mode) },
        { type: "slider", labelKey: "cmdauto.jobCountLimitLabel", min: 1, max: CFG.MAX_COUNT, step: 1, defaultValue: clampNum(job.countLimit, 1, CFG.MAX_COUNT, CFG.DEFAULT_COUNT) },
        { type: "slider", labelKey: "cmdauto.jobDurationLabel", min: 5, max: CFG.MAX_DURATION_SECONDS, step: 5, defaultValue: clampNum(job.durationSeconds, 5, CFG.MAX_DURATION_SECONDS, CFG.DEFAULT_DURATION_SECONDS) },
        { type: "dropdown", labelKey: "cmdauto.jobConditionLabel", optionKeys: CFG.CONDITION_TYPES.map(c => CONDITION_LABEL_KEYS[c]), defaultIndex: conditionIndex(job.condition?.type) },
        { type: "slider", labelKey: "cmdauto.jobConditionValueLabel", min: 0, max: 500, step: 1, defaultValue: clampNum(job.condition?.value, 0, 500, 0) },
        { type: "slider", labelKey: "cmdauto.jobAutoDisableLabel", min: 0, max: CFG.MAX_AUTO_DISABLE_FAIL_STREAK ?? 20, step: 1, defaultValue: clampNum(job.autoDisableOnFailStreak, 0, CFG.MAX_AUTO_DISABLE_FAIL_STREAK ?? 20, 0) },
        { type: "toggle", labelKey: "cmdauto.jobNotifyOnRunLabel", defaultValue: Boolean(job.notifyOnRun) },
        { type: "toggle", labelKey: "cmdauto.jobEnabledLabel", defaultValue: job.enabled !== false },
      ],
      onCancel: () => NavigationManager.back(player),
      onSubmit: ([name, command, triggerIdx, eventIdx, cooldown, interval, modeIdx, countLimit, durationSeconds, condIdx, condValue, autoDisableOnFailStreak, notifyOnRun, enabled]) => {
        const payload = {
          name: String(name ?? "").trim(),
          command: String(command ?? "").trim(),
          intervalTicks: Number(interval),
          mode: modeFromIndex(modeIdx),
          countLimit: Number(countLimit),
          durationSeconds: Number(durationSeconds),
          condition: { type: conditionTypeFromIndex(condIdx), value: Number(condValue) },
          trigger: { type: triggerFromIndex(triggerIdx), event: eventFromIndex(eventIdx), cooldownSeconds: Number(cooldown) },
          autoDisableOnFailStreak: Number(autoDisableOnFailStreak),
          notifyOnRun: Boolean(notifyOnRun),
          enabled: Boolean(enabled),
          createdBy: player.name,
          resetRuntime: !isEdit || Boolean(enabled),
        };

        if (isEdit && Array.isArray(existingJob.steps) && existingJob.steps.length > 0) {
          payload.steps = existingJob.steps.map((s, i) => i === 0 ? { ...s, command: payload.command } : { ...s });
        }

        const blocked = isCommandBlacklisted(payload.command);
        if (blocked.blocked) {
          showError(player, t("cmdauto.error.blacklistedDetail", { detail: blocked.reason }));
          return this.showJobEditor(player, existingJob);
        }

        const res = isEdit ? updateCommandJob(existingJob.id, payload) : createCommandJob(payload);
        if (!res.ok) {
          reasonToError(player, res.reason, res.detail);
          return this.showJobEditor(player, existingJob);
        }

        showSuccess(player, t(isEdit ? "cmdauto.jobUpdatedMsg" : "cmdauto.jobCreatedMsg", { name: res.job.name }));
        return NavigationManager.back(player);
      },
    });
    } catch (error) {
      console.warn("[CommandAutomationUI] showJobEditor error:", error);
      showError(player, t("ui.errorOccurred"));
      return NavigationManager.back(player);
    }
  }

  showGroupsMenu(player) {
    if (!player?.isValid) return;
    const { groups, jobs } = getCommandAutomationState();
    const items = [
      { id: "__add__", labelKey: "cmdauto.groupAddButton", icon: ICONS.save },
      ...groups.map(group => {
        const count = jobs.filter(j => j.groupId === group.id).length;
        return {
          id: group.id,
          labelKey: "cmdauto.groupItem",
          labelVars: { name: group.name, count, state: group.enabled ? t("ui.toggleOn") : t("ui.toggleOff") },
          icon: group.enabled ? "textures/ui/realms_green_check" : "textures/ui/cancel",
        };
      }),
    ];

    return createListMenu(player, {
      titleKey: "cmdauto.groupsTitle",
      bodyKey: "cmdauto.groupsBody",
      bodyVars: { count: groups.length, max: CFG.MAX_GROUPS ?? 10 },
      items,
      onSelect: (item) => {
        if (item.id === "__add__") {
          NavigationManager.push(player, () => this.showGroupsMenu(player));
          return this.showGroupEditor(player, null);
        }
        const group = groups.find(g => g.id === item.id);
        if (!group) {
          showError(player, t("cmdauto.error.notFound"));
          return this.showGroupsMenu(player);
        }
        NavigationManager.push(player, () => this.showGroupsMenu(player));
        return this.showGroupDetail(player, group.id);
      },
    });
  }

  showGroupDetail(player, groupId) {
    if (!player?.isValid) return;
    const { groups, jobs } = getCommandAutomationState();
    const group = groups.find(g => g.id === groupId);
    if (!group) {
      showError(player, t("cmdauto.error.notFound"));
      return NavigationManager.back(player);
    }
    const members = jobs.filter(j => j.groupId === group.id);
    const items = [
      { id: "toggle", labelKey: group.enabled ? "cmdauto.groupDisable" : "cmdauto.groupEnable", icon: group.enabled ? "textures/ui/cancel" : "textures/ui/realms_green_check" },
      { id: "edit", labelKey: "cmdauto.groupEdit", icon: "textures/ui/icon_setting" },
      { id: "delete", labelKey: "cmdauto.groupDelete", icon: "textures/ui/trash" },
      ...members.map(job => ({
        id: `job:${job.id}`,
        labelKey: "cmdauto.groupJobItem",
        labelVars: { name: job.name, status: formatJobStatusLine(job) },
        icon: job.enabled ? "textures/items/repeater" : "textures/blocks/barrier",
      })),
    ];

    return createListMenu(player, {
      titleKey: "cmdauto.groupDetailTitle",
      bodyKey: "cmdauto.groupDetailBody",
      bodyVars: { name: group.name, state: group.enabled ? t("ui.toggleOn") : t("ui.toggleOff"), count: members.length },
      items,
      onSelect: (item) => {
        if (item.id === "toggle") {
          const res = setCommandGroupEnabled(group.id, !group.enabled);
          if (!res.ok) reasonToError(player, res.reason, res.detail);
          else showSuccess(player, t(group.enabled ? "cmdauto.groupDisabledMsg" : "cmdauto.groupEnabledMsg", { name: group.name }));
          return this.showGroupDetail(player, group.id);
        }
        if (item.id === "edit") {
          NavigationManager.push(player, () => this.showGroupDetail(player, group.id));
          return this.showGroupEditor(player, group);
        }
        if (item.id === "delete") {
          return showConfirm({
            player,
            titleKey: "cmdauto.groupDeleteTitle",
            bodyKey: "cmdauto.groupDeleteBody",
            bodyVars: { name: group.name },
            onCancel: () => this.showGroupDetail(player, group.id),
            onConfirm: () => {
              const res = removeCommandGroup(group.id);
              if (!res.ok) reasonToError(player, res.reason, res.detail);
              else showSuccess(player, t("cmdauto.groupDeletedMsg", { name: group.name }));
              return NavigationManager.back(player);
            },
          });
        }
        if (String(item.id).startsWith("job:")) {
          const jobId = String(item.id).slice(4);
          NavigationManager.push(player, () => this.showGroupDetail(player, group.id));
          return this.showJobDetail(player, jobId);
        }
      },
    });
  }

  showGroupEditor(player, existingGroup) {
    if (!player?.isValid) return;
    const isEdit = !!existingGroup;
    return createModalPrompt(player, {
      titleKey: isEdit ? "cmdauto.groupEditTitle" : "cmdauto.groupCreateTitle",
      fields: [
        { type: "textField", labelKey: "cmdauto.groupNameLabel", placeholder: t("cmdauto.groupNamePlaceholder"), defaultValue: existingGroup?.name ?? "" },
        { type: "toggle", labelKey: "cmdauto.groupEnabledLabel", defaultValue: existingGroup?.enabled === true },
      ],
      onCancel: () => NavigationManager.back(player),
      onSubmit: ([name, enabled]) => {
        const payload = { name: String(name ?? "").trim(), enabled: Boolean(enabled), createdBy: player.name };
        const res = isEdit ? updateCommandGroup(existingGroup.id, payload) : createCommandGroup(payload);
        if (!res.ok) {
          reasonToError(player, res.reason, res.detail);
          return this.showGroupEditor(player, existingGroup);
        }
        // If creating enabled group or editing, don't auto-toggle jobs here except explicit group toggle button.
        // But if group created as enabled, it has no jobs yet - fine.
        showSuccess(player, t(isEdit ? "cmdauto.groupUpdatedMsg" : "cmdauto.groupCreatedMsg", { name: res.group.name }));
        return NavigationManager.back(player);
      },
    });
  }

  showPresetsMenu(player) {
    if (!player?.isValid) return;
    const { presets } = getCommandAutomationState();
    const items = [
      { id: "__add__", labelKey: "cmdauto.presetAddButton", icon: ICONS.save },
      ...presets.map(preset => ({
        id: preset.id,
        labelKey: "cmdauto.presetItem",
        labelVars: { name: preset.name, count: Array.isArray(preset.commands) ? preset.commands.length : 0 },
        icon: "textures/items/book_normal",
      })),
    ];

    return createListMenu(player, {
      titleKey: "cmdauto.presetsTitle",
      bodyKey: "cmdauto.presetsBody",
      bodyVars: { count: presets.length, max: CFG.MAX_PRESETS },
      items,
      onSelect: (item) => {
        if (item.id === "__add__") {
          NavigationManager.push(player, () => this.showPresetsMenu(player));
          return this.showPresetCreate(player);
        }
        NavigationManager.push(player, () => this.showPresetsMenu(player));
        return this.showPresetDetail(player, item.id);
      },
    });
  }

  showPresetCreate(player) {
    return createModalPrompt(player, {
      titleKey: "cmdauto.presetCreateTitle",
      fields: [
        { type: "textField", labelKey: "cmdauto.presetNameLabel", placeholder: t("cmdauto.presetNamePlaceholder"), defaultValue: "" },
        { type: "toggle", labelKey: "cmdauto.presetConfirmLabel", defaultValue: true },
        { type: "textField", labelKey: "cmdauto.presetFirstCommandLabel", placeholder: t("adminui.commandPlaceholder"), defaultValue: "" },
      ],
      onCancel: () => NavigationManager.back(player),
      onSubmit: ([name, confirmRequired, firstCmd]) => {
        const commands = String(firstCmd ?? "").trim() ? [{ command: String(firstCmd).trim() }] : [];
        const res = createCommandPreset({ name: String(name ?? "").trim(), confirmRequired: Boolean(confirmRequired), commands, createdBy: player.name });
        if (!res.ok) {
          reasonToError(player, res.reason, res.detail);
          return this.showPresetCreate(player);
        }
        showSuccess(player, t("cmdauto.presetCreatedMsg", { name: res.preset.name }));
        return this.showPresetDetail(player, res.preset.id);
      },
    });
  }

  showPresetDetail(player, presetId) {
    if (!player?.isValid) return;
    const { presets } = getCommandAutomationState();
    const preset = presets.find(p => p.id === presetId);
    if (!preset) {
      showError(player, t("cmdauto.error.notFound"));
      return NavigationManager.back(player);
    }

    const items = [
      { id: "run", labelKey: "cmdauto.presetRun", icon: "textures/ui/realms_green_check" },
      { id: "addCmd", labelKey: "cmdauto.presetAddCommand", icon: ICONS.save },
      { id: "edit", labelKey: "cmdauto.presetEdit", icon: "textures/ui/icon_setting" },
      { id: "duplicate", labelKey: "cmdauto.presetDuplicate", icon: "textures/items/paper" },
      { id: "up", labelKey: "cmdauto.presetMoveUp", icon: ICONS.prevPage },
      { id: "down", labelKey: "cmdauto.presetMoveDown", icon: ICONS.nextPage },
      { id: "delete", labelKey: "cmdauto.presetDelete", icon: "textures/ui/trash" },
      ...preset.commands.map((entry, idx) => ({
        id: `cmd:${idx}`,
        labelKey: "cmdauto.presetCommandItem",
        labelVars: { index: idx + 1, cmd: entry.command },
        icon: "textures/items/paper",
      })),
    ];

    return createListMenu(player, {
      titleKey: "cmdauto.presetDetailTitle",
      bodyKey: "cmdauto.presetDetailBody",
      bodyVars: { name: preset.name, count: preset.commands.length, confirm: preset.confirmRequired ? t("ui.toggleOn") : t("ui.toggleOff") },
      items,
      onSelect: (item) => {
        if (item.id === "run") return this.runPresetWithConfirm(player, preset);
        if (item.id === "addCmd") {
          NavigationManager.push(player, () => this.showPresetDetail(player, preset.id));
          return this.showPresetAddCommand(player, preset);
        }
        if (item.id === "edit") {
          NavigationManager.push(player, () => this.showPresetDetail(player, preset.id));
          return this.showPresetEdit(player, preset);
        }
        if (item.id === "duplicate") {
          const res = duplicateCommandPreset(preset.id, player.name);
          if (!res.ok) {
            reasonToError(player, res.reason, res.detail);
            return this.showPresetDetail(player, preset.id);
          }
          showSuccess(player, t("cmdauto.presetDuplicatedMsg", { name: res.preset.name }));
          return this.showPresetDetail(player, res.preset.id);
        }
        if (item.id === "up" || item.id === "down") {
          const res = moveCommandPreset(preset.id, item.id);
          if (!res.ok && res.reason !== "boundary") reasonToError(player, res.reason, res.detail);
          return this.showPresetDetail(player, preset.id);
        }
        if (item.id === "delete") {
          return showConfirm({
            player,
            titleKey: "cmdauto.presetDeleteTitle",
            bodyKey: "cmdauto.presetDeleteBody",
            bodyVars: { name: preset.name },
            onCancel: () => this.showPresetDetail(player, preset.id),
            onConfirm: () => {
              const res = removeCommandPreset(preset.id);
              if (!res.ok) reasonToError(player, res.reason, res.detail);
              else showSuccess(player, t("cmdauto.presetDeletedMsg", { name: preset.name }));
              return NavigationManager.back(player);
            },
          });
        }
        if (String(item.id).startsWith("cmd:")) {
          const idx = Number(String(item.id).slice(4));
          NavigationManager.push(player, () => this.showPresetDetail(player, preset.id));
          return this.showPresetCommandDetail(player, preset.id, idx);
        }
      },
    });
  }

  runPresetWithConfirm(player, preset) {
    const run = () => {
      const res = runCommandPreset(preset.id, player.name);
      if (!res.ok) {
        showError(player, t("cmdauto.presetRunFailed", { name: preset.name }));
      } else {
        showSuccess(player, t("cmdauto.presetRunSuccess", { name: preset.name, count: res.results.length }));
      }
      return this.showPresetDetail(player, preset.id);
    };

    if (!preset.confirmRequired) return run();

    return showConfirm({
      player,
      titleKey: "cmdauto.presetRunConfirmTitle",
      bodyKey: "cmdauto.presetRunConfirmBody",
      bodyVars: { name: preset.name, count: preset.commands.length },
      onCancel: () => this.showPresetDetail(player, preset.id),
      onConfirm: run,
    });
  }

  showPresetEdit(player, preset) {
    return createModalPrompt(player, {
      titleKey: "cmdauto.presetEditTitle",
      fields: [
        { type: "textField", labelKey: "cmdauto.presetNameLabel", placeholder: t("cmdauto.presetNamePlaceholder"), defaultValue: preset.name ?? "" },
        { type: "toggle", labelKey: "cmdauto.presetConfirmLabel", defaultValue: preset.confirmRequired !== false },
      ],
      onCancel: () => NavigationManager.back(player),
      onSubmit: ([name, confirmRequired]) => {
        const res = updateCommandPreset(preset.id, { name: String(name ?? "").trim(), confirmRequired: Boolean(confirmRequired) });
        if (!res.ok) {
          reasonToError(player, res.reason, res.detail);
          return this.showPresetEdit(player, preset);
        }
        showSuccess(player, t("cmdauto.presetUpdatedMsg", { name: res.preset.name }));
        return NavigationManager.back(player);
      },
    });
  }

  showPresetAddCommand(player, preset) {
    return createAmountPrompt(player, {
      titleKey: "cmdauto.presetAddCommandTitle",
      promptKey: "adminui.commandPrompt",
      placeholder: t("adminui.commandPlaceholder"),
      onCancel: () => NavigationManager.back(player),
      onSubmit: (value) => {
        const cmd = String(value ?? "").trim();
        if (!cmd) return NavigationManager.back(player);
        const blocked = isCommandBlacklisted(cmd);
        if (blocked.blocked) {
          showError(player, t("cmdauto.error.blacklistedDetail", { detail: blocked.reason }));
          return this.showPresetAddCommand(player, preset);
        }
        const { presets } = getCommandAutomationState();
        const current = presets.find(p => p.id === preset.id);
        if (!current) {
          showError(player, t("cmdauto.error.notFound"));
          return NavigationManager.back(player);
        }
        const commands = [...current.commands, { command: cmd }];
        const res = updateCommandPreset(preset.id, { commands });
        if (!res.ok) {
          reasonToError(player, res.reason, res.detail);
          return this.showPresetAddCommand(player, preset);
        }
        showSuccess(player, t("cmdauto.presetCommandAdded"));
        return NavigationManager.back(player);
      },
    });
  }

  showPresetCommandDetail(player, presetId, index) {
    const { presets } = getCommandAutomationState();
    const preset = presets.find(p => p.id === presetId);
    if (!preset || !preset.commands[index]) {
      showError(player, t("cmdauto.error.notFound"));
      return NavigationManager.back(player);
    }

    const entry = preset.commands[index];
    return createListMenu(player, {
      titleKey: "cmdauto.presetCommandDetailTitle",
      bodyKey: "cmdauto.presetCommandDetailBody",
      bodyVars: { index: index + 1, cmd: entry.command },
      items: [
        { id: "edit", labelKey: "cmdauto.jobEdit", icon: "textures/ui/icon_setting" },
        { id: "up", labelKey: "cmdauto.presetMoveUp", icon: ICONS.prevPage },
        { id: "down", labelKey: "cmdauto.presetMoveDown", icon: ICONS.nextPage },
        { id: "delete", labelKey: "cmdauto.jobDelete", icon: "textures/ui/trash" },
      ],
      onSelect: (item) => {
        if (item.id === "edit") {
          return createModalPrompt(player, {
            titleKey: "cmdauto.presetEditCommandTitle",
            fields: [
              { type: "textField", labelKey: "adminui.commandPrompt", placeholder: t("adminui.commandPlaceholder"), defaultValue: entry.command },
            ],
            onCancel: () => this.showPresetCommandDetail(player, presetId, index),
            onSubmit: ([value]) => {
              const cmd = String(value ?? "").trim();
              if (!cmd) return this.showPresetCommandDetail(player, presetId, index);
              const blocked = isCommandBlacklisted(cmd);
              if (blocked.blocked) {
                showError(player, t("cmdauto.error.blacklistedDetail", { detail: blocked.reason }));
                return this.showPresetCommandDetail(player, presetId, index);
              }
              const latest = getCommandAutomationState().presets.find(p => p.id === presetId);
              if (!latest) return NavigationManager.back(player);
              const commands = latest.commands.map((c, i) => i === index ? { ...c, command: cmd } : c);
              const res = updateCommandPreset(presetId, { commands });
              if (!res.ok) reasonToError(player, res.reason, res.detail);
              return this.showPresetCommandDetail(player, presetId, index);
            },
          });
        }
        if (item.id === "up" || item.id === "down") {
          const latest = getCommandAutomationState().presets.find(p => p.id === presetId);
          if (!latest) return NavigationManager.back(player);
          const target = item.id === "up" ? index - 1 : index + 1;
          if (target < 0 || target >= latest.commands.length) return this.showPresetCommandDetail(player, presetId, index);
          const commands = [...latest.commands];
          const [moved] = commands.splice(index, 1);
          commands.splice(target, 0, moved);
          const res = updateCommandPreset(presetId, { commands });
          if (!res.ok) reasonToError(player, res.reason, res.detail);
          return this.showPresetCommandDetail(player, presetId, target);
        }
        if (item.id === "delete") {
          const latest = getCommandAutomationState().presets.find(p => p.id === presetId);
          if (!latest) return NavigationManager.back(player);
          const commands = latest.commands.filter((_, i) => i !== index);
          if (commands.length === 0) {
            showError(player, t("cmdauto.error.emptyCommands"));
            return this.showPresetCommandDetail(player, presetId, index);
          }
          const res = updateCommandPreset(presetId, { commands });
          if (!res.ok) reasonToError(player, res.reason, res.detail);
          else showSuccess(player, t("cmdauto.presetCommandRemoved"));
          return NavigationManager.back(player);
        }
      },
    });
  }

  showTemplatesMenu(player) {
    if (!player?.isValid) return;
    const categories = getCommandAutomationTemplateCategories();
    const templates = getCommandAutomationTemplates();
    const countByCat = new Map();
    for (const tpl of templates) {
      const cat = tpl.category ?? "other";
      countByCat.set(cat, (countByCat.get(cat) ?? 0) + 1);
    }

    const items = [
      { id: "__search__", labelKey: "cmdauto.templateSearchButton", icon: "textures/items/spyglass" },
      ...categories.map((cat) => ({
        id: `__cat__:${cat.id}`,
        labelKey: "cmdauto.templateCategoryItem",
        labelVars: { name: `${cat.color ?? ""}${t(cat.nameKey)}§r`, count: countByCat.get(cat.id) ?? 0 },
        icon: cat.icon ?? "textures/items/book_normal",
      })),
    ];

    return createListMenu(player, {
      titleKey: "cmdauto.templatesTitle",
      bodyKey: "cmdauto.templatesBody",
      items,
      onSelect: (item) => {
        const rawId = String(item.id);
        if (rawId === "__search__") {
          NavigationManager.push(player, () => this.showTemplatesMenu(player));
          return this.showTemplateSearch(player);
        }
        if (rawId.startsWith("__cat__:")) {
          const catId = rawId.slice("__cat__:".length);
          NavigationManager.push(player, () => this.showTemplatesMenu(player));
          return this.showTemplateCategoryMenu(player, catId);
        }
        NavigationManager.push(player, () => this.showTemplatesMenu(player));
        return this.showTemplateDetail(player, rawId);
      },
    });
  }

  showTemplateSearch(player) {
    if (!player?.isValid) return;
    return createModalPrompt(player, {
      titleKey: "cmdauto.templateSearchTitle",
      fields: [
        { type: "textField", labelKey: "cmdauto.templateSearchLabel", placeholder: t("cmdauto.templateSearchPlaceholder"), defaultValue: "" },
      ],
      onCancel: () => NavigationManager.back(player),
      onSubmit: ([q]) => {
        const query = String(q ?? "").trim().toLowerCase();
        const templates = getCommandAutomationTemplates().filter((tpl) => {
          if (!query) return true;
          const name = t(tpl.nameKey).toLowerCase();
          const desc = t(tpl.descKey).toLowerCase();
          return name.includes(query) || desc.includes(query) || String(tpl.id).toLowerCase().includes(query);
        });
        return this.showTemplateSearchResults(player, query, templates);
      },
    });
  }

  showTemplateSearchResults(player, query, templates) {
    if (!player?.isValid) return;
    const items = templates.map((tpl) => ({
      id: tpl.id,
      labelKey: "cmdauto.templateItem",
      labelVars: { name: t(tpl.nameKey) },
      icon: "textures/items/book_writable",
    }));
    return createListMenu(player, {
      titleKey: "cmdauto.templateSearchResultsTitle",
      bodyKey: "cmdauto.templateSearchResultsBody",
      bodyVars: { query: query || "-", count: templates.length },
      items,
      onSelect: (item) => {
        NavigationManager.push(player, () => this.showTemplateSearchResults(player, query, templates));
        return this.showTemplateDetail(player, String(item.id));
      },
    });
  }

  showTemplateCategoryMenu(player, categoryId) {
    if (!player?.isValid) return;
    const categories = getCommandAutomationTemplateCategories();
    const cat = categories.find((c) => c.id === categoryId);
    const templates = getCommandAutomationTemplates().filter((tpl) => (tpl.category ?? "other") === categoryId);
    const items = templates.map((tpl) => ({
      id: tpl.id,
      labelKey: "cmdauto.templateItem",
      labelVars: { name: t(tpl.nameKey) },
      icon: "textures/items/book_writable",
    }));

    return createListMenu(player, {
      titleKey: "cmdauto.templateCategoryTitle",
      titleVars: { category: t(cat?.nameKey ?? "cmdauto.tplCat.other") },
      bodyKey: "cmdauto.templateCategoryBody",
      bodyVars: { category: t(cat?.nameKey ?? "cmdauto.tplCat.other"), count: templates.length },
      items,
      onSelect: (item) => {
        NavigationManager.push(player, () => this.showTemplateCategoryMenu(player, categoryId));
        return this.showTemplateDetail(player, String(item.id));
      },
    });
  }

  showTemplateDetail(player, templateId) {
    if (!player?.isValid) return;
    const tpl = getCommandAutomationTemplate(templateId);
    if (!tpl) {
      showError(player, t("cmdauto.error.notFound"));
      return NavigationManager.back(player);
    }
    const summary = tpl.summary ?? { groupCount: 0, jobCount: 0, presetCount: 0, jobNames: [], presetNames: [] };
    const jobsPreview = summary.jobNames.length ? summary.jobNames.join(", ") : "-";
    const presetsPreview = summary.presetNames.length ? summary.presetNames.join(", ") : "-";

    return createListMenu(player, {
      titleKey: "cmdauto.templateDetailTitle",
      bodyKey: "cmdauto.templateDetailBody",
      bodyVars: {
        name: t(tpl.nameKey),
        desc: t(tpl.descKey),
        groups: summary.groupCount,
        jobs: summary.jobCount,
        presets: summary.presetCount,
        jobNames: jobsPreview,
        presetNames: presetsPreview,
      },
      items: [
        { id: "apply", labelKey: "cmdauto.templateApply", icon: "textures/ui/realms_green_check" },
      ],
      onSelect: (item) => {
        if (item.id === "apply") {
          return showConfirm({
            player,
            titleKey: "cmdauto.templateApplyTitle",
            bodyKey: "cmdauto.templateApplyBody",
            bodyVars: { name: t(tpl.nameKey) },
            onCancel: () => this.showTemplateDetail(player, templateId),
            onConfirm: () => {
              const res = applyCommandTemplate(templateId, { actor: player.name, groupEnabled: false });
              if (!res.ok) {
                reasonToError(player, res.reason, res.detail);
                return this.showTemplateDetail(player, templateId);
              }
              showSuccess(player, t("cmdauto.templateApplied", { name: t(tpl.nameKey) }));
              return NavigationManager.back(player);
            },
          });
        }
      },
    });
  }

  showRunOnceUI(player) {
    return createModalPrompt(player, {
      titleKey: "cmdauto.runOnceTitle",
      fields: [
        { type: "textField", labelKey: "adminui.commandPrompt", placeholder: t("adminui.commandPlaceholder"), defaultValue: "" },
      ],
      onCancel: () => NavigationManager.close(player),
      onSubmit: ([value]) => {
        const cmd = String(value ?? "").trim();
        if (!cmd) return NavigationManager.close(player);
        const blocked = isCommandBlacklisted(cmd);
        if (blocked.blocked) {
          showError(player, t("cmdauto.error.blacklistedDetail", { detail: blocked.reason }));
          return NavigationManager.close(player);
        }
        const res = runCommandOnce(cmd, player.name, "manual");
        if (res.ok) showSuccess(player, t("adminui.commandSuccess", { cmd: res.command }));
        else reasonToError(player, res.reason, res.detail);
        return NavigationManager.close(player);
      },
    });
  }

  showLogsMenu(player) {
    if (!player?.isValid) return;
    const logs = getCommandLogs();
    const items = [
      { id: "__clear__", labelKey: "cmdauto.logsClear", icon: "textures/ui/trash" },
      ...logs.slice(0, 50).map((log, idx) => ({
        id: `log:${idx}`,
        labelKey: "cmdauto.logItem",
        labelVars: {
          ok: log.ok ? "OK" : "FAIL",
          cmd: String(log.command ?? "").slice(0, 24),
          time: String(log.time ?? "").slice(11, 19),
        },
        icon: log.ok ? "textures/ui/realms_green_check" : "textures/ui/cancel",
      })),
    ];

    return createListMenu(player, {
      titleKey: "cmdauto.logsTitle",
      bodyKey: "cmdauto.logsBody",
      bodyVars: { count: logs.length, max: CFG.MAX_LOGS },
      items,
      onSelect: (item) => {
        if (item.id === "__clear__") {
          return showConfirm({
            player,
            titleKey: "cmdauto.logsClearTitle",
            bodyKey: "cmdauto.logsClearBody",
            onCancel: () => this.showLogsMenu(player),
            onConfirm: () => {
              clearCommandLogs();
              showSuccess(player, t("cmdauto.logsCleared"));
              return this.showLogsMenu(player);
            },
          });
        }
        if (String(item.id).startsWith("log:")) {
          const idx = Number(String(item.id).slice(4));
          const log = getCommandLogs()[idx];
          if (!log) return this.showLogsMenu(player);
          NavigationManager.push(player, () => this.showLogsMenu(player));
          return this.showLogDetail(player, log);
        }
      },
    });
  }

  showLogDetail(player, log) {
    const body = [
      `${t("cmdauto.logFieldTime")}: ${log.time ?? "-"}`,
      `${t("cmdauto.logFieldActor")}: ${log.actor ?? "-"}`,
      `${t("cmdauto.logFieldType")}: ${log.type ?? "-"}`,
      `${t("cmdauto.logFieldCommand")}: /${log.command ?? "-"}`,
      `${t("cmdauto.logFieldResult")}: ${log.ok ? t("cmdauto.logOk") : t("cmdauto.logFail")}`,
      `${t("cmdauto.logFieldReason")}: ${log.reason ?? "-"}`,
      `${t("cmdauto.logFieldDetail")}: ${log.detail ?? "-"}`,
    ].join("\n");

    return createListMenu(player, {
      titleKey: "cmdauto.logDetailTitle",
      bodyKey: "cmdauto.logDetailBody",
      bodyVars: { body },
      items: [],
    });
  }

  showHelpMenu(player) {
    return createListMenu(player, {
      titleKey: "cmdauto.helpTitle",
      bodyKey: "cmdauto.helpBody",
      items: [],
    });
  }

  showSafetyMenu(player) {
    const blacklist = CFG.BLACKLIST.join(", ");
    return createListMenu(player, {
      titleKey: "cmdauto.safetyTitle",
      bodyKey: "cmdauto.safetyBody",
      bodyVars: { count: CFG.BLACKLIST.length, blacklist, maxLogs: CFG.MAX_LOGS },
      items: [],
    });
  }
}
