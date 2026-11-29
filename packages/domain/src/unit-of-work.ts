export type UsageLogDraft = {
  id: string;
  itemId: string;
  quantity: number;
};

export type GroupWrites = {
  addUsageLog(entry: UsageLogDraft): Promise<void>;
  markDoseTaken(doseId: string): Promise<void>;
  markItemInUse(itemId: string): Promise<void>;
  markOrderReceived(orderId: string): Promise<void>;
  addInventoryItem(itemId: string): Promise<void>;
  addProtocol(protocolId: string): Promise<void>;
  deleteAccount(accountId: string): Promise<void>;
  deleteGroup(): Promise<void>;
};

export type UnitOfWork = {
  run<T>(groupId: string, work: (writes: GroupWrites) => Promise<T>): Promise<T>;
};

export type ConfirmDoseInput = {
  groupId: string;
  doseId: string;
  usageId: string;
  itemId: string;
  quantity: number;
};

export async function confirmDose(unit: UnitOfWork, input: ConfirmDoseInput): Promise<void> {
  await unit.run(input.groupId, async (writes) => {
    await writes.addUsageLog({
      id: input.usageId,
      itemId: input.itemId,
      quantity: input.quantity,
    });
    await writes.markDoseTaken(input.doseId);
  });
}

export async function reconstituteItem(
  unit: UnitOfWork,
  input: { groupId: string; itemId: string; usageId: string },
): Promise<void> {
  await unit.run(input.groupId, async (writes) => {
    await writes.markItemInUse(input.itemId);
    await writes.addUsageLog({
      id: input.usageId,
      itemId: input.itemId,
      quantity: 0,
    });
  });
}

export async function receiveOrder(
  unit: UnitOfWork,
  input: { groupId: string; orderId: string; itemId: string },
): Promise<void> {
  await unit.run(input.groupId, async (writes) => {
    await writes.markOrderReceived(input.orderId);
    await writes.addInventoryItem(input.itemId);
  });
}

export async function addItemWithAdHocCycle(
  unit: UnitOfWork,
  input: { groupId: string; itemId: string; protocolId: string },
): Promise<void> {
  await unit.run(input.groupId, async (writes) => {
    await writes.addInventoryItem(input.itemId);
    await writes.addProtocol(input.protocolId);
  });
}

export async function deleteAccountAndGroup(
  unit: UnitOfWork,
  input: { groupId: string; accountId: string },
): Promise<void> {
  await unit.run(input.groupId, async (writes) => {
    await writes.deleteAccount(input.accountId);
    await writes.deleteGroup();
  });
}
