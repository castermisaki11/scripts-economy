// =========================
// communityFund.js
// กองทุนกลางชุมชน (optional)
// =========================

import { world } from "@minecraft/server";
import { ECONOMY_CONFIG } from "../config/economyConfig";
import { addMoney } from "../core/economyUtils";

const FUND_KEY = "fund:balance";

function cfg() {
  return ECONOMY_CONFIG.COMMUNITY_FUND ?? { ENABLED: false, MARKET_SALE_TAX_RATE: 0 };
}

export function isCommunityFundEnabled() {
  return Boolean(cfg().ENABLED);
}

export function getCommunityFundBalance() {
  try {
    const raw = world.getDynamicProperty(FUND_KEY);
    const n = Number(raw ?? 0);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  } catch {
    return 0;
  }
}

export function setCommunityFundBalance(amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  world.setDynamicProperty(FUND_KEY, n);
  return n;
}

export function addCommunityFund(amount, reason = "") {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (n <= 0) return 0;
  const next = setCommunityFundBalance(getCommunityFundBalance() + n);
  if (reason) console.warn(`[CommunityFund] +${n} (${reason}) balance=${next}`);
  return n;
}

export function withdrawCommunityFund(amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  const bal = getCommunityFundBalance();
  if (n <= 0 || n > bal) return { ok: false, reason: "invalidAmount", balance: bal };
  const next = setCommunityFundBalance(bal - n);
  return { ok: true, amount: n, balance: next };
}

export function applyCommunityFundMarketTax(grossAmount) {
  if (!isCommunityFundEnabled()) return { tax: 0, net: Math.max(0, Math.floor(Number(grossAmount) || 0)) };
  const gross = Math.max(0, Math.floor(Number(grossAmount) || 0));
  const rate = Math.max(0, Number(cfg().MARKET_SALE_TAX_RATE ?? 0));
  const tax = Math.min(gross, Math.floor(gross * rate));
  if (tax > 0) addCommunityFund(tax, "market_sale");
  return { tax, net: gross - tax };
}

export function adminWithdrawCommunityFundToPlayer(player, amount) {
  if (!player?.isValid) return { ok: false, reason: "invalidPlayer" };
  const res = withdrawCommunityFund(amount);
  if (!res.ok) return res;
  addMoney(player, res.amount);
  return res;
}
