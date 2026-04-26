import { InventoryBatch } from '../types';

export function adjustProductBatches(
  currentBatches: InventoryBatch[] = [],
  currentStock: number,
  newStock: number,
  newCost: number,
  source: string = 'manual'
): InventoryBatch[] {
  const diff = newStock - currentStock;
  
  // If no change in stock, just return existing batches
  if (diff === 0) return currentBatches;

  const cloneBatches = [...currentBatches].map(b => ({...b}));

  if (diff > 0) {
    cloneBatches.push({
      id: Date.now().toString() + '_' + Math.random().toString(36).substring(7),
      quantity: diff,
      cost: newCost,
      dateAdded: new Date().toISOString(),
      source
    });
  } else {
    // Negative diff: Remove stock manually (shrink from oldest batches first, just like FIFO)
    let quantityToRemove = Math.abs(diff);
    // Sort by date added just in case (oldest first)
    cloneBatches.sort((a, b) => new Date(a.dateAdded).getTime() - new Date(b.dateAdded).getTime());

    for (let i = 0; i < cloneBatches.length && quantityToRemove > 0; i++) {
      if (cloneBatches[i].quantity > 0) {
        if (cloneBatches[i].quantity <= quantityToRemove) {
          quantityToRemove -= cloneBatches[i].quantity;
          cloneBatches[i].quantity = 0;
        } else {
          cloneBatches[i].quantity -= quantityToRemove;
          quantityToRemove = 0;
        }
      }
    }
  }

  // Filter out empty batches to keep the array clean and fast
  return cloneBatches.filter(b => b.quantity > 0);
}

export interface FIFOResult {
  totalCost: number;
  remainingBatches: InventoryBatch[];
}

export function calculateSaleFIFO(
  batches: InventoryBatch[] = [],
  quantityRequested: number,
  fallbackCost: number
): FIFOResult {
  let totalCost = 0;
  let remainingToProcess = quantityRequested;
  const cloneBatches = [...batches].map(b => ({ ...b }));
  
  // Sort by date added (oldest first)
  cloneBatches.sort((a, b) => new Date(a.dateAdded).getTime() - new Date(b.dateAdded).getTime());

  for (let i = 0; i < cloneBatches.length && remainingToProcess > 0; i++) {
    if (cloneBatches[i].quantity > 0) {
      if (cloneBatches[i].quantity <= remainingToProcess) {
        // Use all of this batch
        totalCost += cloneBatches[i].quantity * cloneBatches[i].cost;
        remainingToProcess -= cloneBatches[i].quantity;
        cloneBatches[i].quantity = 0;
      } else {
        // Use part of this batch
        totalCost += remainingToProcess * cloneBatches[i].cost;
        cloneBatches[i].quantity -= remainingToProcess;
        remainingToProcess = 0;
      }
    }
  }

  // If there's still quantity remaining (selling more than we have in batches - e.g. negative stock allowed)
  if (remainingToProcess > 0) {
    totalCost += remainingToProcess * fallbackCost;
  }

  return {
    totalCost,
    remainingBatches: cloneBatches.filter(b => b.quantity > 0)
  };
}
