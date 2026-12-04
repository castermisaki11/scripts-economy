// =========================
// inboxUi.js
// UI Inbox รางวัลผู้เล่น
// =========================

import { createListMenu } from "../framework/UIFramework";
import { NavigationManager } from "../framework/NavigationManager";
import { t } from "../locale/index";
import { showSuccess, showError } from "../../core/messageUtils";
import { getInboxItems, claimInboxReward, claimAllInboxRewards, clearClaimedInbox } from "../../systems/inboxSystem";

function rewardLabel(entry) {
  if (entry.type === "money") return t("inbox.rewardMoney", { amount: Number(entry.amount ?? 0).toLocaleString() });
  if (entry.type === "exp") return t("inbox.rewardExp", { amount: Number(entry.amount ?? 0).toLocaleString() });
  if (entry.type === "item") return t("inbox.rewardItem", { item: entry.itemTypeId ?? "item", amount: entry.amount ?? 1 });
  return t("inbox.rewardUnknown");
}

export function openInboxUI(player) {
  if (!player?.isValid) return;
  const items = getInboxItems(player);
  const unclaimed = items.filter((it) => !it.claimed);
  const claimedCount = items.length - unclaimed.length;

  const menuItems = [
    ...(unclaimed.length > 0 ? [{ id: "__claim_all__", labelKey: "inbox.claimAll", icon: "textures/ui/realms_green_check" }] : []),
    ...(claimedCount > 0 ? [{ id: "__clear_claimed__", labelKey: "inbox.clearClaimed", icon: "textures/ui/trash" }] : []),
    ...unclaimed.map((entry) => ({
      id: entry.id,
      labelKey: "inbox.item",
      labelVars: { reward: rewardLabel(entry), reason: entry.reason ?? "-" },
      icon: "textures/items/chest_minecart",
    })),
  ];

  return createListMenu(player, {
    titleKey: "inbox.title",
    bodyKey: "inbox.body",
    bodyVars: { count: unclaimed.length },
    items: menuItems,
    onSelect: (item) => {
      if (item.id === "__claim_all__") {
        const res = claimAllInboxRewards(player);
        if (!res.ok) {
          showError(player, t("inbox.claimFailed"));
        } else {
          showSuccess(player, t("inbox.claimedAll", { count: res.claimed ?? 0 }));
        }
        return openInboxUI(player);
      }
      if (item.id === "__clear_claimed__") {
        clearClaimedInbox(player);
        showSuccess(player, t("inbox.cleared"));
        return openInboxUI(player);
      }
      const res = claimInboxReward(player, item.id);
      if (!res.ok) {
        const key = res.reason === "inventoryFull" ? "inbox.inventoryFull" : "inbox.claimFailed";
        showError(player, t(key));
        return openInboxUI(player);
      }
      showSuccess(player, t("inbox.claimedOne"));
      return openInboxUI(player);
    },
  });
}
