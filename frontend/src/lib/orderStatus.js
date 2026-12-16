export const CUSTOMER_ORDER_STEPS = [
  { key: 'PLACED', label: 'Order Placed' },
  { key: 'CONFIRMED', label: 'Order Confirmed' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'READY_FOR_PICKUP', label: 'Ready for Pickup' },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { key: 'DELIVERED', label: 'Delivered' }
];

export const CUSTOMER_STATUS_STAGE = {
  PLACED: 'PLACED',
  CONFIRMED: 'CONFIRMED',
  PREPARING: 'PREPARING',
  READY_FOR_PICKUP: 'READY_FOR_PICKUP',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED'
};

export function customerOrderStepIndex(status) {
  const stage = CUSTOMER_STATUS_STAGE[status];
  if (!stage) return -1;
  return CUSTOMER_ORDER_STEPS.findIndex(s => s.key === stage);
}

export function customerOrderStatusLabel(status) {
  if (status === 'CANCELLED') return 'Cancelled';
  const idx = customerOrderStepIndex(status);
  return idx >= 0 ? CUSTOMER_ORDER_STEPS[idx].label : String(status || '').replace(/_/g, ' ');
}

export function customerOrderStatusClass(status) {
  return CUSTOMER_STATUS_STAGE[status] || 'CANCELLED';
}

export function isActiveOrderStatus(status) {
  const s = String(status || '').toUpperCase();
  return s !== 'DELIVERED' && s !== 'CANCELLED';
}
