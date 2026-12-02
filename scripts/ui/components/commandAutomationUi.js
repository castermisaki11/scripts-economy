// =========================
// commandAutomationUi.js
// เมนู Admin สำหรับ Command Automation
// ครอบคลุม: Jobs, Presets, Logs, Safety/Blacklist, Run once/repeat/count/duration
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
  getCommandJobRuntimeStatus,
  formatJobStatusLine,
  getCommandAutomationDashboard,
  dryRunCommandJob,
  createCommandPreset,
  updateCommandPreset,
  removeCommandPreset,
  moveCommandPreset,
  runCommandPreset,
  runCommandOnce,
  getCommandLogs,
  clearCommandLogs,
  isCommandBlacklisted,
} from "../../systems/commandAutomation";

const CFG = COMMAND_AUTOMATION_CONFIG;

const CONDITION_LABEL_KEYS = {
  none: "cmdauto.condition.none",
  playersOnlineGte: "cmdauto.condition.playersOnlineGte",
  isNight: "cmdauto.condition.isNight",
  entityCountGt: "cmdauto.condition.entityCountGt",
  itemCountGt: "cmdauto.condition.itemCountGt",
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

function clampNum(value, min, max, fallback) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function reasonToError(player, reason, detail) {
  const key = {
    maxJobs: "cmdauto.error.maxJobs",
    maxPresets: "cmdauto.error.maxPresets",
    notFound: "cmdauto.error.notFound",
    emptyCommand: "cmdauto.error.emptyCommand",
    emptyCommands: "cmdauto.error.emptyCommands",
    emptyName: "cmdauto.error.emptyName",
    blacklisted: "cmdauto.error.blacklisted",
    boundary: "cmdauto.error.boundary",
    failed: "adminui.commandError",
  }[reason] ?? "cmdauto.error.generic";
  showError(player, t(key, { detail: detail ?? "" }));
}

export class CommandAutomationUI {
  showMainMenu(player) {
    if (!player?.isValid) return;

    const items = [
      { id: "dashboard", labelKey: "cmdauto.dashboardButton", icon: "textures/items/compass_item" },
      { id: "jobs", labelKey: "cmdauto.jobsButton", icon: "textures/items/repeater" },
      { id: "presets", labelKey: "cmdauto.presetsButton", icon: "textures/items/book_normal" },
      { id: "runOnce", labelKey: "cmdauto.runOnceButton", icon: "textures/items/paper" },
      { id: "logs", labelKey: "cmdauto.logsButton", icon: "textures/items/map_filled" },
      { id: "safety", labelKey: "cmdauto.safetyButton", icon: "textures/ui/lock_color" },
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
        if (item.id === "jobs") {
          NavigationManager.push(player, () => this.showMainMenu(player));
          return this.showJobsMenu(player);
        }
        if (item.id === "presets") {
          NavigationManager.push(player, () => this.showMainMenu(player));
          return this.showPresetsMenu(player);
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
      },
    });
  }

  showDashboard(player) {
    if (!player?.isValid) return;
    const dash = getCommandAutomationDashboard();
    const items = dash.jobs.map(job => {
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
    });

    return createListMenu(player, {
      titleKey: "cmdauto.dashboardTitle",
      bodyKey: "cmdauto.dashboardBody",
      bodyVars: { total: dash.total, running: dash.running, waiting: dash.waiting, failed: dash.failed, disabled: dash.disabled },
      items,
      onSelect: (item) => {
        NavigationManager.push(player, () => this.showDashboard(player));
        return this.showJobDetail(player, item.id);
      },
    });
  }

  showJobsMenu(player) {
    if (!player?.isValid) return;
    const { jobs } = getCommandAutomationState();
    const items = [
      { id: "__add__", labelKey: "cmdauto.jobAddButton", icon: ICONS.save },
      ...jobs.map(job => {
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
      bodyVars: { count: jobs.length, max: CFG.MAX_JOBS },
      items,
      onSelect: (item) => {
        if (item.id === "__add__") {
          NavigationManager.push(player, () => this.showJobsMenu(player));
          return this.showJobEditor(player, null);
        }
        const job = jobs.find(j => j.id === item.id);
        if (!job) {
          showError(player, t("cmdauto.error.notFound"));
          return this.showJobsMenu(player);
        }
        NavigationManager.push(player, () => this.showJobsMenu(player));
        return this.showJobDetail(player, job.id);
      },
    });
  }

  showJobDetail(player, jobId) {
    if (!player?.isValid) return;
    const { jobs } = getCommandAutomationState();
    const job = jobs.find(j => j.id === jobId);
    if (!job) {
      showError(player, t("cmdauto.error.notFound"));
      return NavigationManager.back(player);
    }

    const runtime = getCommandJobRuntimeStatus(job.id);
    const items = [
      { id: "toggle", labelKey: job.enabled ? "cmdauto.jobDisable" : "cmdauto.jobEnable", icon: job.enabled ? "textures/ui/cancel" : "textures/ui/realms_green_check" },
      { id: "runNow", labelKey: "cmdauto.jobRunNow", icon: "textures/items/paper" },
      { id: "dryRun", labelKey: "cmdauto.jobDryRun", icon: "textures/items/spyglass" },
      { id: "edit", labelKey: "cmdauto.jobEdit", icon: "textures/ui/icon_setting" },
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
          const res = runCommandOnce(job.command, player.name, "job-manual", { eventName: "manual" });
          if (res.ok) showSuccess(player, t("adminui.commandSuccess", { cmd: res.command }));
          else reasonToError(player, res.reason, res.detail);
          return this.showJobDetail(player, job.id);
        }
        if (item.id === "dryRun") {
          NavigationManager.push(player, () => this.showJobDetail(player, job.id));
          return this.showJobDryRun(player, job.id);
        }
        if (item.id === "edit") {
          NavigationManager.push(player, () => this.showJobDetail(player, job.id));
          return this.showJobEditor(player, job);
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

    const body = [
      `${t("cmdauto.dryRunFieldTemplate")}: /${res.template}`,
      `${t("cmdauto.dryRunFieldResolved")}: /${res.resolved}`,
      `${t("cmdauto.dryRunFieldBlacklist")}: ${res.blacklisted ? t("cmdauto.logFail") : t("cmdauto.logOk")}${res.blacklistDetail ? ` (${res.blacklistDetail})` : ""}`,
      `${t("cmdauto.dryRunFieldCondition")}: ${res.conditionOk ? t("cmdauto.logOk") : t("cmdauto.logFail")} (${condLabel})`,
      `${t("cmdauto.dryRunFieldTrigger")}: ${triggerLabel} ${res.triggerReady ? "" : `(${res.triggerReason ?? ""})`}`,
      `${t("cmdauto.dryRunFieldEnabled")}: ${res.enabled ? t("ui.toggleOn") : t("ui.toggleOff")}`,
      "",
      res.ok && res.conditionOk ? t("cmdauto.dryRunReady") : t("cmdauto.dryRunBlocked"),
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
          const runRes = runCommandOnce(job.command, player.name, "job-dryrun-run", { player, playerName: player.name, eventName: "manual" });
          if (runRes.ok) showSuccess(player, t("adminui.commandSuccess", { cmd: runRes.command }));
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
        { type: "toggle", labelKey: "cmdauto.jobEnabledLabel", defaultValue: job.enabled !== false },
      ],
      onCancel: () => NavigationManager.back(player),
      onSubmit: ([name, command, triggerIdx, eventIdx, cooldown, interval, modeIdx, countLimit, durationSeconds, condIdx, condValue, enabled]) => {
        const payload = {
          name: String(name ?? "").trim(),
          command: String(command ?? "").trim(),
          intervalTicks: Number(interval),
          mode: modeFromIndex(modeIdx),
          countLimit: Number(countLimit),
          durationSeconds: Number(durationSeconds),
          condition: { type: conditionTypeFromIndex(condIdx), value: Number(condValue) },
          trigger: { type: triggerFromIndex(triggerIdx), event: eventFromIndex(eventIdx), cooldownSeconds: Number(cooldown) },
          enabled: Boolean(enabled),
          createdBy: player.name,
          resetRuntime: !isEdit || Boolean(enabled),
        };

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
