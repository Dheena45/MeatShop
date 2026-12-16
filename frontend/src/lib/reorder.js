import { apiCall } from './api';
import { effectivePrice } from './format';

/**
 * Validates availability and current prices for items from a past order,
 * adds available items to the Cart, and reports unavailable/price-changed items.
 * Never places an order or initiates payment automatically.
 */
export async function reorderToCart(order, addItem) {
  const items = (order && order.items) || [];
  let addedCount = 0;
  const unavailableItems = [];
  const priceChanges = [];

  for (const item of items) {
    if (!item.productId) {
      unavailableItems.push(item.productName || 'Item');
      continue;
    }

    let product = null;
    try {
      const res = await apiCall('/api/products/' + item.productId);
      product = res && res.data ? res.data : null;
    } catch {
      product = null;
    }

    if (!product || !product.available || Number(product.stockQuantity) <= 0) {
      unavailableItems.push(item.productName || 'Product');
      continue;
    }

    const currentPrice = effectivePrice(product);
    const oldPrice = Number(item.pricePerKg || 0);
    if (oldPrice > 0 && Math.abs(currentPrice - oldPrice) >= 0.01) {
      priceChanges.push({
        name: product.name || item.productName,
        oldPrice,
        newPrice: currentPrice
      });
    }

    const minQty = Number(product.minOrderQty || 1);
    const requestedQty = Math.max(minQty, Number(item.quantity || 1));
    const qty = Math.min(requestedQty, Number(product.stockQuantity || requestedQty));

    try {
      await addItem(product.id, qty, item.cuttingOption || undefined);
      addedCount++;
    } catch {
      unavailableItems.push(product.name || item.productName || 'Item');
    }
  }

  return { addedCount, unavailableItems, priceChanges };
}
