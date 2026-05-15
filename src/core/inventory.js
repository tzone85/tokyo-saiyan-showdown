const DEFAULT_ITEMS = {
  torch: {
    id: "torch",
    active: false,
    owned: true,
  },
};

export function createInventory(overrides = {}) {
  return {
    activeItem: null,
    items: cloneItems(DEFAULT_ITEMS),
    ...overrides,
  };
}

export function hasInventoryItem(inventory, itemId) {
  return Boolean(inventory.items[itemId]?.owned);
}

export function updateInventory(inventory, input = {}) {
  if (input.torch) {
    return useInventoryItem(inventory, "torch");
  }

  return inventory;
}

export function useInventoryItem(inventory, itemId) {
  if (!hasInventoryItem(inventory, itemId)) {
    return inventory;
  }

  const isActive = inventory.activeItem === itemId;
  const items = cloneItems(inventory.items);

  for (const item of Object.values(items)) {
    item.active = false;
  }

  items[itemId].active = !isActive;

  return {
    ...inventory,
    activeItem: isActive ? null : itemId,
    items,
  };
}

function cloneItems(items) {
  return Object.fromEntries(
    Object.entries(items).map(([itemId, item]) => [itemId, { ...item }]),
  );
}
