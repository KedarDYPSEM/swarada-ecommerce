const prisma = require('../config/database');
const { AppError } = require('../middleware/errorHandler');
const erpSyncService = require('./erpSyncService');

const getIstDateString = (offsetDays = 0) => {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000);
  return istNow.toISOString().slice(0, 10);
};

const resolveDateBounds = (query = {}) => {
  let targetDay = null;
  if (query.dateFilter === 'today') targetDay = getIstDateString(0);
  else if (query.dateFilter === 'yesterday') targetDay = getIstDateString(-1);
  else if (query.date && /^\d{4}-\d{2}-\d{2}$/.test(String(query.date).trim())) {
    targetDay = String(query.date).trim();
  }
  if (!targetDay) return null;
  return {
    gte: new Date(`${targetDay}T00:00:00+05:30`),
    lte: new Date(`${targetDay}T23:59:59.999+05:30`),
  };
};

/**
 * List orders for Admin with status filtering, date filtering and search
 */
const listOrders = async (query = {}) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 15));
  const skip = (page - 1) * limit;

  const baseWhere = {};

  if (query.status) {
    baseWhere.status = query.status;
  }

  const createdRange = resolveDateBounds(query);
  if (createdRange) {
    baseWhere.createdAt = createdRange;
  }

  if (query.search) {
    const term = query.search.trim();
    baseWhere.OR = [
      { orderNumber: { contains: term } },
      { shippingName: { contains: term } },
      { shippingPhone: { contains: term } },
      { shippingEmail: { contains: term } },
    ];
  }

  if (query.paymentMethod) {
    baseWhere.paymentMethod = query.paymentMethod;
  }

  const channel = String(query.channel || '').trim().toUpperCase();
  const where = { ...baseWhere };
  if (channel === 'WHATSAPP') {
    where.AND = [...(where.AND || []), { orderNumber: { startsWith: 'SW-WA-' } }];
  } else if (channel === 'WEBSITE') {
    where.AND = [...(where.AND || []), { NOT: { orderNumber: { startsWith: 'SW-WA-' } } }];
  }

  const whatsappCountWhere = {
    ...baseWhere,
    AND: [...(baseWhere.AND || []), { orderNumber: { startsWith: 'SW-WA-' } }],
  };

  const [orders, totalCount, allChannelTotal, whatsappChannelTotal] = await Promise.all([
    prisma.order.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        items: {
          include: {
            product: { include: { images: true, variants: true } },
            variant: true,
          },
        },
        shipment: true,
        payments: true,
        user: {
          select: {
            id: true,
            email: true,
            profile: { select: { firstName: true, lastName: true } },
          },
        },
      },
    }),
    prisma.order.count({ where }),
    prisma.order.count({ where: baseWhere }),
    prisma.order.count({ where: whatsappCountWhere }),
  ]);

  return {
    orders,
    channelCounts: {
      all: allChannelTotal,
      whatsapp: whatsappChannelTotal,
      website: Math.max(0, allChannelTotal - whatsappChannelTotal),
    },
    pagination: {
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit),
    },
  };
};

/**
 * Get comprehensive order details for admin
 */
const getOrderDetails = async (id) => {
  const order = await prisma.order.findUnique({
    where: { id: parseInt(id, 10) },
    include: {
      items: {
        include: {
          product: {
            include: { images: true, variants: true },
          },
          variant: true,
        },
      },
      shipment: true,
      payments: true,
      user: {
        include: { profile: true },
      },
      coupon: true,
    },
  });

  if (!order) {
    throw new AppError('Order not found.', 404);
  }

  return order;
};

/**
 * Update order status
 */
const updateOrderStatus = async (id, status, adminNotes = null) => {
  const orderId = parseInt(id, 10);
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) {
    throw new AppError('Order not found.', 404);
  }

  const previousStatus = order.status;
  const updateData = {
    status,
    adminNotes: adminNotes || order.adminNotes,
  };

  if (status === 'CONFIRMED' && !order.confirmedAt) updateData.confirmedAt = new Date();
  if (status === 'SHIPPED' && !order.shippedAt) updateData.shippedAt = new Date();
  if (status === 'DELIVERED' && !order.deliveredAt) updateData.deliveredAt = new Date();
  if (status === 'CANCELLED' && !order.cancelledAt) updateData.cancelledAt = new Date();

  const updated = await prisma.order.update({
    where: { id: orderId },
    data: updateData,
    include: {
      items: {
        include: {
          product: true,
          variant: true,
        },
      },
      shipment: true,
    },
  });

  if (status === 'CONFIRMED' && previousStatus === 'PENDING_PAYMENT') {
    erpSyncService
      .syncOrderStockMovement(updated, 'deduct')
      .catch((err) => console.warn('ERP deduct on confirm error:', err.message));
  } else if (
    ['CANCELLED', 'REFUNDED', 'RETURNED'].includes(status) &&
    !['CANCELLED', 'REFUNDED', 'RETURNED'].includes(previousStatus)
  ) {
    erpSyncService
      .syncOrderStockMovement(updated, 'restore', { previousStatus, onlyIfDeducted: true })
      .catch((err) => console.warn('ERP restore on status change error:', err.message));
  }

  return updated;
};

/**
 * Add or update shipping and courier tracking details
 */
const updateTracking = async (id, trackingData) => {
  const orderId = parseInt(id, 10);
  const { provider = 'Delhivery', trackingNumber, awbNumber } = trackingData;

  const existingShipment = await prisma.shipment.findUnique({ where: { orderId } });

  if (existingShipment) {
    await prisma.shipment.update({
      where: { orderId },
      data: {
        provider,
        trackingNumber: trackingNumber || existingShipment.trackingNumber,
        awbNumber: awbNumber || existingShipment.awbNumber,
        status: 'IN_TRANSIT',
        shippedAt: new Date(),
      },
    });
  } else {
    await prisma.shipment.create({
      data: {
        orderId,
        provider,
        trackingNumber,
        awbNumber,
        status: 'IN_TRANSIT',
        shippedAt: new Date(),
      },
    });
  }

  // Update order status to SHIPPED
  return updateOrderStatus(orderId, 'SHIPPED', `Dispatched via ${provider}. AWB: ${awbNumber || trackingNumber}`);
};

/**
 * Cancel order and restore product inventory
 */
const cancelOrder = async (id, reason) => {
  const orderId = parseInt(id, 10);
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });

  if (!order) {
    throw new AppError('Order not found.', 404);
  }

  if (order.status === 'CANCELLED') {
    throw new AppError('This order is already cancelled.', 400);
  }

  const previousStatus = order.status;

  const cancelled = await prisma.$transaction(async (tx) => {
    // 1. Restore inventory for all items
    for (const item of order.items) {
      if (item.variantId) {
        await tx.productVariant.update({
          where: { id: item.variantId },
          data: { stockQuantity: { increment: item.quantity } },
        });
      }

      await tx.product.update({
        where: { id: item.productId },
        data: { stockQuantity: { increment: item.quantity } },
      });

      await tx.inventory.updateMany({
        where: { productId: item.productId },
        data: { quantity: { increment: item.quantity } },
      });

      await tx.inventoryMovement.create({
        data: {
          productId: item.productId,
          movementType: 'RETURN',
          quantity: item.quantity,
          balanceAfter: 0, // balance recalculated on read
          referenceType: 'ORDER_CANCEL',
          notes: `Order #${order.orderNumber} cancelled. Restored ${item.quantity} units.`,
        },
      });
    }

    // 2. Mark order as cancelled
    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancellationReason: reason || 'Cancelled by administrator',
      },
      include: {
        items: {
          include: {
            product: true,
            variant: true,
          },
        },
      },
    });

    return updated;
  });

  erpSyncService
    .syncOrderStockMovement(cancelled, 'restore', { previousStatus, onlyIfDeducted: true })
    .catch((err) => console.warn('ERP restore on admin cancel error:', err.message));

  return cancelled;
};

/**
 * Permanently delete an order (admin only)
 */
const deleteOrderByAdmin = async (id, adminUserId = null) => {
  const orderId = parseInt(id, 10);
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: {
        include: {
          product: true,
          variant: true,
        },
      },
    },
  });

  if (!order) {
    throw new AppError('Order not found.', 404);
  }

  const shouldRestoreStock =
    order.status !== 'CANCELLED' &&
    order.status !== 'REFUNDED' &&
    order.status !== 'RETURNED' &&
    order.status !== 'PENDING_PAYMENT';

  const erpItemsToRestore = shouldRestoreStock
    ? order.items
        .filter((it) => it.productSku !== 'WA-CUSTOM')
        .map((it) => ({
          erpVariantId: it.variant?.erpVariantId || it.product?.erpVariantId || null,
          barcode: it.variant?.barcode || it.product?.barcode || null,
          sku: it.variant?.sku || it.productSku || it.product?.sku || null,
          quantity: it.quantity,
        }))
    : [];

  await prisma.$transaction(async (tx) => {
    if (shouldRestoreStock) {
      for (const item of order.items) {
        if (item.productSku === 'WA-CUSTOM') continue;

        if (item.variantId) {
          await tx.productVariant
            .update({
              where: { id: item.variantId },
              data: { stockQuantity: { increment: item.quantity } },
            })
            .catch(() => {});
        }

        const updatedProd = await tx.product
          .update({
            where: { id: item.productId },
            data: { stockQuantity: { increment: item.quantity } },
          })
          .catch(() => null);

        if (updatedProd) {
          await tx.inventory.updateMany({
            where: { productId: item.productId },
            data: { quantity: { increment: item.quantity } },
          });
          await tx.inventoryMovement.create({
            data: {
              productId: item.productId,
              variantId: item.variantId,
              movementType: 'RETURN',
              quantity: item.quantity,
              balanceAfter: updatedProd.stockQuantity,
              referenceType: 'ORDER_DELETE',
              createdById: adminUserId,
              notes: `Order #${order.orderNumber} deleted by admin`,
            },
          });
        }
      }
    }

    await tx.order.delete({ where: { id: orderId } });
  });

  if (erpItemsToRestore.length > 0) {
    erpSyncService
      .syncExplicitStockMovement(orderId, 'restore', erpItemsToRestore)
      .catch((err) => console.warn('ERP restore on admin delete error:', err.message));
  }

  return { deletedId: orderId, orderNumber: order.orderNumber };
};

module.exports = {
  listOrders,
  getOrderDetails,
  getOrderById: getOrderDetails,
  updateOrderStatus,
  updateTracking,
  updateShipmentTracking: updateTracking,
  cancelOrder,
  cancelOrderByAdmin: cancelOrder,
  deleteOrderByAdmin,
};
