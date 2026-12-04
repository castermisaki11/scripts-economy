// =========================
// serverNoticeUi.js
// UI ประกาศ/กติกาเซิร์ฟเวอร์
// - ผู้เล่น: อ่านประกาศ
// - แอดมิน: แก้ไข/ล้างประกาศ
// =========================

import { createListMenu, createModalPrompt } from "../framework/UIFramework";
import { NavigationManager } from "../framework/NavigationManager";
import { t } from "../locale/index";
import { showSuccess, showError } from "../../core/messageUtils";
import { showConfirm } from "../../core/confirmDialog";
import { getServerNotice, setServerNotice, clearServerNotice, getServerNoticeMaxLength } from "../../systems/serverNotice";

function formatNoticeBody(notice) {
  const text = String(notice?.text ?? "").trim();
  if (!text) return t("notice.emptyBody");
  const meta = notice?.updatedBy
    ? t("notice.meta", { by: notice.updatedBy })
    : "";
  return meta ? `${text}\n\n${meta}` : text;
}

export function openServerNoticeUI(player) {
  if (!player?.isValid) return;
  const notice = getServerNotice();
  return createListMenu(player, {
    titleKey: "notice.title",
    body: formatNoticeBody(notice),
    items: [],
    onCancel: () => NavigationManager.back(player),
  });
}

export function openServerNoticeAdminUI(player) {
  if (!player?.isValid) return;
  const notice = getServerNotice();
  const hasText = Boolean(String(notice?.text ?? "").trim());

  return createListMenu(player, {
    titleKey: "notice.adminTitle",
    body: formatNoticeBody(notice),
    items: [
      { id: "edit", labelKey: "notice.editButton", icon: "textures/ui/icon_setting" },
      ...(hasText ? [{ id: "clear", labelKey: "notice.clearButton", icon: "textures/ui/trash" }] : []),
    ],
    onSelect: (item) => {
      if (item.id === "edit") {
        NavigationManager.push(player, () => openServerNoticeAdminUI(player));
        return showNoticeEditForm(player);
      }
      if (item.id === "clear") {
        return showConfirm({
          player,
          titleKey: "notice.clearConfirmTitle",
          bodyKey: "notice.clearConfirmBody",
          onCancel: () => openServerNoticeAdminUI(player),
          onConfirm: () => {
            const res = clearServerNotice(player.name);
            if (!res.ok) {
              showError(player, t("notice.saveFailed"));
              return openServerNoticeAdminUI(player);
            }
            showSuccess(player, t("notice.cleared"));
            return openServerNoticeAdminUI(player);
          },
        });
      }
    },
  });
}

function showNoticeEditForm(player) {
  if (!player?.isValid) return;
  const notice = getServerNotice();
  const max = getServerNoticeMaxLength();
  return createModalPrompt(player, {
    titleKey: "notice.editTitle",
    fields: [
      {
        type: "textField",
        labelKey: "notice.editLabel",
        labelVars: { max },
        placeholder: t("notice.editPlaceholder"),
        defaultValue: String(notice?.text ?? ""),
      },
    ],
    onCancel: () => NavigationManager.back(player),
    onSubmit: ([text]) => {
      const next = String(text ?? "");
      if (next.length > max) {
        showError(player, t("notice.tooLong", { max }));
        return showNoticeEditForm(player);
      }
      const res = setServerNotice(next, player.name);
      if (!res.ok) {
        showError(player, t("notice.saveFailed"));
        return showNoticeEditForm(player);
      }
      showSuccess(player, t("notice.saved"));
      return NavigationManager.back(player);
    },
  });
}
