// =========================
// playerProfileUi.js
// หน้าโปรไฟล์ผู้เล่น (สรุปข้อมูลสำคัญ + ทางลัด)
// =========================

import { createListMenu } from "../framework/UIFramework";
import { NavigationManager } from "../framework/NavigationManager";
import { t } from "../locale/index";
import { getMoney } from "../../core/economyUtils";
import { getLevel, getExp, getPoints } from "../../core/statUtils";
import { expToNext } from "../../core/levelUtils";
import { getCurrentJobId } from "../../systems/jobSystem";
import { getJobById } from "../../data/jobs";
import { getAffinityLevels } from "../../systems/affinitySystem";
import { AFFINITY_CONFIG } from "../../config/affinityConfig";
import { openInboxUI } from "./inboxUi";
import { getUnclaimedInboxCount } from "../../systems/inboxSystem";
import { openAchievementsUI } from "../../systems/quests/ui/achievementUi";
import { readQuestData } from "../../systems/quests/storage";
import { QUEST_ACHIEVEMENTS } from "../../data/questAchievements";
import { Database } from "../../database/Database";
import { addMoney } from "../../core/economyUtils";
import { addPlayerExp } from "../../systems/playerLevel";
import { showSuccess, showError } from "../../core/messageUtils";
import { getCurrentMobBounty } from "../../systems/mobBounty";

const SHOWCASE_MILESTONES = [
  { id: "ach_10", count: 10, money: 10000, exp: 200 },
  { id: "ach_20", count: 20, money: 30000, exp: 500 },
  { id: "ach_30", count: 30, money: 80000, exp: 1200 },
  { id: "ach_40", count: 40, money: 150000, exp: 2500 },
];

function safeNum(v, fallback = 0) {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function formatJob(player) {
  try {
    const jobId = getCurrentJobId(player);
    if (!jobId) return t("profile.noJob");
    const job = getJobById(jobId);
    return job?.name ? String(job.name) : String(jobId);
  } catch {
    return t("profile.noJob");
  }
}

function formatAffinity(player) {
  try {
    const levels = getAffinityLevels(player);
    const entries = [];
    for (const [key, cat] of Object.entries(AFFINITY_CONFIG.WEAPON_CATEGORIES ?? {})) {
      entries.push({ name: t(cat.nameKey), level: safeNum(levels?.weapon?.[key], 1) });
    }
    for (const [key, cat] of Object.entries(AFFINITY_CONFIG.ARMOR_CATEGORIES ?? {})) {
      entries.push({ name: t(cat.nameKey), level: safeNum(levels?.armor?.[key], 1) });
    }
    entries.sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
    const top = entries.filter((e) => e.level > 1).slice(0, 3);
    if (top.length === 0) return t("profile.noAffinity");
    return top.map((e) => `${e.name} Lv.${e.level}`).join(" | ");
  } catch {
    return t("profile.noAffinity");
  }
}

function getAchievementShowcase(player) {
  try {
    const data = readQuestData(player);
    const unlocked = Array.isArray(data?.achievements?.unlocked) ? data.achievements.unlocked.length : 0;
    const total = QUEST_ACHIEVEMENTS.length;
    return { unlocked, total };
  } catch {
    return { unlocked: 0, total: QUEST_ACHIEVEMENTS.length };
  }
}

function getClaimedShowcaseMilestones(player) {
  const raw = Database.get(player, "achShowcase:claimed");
  return Array.isArray(raw) ? raw.filter((x) => typeof x === "string") : [];
}

function getNextShowcaseMilestone(player, unlockedCount) {
  const claimed = new Set(getClaimedShowcaseMilestones(player));
  return SHOWCASE_MILESTONES.find((m) => unlockedCount >= m.count && !claimed.has(m.id)) ?? null;
}

function claimNextShowcaseMilestone(player) {
  const { unlocked } = getAchievementShowcase(player);
  const next = getNextShowcaseMilestone(player, unlocked);
  if (!next) return { ok: false, reason: "none" };
  const claimed = getClaimedShowcaseMilestones(player);
  claimed.push(next.id);
  Database.set(player, "achShowcase:claimed", claimed);
  if (next.money > 0) addMoney(player, next.money);
  if (next.exp > 0) addPlayerExp(player, next.exp);
  return { ok: true, milestone: next };
}

export function openPlayerProfileUI(player) {
  if (!player?.isValid) return;

  const money = safeNum(getMoney(player), 0);
  const level = Math.max(1, Math.floor(safeNum(getLevel(player), 1)));
  const exp = Math.max(0, Math.floor(safeNum(getExp(player), 0)));
  const next = Math.max(1, Math.floor(safeNum(expToNext(level), 1)));
  const points = Math.max(0, Math.floor(safeNum(getPoints(player), 0)));
  const job = formatJob(player);
  const affinity = formatAffinity(player);
  const ach = getAchievementShowcase(player);
  const inboxCount = getUnclaimedInboxCount(player);
  const milestone = getNextShowcaseMilestone(player, ach.unlocked);
  const mobBounty = getCurrentMobBounty();

  const items = [
    { id: "inbox", labelKey: "profile.inboxButton", labelVars: { count: inboxCount }, icon: "textures/items/chest_minecart" },
    { id: "achievements", labelKey: "profile.achievementsButton", labelVars: { unlocked: ach.unlocked, total: ach.total }, icon: "textures/ui/icon_book_writable" },
  ];
  if (milestone) {
    items.splice(1, 0, {
      id: "claimMilestone",
      labelKey: "profile.claimMilestoneButton",
      labelVars: { count: milestone.count, money: milestone.money.toLocaleString(), exp: milestone.exp },
      icon: "textures/ui/realms_green_check",
    });
  }

  return createListMenu(player, {
    titleKey: "profile.title",
    bodyKey: "profile.body",
    bodyVars: {
      name: player.name ?? "-",
      level,
      exp,
      next,
      money: money.toLocaleString(),
      points,
      job,
      affinity,
      achUnlocked: ach.unlocked,
      achTotal: ach.total,
      inbox: inboxCount,
      bounty: mobBounty?.enabled ? (mobBounty.typeId ? mobBounty.typeId.replace("minecraft:", "") : "-") : t("profile.bountyOff"),
    },
    items,
    onSelect: (item) => {
      if (item.id === "inbox") {
        NavigationManager.push(player, () => openPlayerProfileUI(player));
        return openInboxUI(player);
      }
      if (item.id === "claimMilestone") {
        const res = claimNextShowcaseMilestone(player);
        if (!res.ok) showError(player, t("profile.milestoneNone"));
        else showSuccess(player, t("profile.milestoneClaimed", { count: res.milestone.count, money: res.milestone.money.toLocaleString(), exp: res.milestone.exp }));
        return openPlayerProfileUI(player);
      }
      if (item.id === "achievements") {
        NavigationManager.push(player, () => openPlayerProfileUI(player));
        return openAchievementsUI(player);
      }
    },
  });
}
