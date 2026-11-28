// Stub ของ @minecraft/server / @minecraft/server-ui สำหรับรันโมดูลใน Node
// (ไม่ใช่ของจริง — ใช้เฉพาะ tools/runtime-check เพื่อจับ missing export/
// duplicate export และเทสต์ตรรกะที่ไม่ต้องติดเกม)

const chainable = new Proxy(function () {}, {
  get(target, prop) {
    if (prop === "then") return undefined;
    return chainable;
  },
  apply() {
    return chainable;
  },
  construct() {
    return chainable;
  },
});

export const world = chainable;
export const system = chainable;
export const Player = chainable;
export const EntityComponentTypes = chainable;
export const CommandPermissionLevel = chainable;
export const CustomCommandParamType = chainable;
export const CustomCommandStatus = { Success: 0, Failure: 1 };

export class ItemStack {
  constructor(typeId, amount) {
    this.typeId = typeId;
    this.amount = amount;
  }
}

export class EnchantmentType {
  constructor(id) {
    this.id = id;
  }
}

// ค่าจากเกมต้นฉบับที่ใช้ในเทสต์ (adminEnchant.js ถาม API ตัวนี้ก่อนเสมอ)
const VANILLA_MAX_LEVEL = {
  "minecraft:sharpness": 5,
  "minecraft:protection": 4,
  "minecraft:mending": 1,
};
export const EnchantmentTypes = {
  get(id) {
    return { id, maxLevel: VANILLA_MAX_LEVEL[id] ?? 1 };
  },
};

export const EquipmentSlot = {
  Head: "Head",
  Chest: "Chest",
  Legs: "Legs",
  Feet: "Feet",
  Mainhand: "Mainhand",
  Offhand: "Offhand",
};

class FakeForm {
  title() { return this; }
  body() { return this; }
  button() { return this; }
  textField() { return this; }
  slider() { return this; }
  dropdown() { return this; }
  toggle() { return this; }
  show() { return Promise.resolve({ canceled: true }); }
}
export const ActionFormData = FakeForm;
export const ModalFormData = FakeForm;
export const MessageFormData = FakeForm;
