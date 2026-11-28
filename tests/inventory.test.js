import { describe, expect, it } from "vitest";
import {
  createInventory,
  hasInventoryItem,
  updateInventory,
  useInventoryItem,
} from "../src/core/inventory.js";

describe("torch inventory", () => {
  it("starts the player with a torch in inventory", () => {
    const inventory = createInventory();

    expect(hasInventoryItem(inventory, "torch")).toBe(true);
    expect(inventory.activeItem).toBe(null);
    expect(inventory.items.torch.active).toBe(false);
  });

  it("uses the torch by toggling it on and off", () => {
    const inventory = createInventory();
    const torchOn = useInventoryItem(inventory, "torch");
    const torchOff = useInventoryItem(torchOn, "torch");

    expect(torchOn.activeItem).toBe("torch");
    expect(torchOn.items.torch.active).toBe(true);
    expect(torchOff.activeItem).toBe(null);
    expect(torchOff.items.torch.active).toBe(false);
  });

  it("maps T input to using the torch", () => {
    const inventory = createInventory();
    const updated = updateInventory(inventory, { torch: true });

    expect(updated.items.torch.active).toBe(true);
    expect(updateInventory(updated, {}).items.torch.active).toBe(true);
    expect(useInventoryItem(updated, "missing-item")).toBe(updated);
  });
});
