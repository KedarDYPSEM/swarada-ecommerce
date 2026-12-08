const prisma = require('../config/database');

/**
 * Create order-confirmation notifications for all active admin users
 */
const notifyAdminsOrderConfirmed = async (order) => {
  if (!order || !order.orderNumber) return;

  try {
    const admins = await prisma.user.findMany({
      where: {
        role: { in: ['ADMIN', 'SUPER_ADMIN'] },
        isActive: true,
      },
      select: { id: true },
    });

    if (!admins || admins.length === 0) return;

    const amountText = Math.round(Number(order.totalAmount) || 0).toLocaleString('en-IN');
    const paymentLabel = order.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Paid Online';
    const title = `New Confirmed Order #${order.orderNumber}`;
    const message = `${order.shippingName || 'Customer'}${
      order.shippingCity ? ` (${order.shippingCity})` : ''
    } confirmed an order of ₹${amountText} via ${paymentLabel}.`;

    for (const admin of admins) {
      const existing = await prisma.notification.findFirst({
        where: {
          userId: admin.id,
          type: 'ORDER_CONFIRMED',
          title: { contains: order.orderNumber },
        },
        select: { id: true },
      });

      if (!existing) {
        await prisma.notification.create({
          data: {
            userId: admin.id,
            type: 'ORDER_CONFIRMED',
            title,
            message,
            data: {
              orderId: order.id,
              orderNumber: order.orderNumber,
              totalAmount: Number(order.totalAmount) || 0,
              paymentMethod: order.paymentMethod,
              customerName: order.shippingName || 'Customer',
              city: order.shippingCity || '',
            },
          },
        });
      }
    }
  } catch (err) {
    console.warn('Admin notification dispatch note:', err.message);
  }
};

/**
 * Fetch notifications and unread count for logged-in admin
 */
const getAdminNotifications = async (userId, { limit = 25 } = {}) => {
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 25));

  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    }),
    prisma.notification.count({
      where: { userId, isRead: false },
    }),
  ]);

  return { notifications, unreadCount };
};

/**
 * Mark a single notification as read
 */
const markAsRead = async (userId, notificationId) => {
  const id = parseInt(notificationId, 10);
  if (isNaN(id)) return null;

  await prisma.notification.updateMany({
    where: { id, userId },
    data: { isRead: true, readAt: new Date() },
  });

  const unreadCount = await prisma.notification.count({
    where: { userId, isRead: false },
  });

  return { unreadCount };
};

/**
 * Mark all notifications as read for logged-in admin
 */
const markAllAsRead = async (userId) => {
  await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });

  return { unreadCount: 0 };
};

module.exports = {
  notifyAdminsOrderConfirmed,
  getAdminNotifications,
  markAsRead,
  markAllAsRead,
};
