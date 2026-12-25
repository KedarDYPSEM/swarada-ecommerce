const crypto = require('crypto');
const prisma = require('../config/database');
const { AppError } = require('../middleware/errorHandler');
const erpSyncService = require('./erpSyncService');

const TOKEN_SETTING_KEY = 'upi_listener_device_token';
const EVENTS_SETTING_KEY = 'upi_payment_events';
const WA_META_START = '[WA_BILL_META]';
const WA_META_END = '[/WA_BILL_META]';

const readEvents = async () => {
  const row = await prisma.setting.findUnique({ where: { key: EVENTS_SETTING_KEY } });
  if (!row || !row.value) return [];
  try {
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeEvents = async (events) => {
  await prisma.setting.upsert({
    where: { key: EVENTS_SETTING_KEY },
    update: { value: JSON.stringify(events.slice(0, 250)), group: 'billing' },
    create: { key: EVENTS_SETTING_KEY, value: JSON.stringify(events.slice(0, 250)), group: 'billing' },
  });
};

const getOrCreateDeviceToken = async () => {
  const existing = await prisma.setting.findUnique({ where: { key: TOKEN_SETTING_KEY } });
  if (existing && existing.value && existing.value.trim().length >= 16) {
    return existing.value.trim();
  }
  const fresh = crypto.randomBytes(24).toString('hex');
  await prisma.setting.upsert({
    where: { key: TOKEN_SETTING_KEY },
    update: { value: fresh, group: 'billing' },
    create: { key: TOKEN_SETTING_KEY, value: fresh, group: 'billing' },
  });
  return fresh;
};

const regenerateDeviceToken = async () => {
  const fresh = crypto.randomBytes(24).toString('hex');
  await prisma.setting.upsert({
    where: { key: TOKEN_SETTING_KEY },
    update: { value: fresh, group: 'billing' },
    create: { key: TOKEN_SETTING_KEY, value: fresh, group: 'billing' },
  });
  return fresh;
};

const verifyDeviceToken = async (providedToken = '') => {
  const cleanProvided = String(providedToken || '').replace(/^Bearer\s+/i, '').trim();
  if (!cleanProvided) return false;

  const expected = await getOrCreateDeviceToken();
  const a = Buffer.from(cleanProvided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

const notifyAdminsUpiCredit = async (ev) => {
  try {
    const admins = await prisma.user.findMany({
      where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, isActive: true },
      select: { id: true },
    });
    if (!admins.length) return;
    const amtText = Number(ev.amount || 0).toLocaleString('en-IN');
    const title = `Payment Received ₹${amtText} (${ev.app})`;
    const message = `${ev.senderName || 'Customer'} sent ₹${amtText} via ${ev.app}${
      ev.utr ? ` (Ref: ${ev.utr})` : ''
    }. Open WhatsApp Billing to link to an order.`;

    for (const admin of admins) {
      await prisma.notification.create({
        data: {
          userId: admin.id,
          type: 'UPI_PAYMENT_RECEIVED',
          title,
          message,
          data: {
            upiEventId: ev.id,
            amount: ev.amount,
            app: ev.app,
            senderName: ev.senderName,
          },
        },
      });
    }
  } catch (err) {
    console.warn('UPI admin notification note:', err.message);
  }
};

/**
 * Ingest a payment notification from the Android NotificationListenerService app
 */
const ingestUpiNotification = async (payload = {}) => {
  const amount = parseFloat(payload.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError('Valid positive payment amount is required.', 400);
  }

  const app = String(payload.app || 'UPI').trim().slice(0, 60);
  const packageName = String(payload.packageName || '').trim().slice(0, 120);
  const senderName = String(payload.senderName || '').trim().slice(0, 120);
  const utr = String(payload.utr || '').trim().slice(0, 80);
  const title = String(payload.title || '').trim().slice(0, 200);
  const text = String(payload.text || '').trim().slice(0, 500);
  const receivedAt = payload.receivedAt ? new Date(payload.receivedAt).toISOString() : new Date().toISOString();
  const dedupeKey = payload.dedupeKey
    ? String(payload.dedupeKey).trim()
    : `${app}|${amount.toFixed(2)}|${senderName.toLowerCase()}`;

  const events = await readEvents();
  const nowMs = Date.now();

  const duplicate = events.find((e) => {
    if (payload.dedupeKey && e.dedupeKey === dedupeKey) return true;
    const ageMs = Math.abs(nowMs - new Date(e.createdAt || e.receivedAt).getTime());
    return (
      ageMs < 90 * 1000 &&
      Number(e.amount) === Number(amount.toFixed(2)) &&
      String(e.app).toLowerCase() === app.toLowerCase() &&
      String(e.senderName || '').toLowerCase() === senderName.toLowerCase()
    );
  });

  if (duplicate) {
    return { duplicate: true, event: duplicate };
  }

  const entry = {
    id: `upi_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    app,
    packageName,
    senderName,
    amount: +amount.toFixed(2),
    utr,
    title,
    text,
    dedupeKey,
    receivedAt,
    createdAt: new Date().toISOString(),
    status: 'UNLINKED',
    linkedOrderId: null,
    linkedOrderNumber: null,
    linkedAt: null,
  };

  events.unshift(entry);
  await writeEvents(events);
  await notifyAdminsUpiCredit(entry);

  return { duplicate: false, event: entry };
};

const listUpiEvents = async () => {
  const [deviceToken, events] = await Promise.all([getOrCreateDeviceToken(), readEvents()]);
  return { deviceToken, events };
};

const markUpiEventLinked = async (eventId, order) => {
  if (!eventId || !order) return null;
  const events = await readEvents();
  const idx = events.findIndex((e) => e.id === eventId);
  if (idx === -1) return null;

  events[idx] = {
    ...events[idx],
    status: 'LINKED',
    linkedOrderId: order.id,
    linkedOrderNumber: order.orderNumber,
    linkedAt: new Date().toISOString(),
  };
  await writeEvents(events);
  return events[idx];
};

const parseWaMetaFromNotes = (adminNotes = '') => {
  if (!adminNotes || typeof adminNotes !== 'string') return { meta: null, cleanNotes: '' };
  const s = adminNotes.indexOf(WA_META_START);
  const e = adminNotes.indexOf(WA_META_END);
  if (s === -1 || e === -1 || e <= s) return { meta: null, cleanNotes: adminNotes.trim() };
  try {
    const meta = JSON.parse(adminNotes.slice(s + WA_META_START.length, e).trim());
    const cleanNotes = (adminNotes.slice(0, s) + adminNotes.slice(e + WA_META_END.length)).trim();
    return { meta, cleanNotes };
  } catch {
    return { meta: null, cleanNotes: adminNotes.trim() };
  }
};

/**
 * Link an existing Android UPI notification event to an existing Order
 */
const linkUpiEventToOrder = async (eventId, orderId) => {
  const events = await readEvents();
  const idx = events.findIndex((e) => e.id === eventId);
  if (idx === -1) throw new AppError('Payment notification event not found.', 404);

  const ev = events[idx];
  const numericOrderId = parseInt(orderId, 10);
  if (ev.status === 'LINKED' && ev.linkedOrderId && ev.linkedOrderId !== numericOrderId) {
    throw new AppError(`This payment is already linked to Order #${ev.linkedOrderNumber}.`, 400);
  }

  const order = await prisma.order.findUnique({ where: { id: numericOrderId } });
  if (!order) throw new AppError('Target order not found.', 404);

  const { meta: existingMeta, cleanNotes } = parseWaMetaFromNotes(order.adminNotes || '');
  const updatedMeta = {
    ...(existingMeta || { source: 'WHATSAPP_BILLING', itemImages: [] }),
    paymentChannel: ev.app,
    utrNumber: ev.utr || existingMeta?.utrNumber || '',
    linkedUpiEventId: ev.id,
    upiSenderName: ev.senderName || '',
  };

  const linkLine = `Linked ${ev.app} ₹${ev.amount}${ev.senderName ? ` from ${ev.senderName}` : ''}${
    ev.utr ? ` (UTR: ${ev.utr})` : ''
  }`;
  const mergedNotes = [cleanNotes, linkLine].filter(Boolean).join(' | ');
  const finalAdminNotes = `${mergedNotes}\n${WA_META_START}${JSON.stringify(updatedMeta)}${WA_META_END}`;

  const now = new Date();
  const updatedOrder = await prisma.$transaction(async (tx) => {
    const ord = await tx.order.update({
      where: { id: numericOrderId },
      data: {
        paymentMethod: 'RAZORPAY',
        paymentStatus: 'PAID',
        status: order.status === 'PENDING_PAYMENT' ? 'CONFIRMED' : order.status,
        confirmedAt: order.confirmedAt || now,
        adminNotes: finalAdminNotes,
      },
      include: {
        items: {
          include: {
            product: { include: { images: true, variants: true } },
            variant: true,
          },
        },
        payments: true,
        shipment: true,
      },
    });

    await tx.payment.create({
      data: {
        orderId: ord.id,
        amount: ev.amount || ord.totalAmount,
        currency: 'INR',
        status: 'CAPTURED',
        method: ev.app,
        rawResponse: {
          source: 'ANDROID_UPI_LISTENER',
          upiEventId: ev.id,
          app: ev.app,
          senderName: ev.senderName,
          utr: ev.utr,
          receivedAt: ev.receivedAt,
        },
      },
    });

    return ord;
  });

  events[idx] = {
    ...ev,
    status: 'LINKED',
    linkedOrderId: updatedOrder.id,
    linkedOrderNumber: updatedOrder.orderNumber,
    linkedAt: now.toISOString(),
  };
  await writeEvents(events);

  if (order.status === 'PENDING_PAYMENT' && updatedOrder.status === 'CONFIRMED') {
    erpSyncService
      .syncOrderStockMovement(updatedOrder, 'deduct')
      .catch((err) => console.warn('ERP deduct on UPI link error:', err.message));
  }

  return { event: events[idx], order: updatedOrder };
};

const setUpiEventStatus = async (eventId, status) => {
  if (!['UNLINKED', 'IGNORED'].includes(status)) {
    throw new AppError('Invalid event status.', 400);
  }
  const events = await readEvents();
  const idx = events.findIndex((e) => e.id === eventId);
  if (idx === -1) throw new AppError('Payment notification event not found.', 404);

  events[idx] = {
    ...events[idx],
    status,
    ...(status === 'UNLINKED'
      ? { linkedOrderId: null, linkedOrderNumber: null, linkedAt: null }
      : {}),
  };
  await writeEvents(events);
  return events[idx];
};

module.exports = {
  getOrCreateDeviceToken,
  regenerateDeviceToken,
  verifyDeviceToken,
  ingestUpiNotification,
  listUpiEvents,
  markUpiEventLinked,
  linkUpiEventToOrder,
  setUpiEventStatus,
};
