const path = require('path');
const prisma = require('../config/database');
const { AppError } = require('../middleware/errorHandler');
const { deleteUploadFile } = require('../utils/storage');
const adminUpiService = require('./adminUpiService');
const erpSyncService = require('./erpSyncService');

const CONTACTS_SETTING_KEY = 'whatsapp_billing_contacts';
const CUSTOM_PRODUCT_SKU = 'WA-CUSTOM';
const CUSTOM_PRODUCT_SLUG = 'swarada-whatsapp-custom-item';
const WA_META_START = '[WA_BILL_META]';
const WA_META_END = '[/WA_BILL_META]';

const pincodeCache = new Map();

const inferStateFromPincodePrefix = (pin = '') => {
  const clean = String(pin).replace(/\D/g, '');
  if (clean.length < 2) return '';
  const pin2 = parseInt(clean.slice(0, 2), 10);
  if (pin2 === 11) return 'Delhi';
  if (pin2 >= 12 && pin2 <= 13) return 'Haryana';
  if (pin2 >= 14 && pin2 <= 16) return 'Punjab';
  if (pin2 === 17) return 'Himachal Pradesh';
  if (pin2 >= 18 && pin2 <= 19) return 'Jammu and Kashmir';
  if (pin2 >= 20 && pin2 <= 28) return 'Uttar Pradesh';
  if (pin2 >= 30 && pin2 <= 34) return 'Rajasthan';
  if (pin2 >= 36 && pin2 <= 39) return 'Gujarat';
  if (pin2 >= 40 && pin2 <= 44) return 'Maharashtra';
  if (pin2 >= 45 && pin2 <= 48) return 'Madhya Pradesh';
  if (pin2 === 49) return 'Chhattisgarh';
  if (pin2 >= 50 && pin2 <= 53) return 'Telangana';
  if (pin2 >= 56 && pin2 <= 59) return 'Karnataka';
  if (pin2 >= 60 && pin2 <= 64) return 'Tamil Nadu';
  if (pin2 >= 67 && pin2 <= 69) return 'Kerala';
  if (pin2 >= 70 && pin2 <= 74) return 'West Bengal';
  if (pin2 >= 75 && pin2 <= 77) return 'Odisha';
  if (pin2 === 78) return 'Assam';
  if (pin2 >= 80 && pin2 <= 85) return 'Bihar';
  return '';
};

const lookupPincodeDetails = async (rawPincode = '') => {
  const pincode = String(rawPincode).replace(/\D/g, '').slice(0, 6);
  if (!/^[1-9]\d{5}$/.test(pincode)) {
    throw new AppError('Please provide a valid 6-digit Indian pincode.', 400);
  }

  if (pincodeCache.has(pincode)) {
    return pincodeCache.get(pincode);
  }

  const fallbackState = inferStateFromPincodePrefix(pincode);
  try {
    const resp = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const json = await resp.json();
      const entry = Array.isArray(json) ? json[0] : null;
      const postOffices = Array.isArray(entry?.PostOffice) ? entry.PostOffice : [];
      if (entry?.Status === 'Success' && postOffices.length > 0) {
        const first = postOffices[0];
        const result = {
          pincode,
          district: first.District || '',
          state: first.State || fallbackState,
          block: first.Block && first.Block !== 'NA' ? first.Block : '',
          division: first.Division || '',
          postOffice: first.Name || '',
          source: 'INDIA_POST',
        };
        pincodeCache.set(pincode, result);
        return result;
      }
    }
  } catch {
    // Graceful fallback to local state prefix mapping
  }

  const fallbackResult = {
    pincode,
    district: '',
    state: fallbackState,
    block: '',
    division: '',
    postOffice: '',
    source: 'PREFIX_FALLBACK',
  };
  return fallbackResult;
};

const normalizePhone = (raw = '') => {
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length > 10) return digits.slice(-10);
  return digits;
};

const readSavedContacts = async () => {
  const row = await prisma.setting.findUnique({ where: { key: CONTACTS_SETTING_KEY } });
  if (!row || !row.value) return [];
  try {
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeSavedContacts = async (contacts) => {
  const value = JSON.stringify(contacts);
  await prisma.setting.upsert({
    where: { key: CONTACTS_SETTING_KEY },
    update: { value, group: 'billing' },
    create: { key: CONTACTS_SETTING_KEY, value, group: 'billing' },
  });
};

const findLatestAddressByPhone = async (cleanPhone) => {
  if (!cleanPhone || cleanPhone.length < 10) return null;
  const ord = await prisma.order.findFirst({
    where: { shippingPhone: { endsWith: cleanPhone } },
    orderBy: { createdAt: 'desc' },
    select: {
      shippingName: true,
      shippingPhone: true,
      shippingAddressLine1: true,
      shippingAddressLine2: true,
      shippingLandmark: true,
      shippingCity: true,
      shippingState: true,
      shippingPincode: true,
    },
  });
  if (ord) {
    return {
      shippingName: ord.shippingName,
      shippingPhone: cleanPhone,
      shippingAddressLine1: ord.shippingAddressLine1,
      shippingAddressLine2: ord.shippingAddressLine2 || '',
      shippingLandmark: ord.shippingLandmark || '',
      shippingCity: ord.shippingCity,
      shippingState: ord.shippingState,
      shippingPincode: ord.shippingPincode,
    };
  }

  const user = await prisma.user.findFirst({
    where: { phone: { endsWith: cleanPhone } },
    select: {
      profile: { select: { firstName: true, lastName: true } },
      addresses: { take: 1, orderBy: { isDefault: 'desc' } },
    },
  });
  const a = user?.addresses?.[0];
  if (a) {
    const fullName = [user.profile?.firstName, user.profile?.lastName].filter(Boolean).join(' ').trim();
    return {
      shippingName: a.fullName || fullName,
      shippingPhone: cleanPhone,
      shippingAddressLine1: a.addressLine1,
      shippingAddressLine2: a.addressLine2 || '',
      shippingLandmark: a.landmark || '',
      shippingCity: a.city,
      shippingState: a.state,
      shippingPincode: a.pincode,
    };
  }
  return null;
};

const upsertSavedContact = async ({ name, phone, lastAddress = null }) => {
  const cleanPhone = normalizePhone(phone);
  const cleanName = String(name || '').trim();
  if (!cleanPhone || cleanPhone.length < 10) return null;

  const existing = await readSavedContacts();
  const idx = existing.findIndex((c) => normalizePhone(c.phone) === cleanPhone);
  let resolvedAddress = lastAddress || (idx >= 0 ? existing[idx].lastAddress : null);
  if (!resolvedAddress) {
    resolvedAddress = await findLatestAddressByPhone(cleanPhone);
  }

  const entry = {
    id: idx >= 0 ? existing[idx].id : `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName || (idx >= 0 ? existing[idx].name : cleanPhone),
    phone: cleanPhone,
    lastAddress: resolvedAddress,
    updatedAt: new Date().toISOString(),
  };

  if (idx >= 0) {
    existing[idx] = entry;
  } else {
    existing.unshift(entry);
  }

  await writeSavedContacts(existing.slice(0, 3000));
  return entry;
};

/**
 * List merged Phone Contacts + Store Customers + Past WhatsApp Buyers
 */
const listContacts = async () => {
  const [savedContacts, customers, recentOrders] = await Promise.all([
    readSavedContacts(),
    prisma.user.findMany({
      where: { role: 'CUSTOMER' },
      take: 300,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        phone: true,
        email: true,
        profile: { select: { firstName: true, lastName: true } },
        addresses: { take: 1, orderBy: { isDefault: 'desc' } },
      },
    }),
    prisma.order.findMany({
      take: 300,
      orderBy: { createdAt: 'desc' },
      select: {
        shippingName: true,
        shippingPhone: true,
        shippingAddressLine1: true,
        shippingAddressLine2: true,
        shippingLandmark: true,
        shippingCity: true,
        shippingState: true,
        shippingPincode: true,
      },
    }),
  ]);

  const byPhone = new Map();

  for (const c of savedContacts) {
    const clean = normalizePhone(c.phone);
    if (!clean) continue;
    byPhone.set(clean, {
      id: c.id,
      name: c.name || clean,
      phone: clean,
      source: 'PHONE_CONTACT',
      lastAddress: c.lastAddress || null,
      saved: true,
    });
  }

  for (const ord of recentOrders) {
    const clean = normalizePhone(ord.shippingPhone);
    if (!clean || clean.length < 10) continue;
    const addr = {
      shippingName: ord.shippingName,
      shippingPhone: clean,
      shippingAddressLine1: ord.shippingAddressLine1,
      shippingAddressLine2: ord.shippingAddressLine2 || '',
      shippingLandmark: ord.shippingLandmark || '',
      shippingCity: ord.shippingCity,
      shippingState: ord.shippingState,
      shippingPincode: ord.shippingPincode,
    };
    if (byPhone.has(clean)) {
      const cur = byPhone.get(clean);
      if (!cur.lastAddress) cur.lastAddress = addr;
    } else {
      byPhone.set(clean, {
        id: `ord_${clean}`,
        name: ord.shippingName || clean,
        phone: clean,
        source: 'ORDER_HISTORY',
        lastAddress: addr,
        saved: false,
      });
    }
  }

  for (const u of customers) {
    const clean = normalizePhone(u.phone || u.addresses?.[0]?.phone);
    if (!clean || clean.length < 10) continue;
    const fullName = [u.profile?.firstName, u.profile?.lastName].filter(Boolean).join(' ').trim();
    const a = u.addresses?.[0];
    const custAddr = a
      ? {
          shippingName: a.fullName || fullName,
          shippingPhone: clean,
          shippingAddressLine1: a.addressLine1,
          shippingAddressLine2: a.addressLine2 || '',
          shippingLandmark: a.landmark || '',
          shippingCity: a.city,
          shippingState: a.state,
          shippingPincode: a.pincode,
        }
      : null;

    if (byPhone.has(clean)) {
      const cur = byPhone.get(clean);
      if (!cur.lastAddress && custAddr) cur.lastAddress = custAddr;
      continue;
    }

    byPhone.set(clean, {
      id: `usr_${u.id}`,
      name: fullName || a?.fullName || clean,
      phone: clean,
      source: 'CUSTOMER',
      lastAddress: custAddr,
      saved: false,
    });
  }

  return Array.from(byPhone.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
};

const importContacts = async (incoming = []) => {
  if (!Array.isArray(incoming) || incoming.length === 0) {
    throw new AppError('No contacts provided to import.', 400);
  }

  const existing = await readSavedContacts();
  const map = new Map();
  for (const c of existing) {
    const clean = normalizePhone(c.phone);
    if (clean) map.set(clean, c);
  }

  let added = 0;
  let updated = 0;
  for (const item of incoming) {
    const clean = normalizePhone(item.phone);
    const name = String(item.name || '').trim();
    if (!clean || clean.length < 10) continue;

    if (map.has(clean)) {
      const prev = map.get(clean);
      if (name && name !== prev.name) {
        map.set(clean, { ...prev, name, updatedAt: new Date().toISOString() });
        updated++;
      }
    } else {
      map.set(clean, {
        id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: name || clean,
        phone: clean,
        lastAddress: null,
        updatedAt: new Date().toISOString(),
      });
      added++;
    }
  }

  const merged = Array.from(map.values()).slice(0, 3000);
  await writeSavedContacts(merged);
  return { total: merged.length, added, updated };
};

const deleteContact = async (contactId) => {
  const existing = await readSavedContacts();
  const filtered = existing.filter((c) => c.id !== contactId);
  await writeSavedContacts(filtered);
  return { deleted: existing.length - filtered.length };
};

const getOrCreateCustomProduct = async (tx) => {
  let prod = await tx.product.findUnique({ where: { slug: CUSTOM_PRODUCT_SLUG } });
  if (!prod) {
    prod = await tx.product.create({
      data: {
        name: 'WhatsApp Custom Order Item',
        slug: CUSTOM_PRODUCT_SLUG,
        sku: CUSTOM_PRODUCT_SKU,
        mrp: 0,
        sellingPrice: 0,
        gstRate: 5,
        isActive: false,
        stockQuantity: 999999,
      },
    });
  }
  return prod;
};

/**
 * Create a WhatsApp Custom Billing Order (saved as CONFIRMED so it counts in Orders to be Shipped)
 */
const assertLocalStockForUnbarcodedItems = (itemsToVerify = []) => {
  for (const it of itemsToVerify) {
    if (!it.product?.id) continue;
    const hasBarcode = Boolean(
      (it.variant?.barcode && String(it.variant.barcode).trim()) ||
        (it.product?.barcode && String(it.product.barcode).trim())
    );
    if (!hasBarcode) {
      const avail = it.variant ? it.variant.stockQuantity ?? 0 : it.product.stockQuantity ?? 0;
      if (avail < it.quantity) {
        const shadeLabel = it.variant?.variantValue ? ` (${it.variant.variantValue})` : '';
        throw new AppError(
          `Insufficient stock for "${it.product.name}"${shadeLabel}. Only ${avail} piece(s) available in store inventory.`,
          400
        );
      }
    }
  }
};

const createWhatsAppOrder = async (payload = {}, adminUserId = null) => {
  const {
    shippingName,
    shippingPhone,
    shippingAddressLine1,
    shippingAddressLine2 = '',
    shippingLandmark = '',
    shippingCity,
    shippingState = 'Maharashtra',
    shippingPincode,
    items = [],
    discountAmount = 0,
    shippingAmount = 0,
    paymentChannel = 'UPI / GPay / PhonePe',
    paymentStatus = 'PAID',
    utrNumber = '',
    paymentScreenshotUrl = '',
    notes = '',
    deductStock = true,
    saveContact = true,
    linkedUpiEventId = '',
  } = payload;

  if (!shippingName || !String(shippingName).trim()) {
    throw new AppError('Customer name is required.', 400);
  }
  const cleanPhone = normalizePhone(shippingPhone);
  if (!cleanPhone || cleanPhone.length < 10) {
    throw new AppError('Valid 10-digit customer phone number is required.', 400);
  }
  if (!shippingAddressLine1 || !String(shippingAddressLine1).trim()) {
    throw new AppError('Customer delivery address is required.', 400);
  }
  if (!shippingCity || !String(shippingCity).trim()) {
    throw new AppError('City / District is required.', 400);
  }
  if (!shippingPincode || !/^\d{6}$/.test(String(shippingPincode).trim())) {
    throw new AppError('Valid 6-digit pincode is required.', 400);
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('Please add at least one product to the bill.', 400);
  }

  const parsedItems = items.map((item, idx) => {
    const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
    const price = parseFloat(item.unitPrice);
    if (!Number.isFinite(price) || price < 0) {
      throw new AppError(`Invalid price for item #${idx + 1}.`, 400);
    }
    const lineTotal = +(qty * price).toFixed(2);
    const gstAmount = +(lineTotal - lineTotal / 1.05).toFixed(2);
    return {
      productId: item.productId ? parseInt(item.productId, 10) : null,
      variantId: item.variantId ? parseInt(item.variantId, 10) : null,
      erpProductId: item.erpProductId ? String(item.erpProductId).trim() : null,
      erpVariantId: item.erpVariantId ? String(item.erpVariantId).trim() : null,
      barcode: item.barcode ? String(item.barcode).trim() : null,
      erpSku: item.erpSku ? String(item.erpSku).trim() : null,
      productName: String(item.productName || 'Handloom Saree').trim(),
      productSku: String(item.productSku || `WA-${idx + 1}`).trim(),
      variantLabel: item.variantLabel ? String(item.variantLabel).trim() : '',
      imageUrl: item.imageUrl ? String(item.imageUrl).trim() : '',
      quantity: qty,
      unitPrice: +price.toFixed(2),
      gstAmount,
      total: lineTotal,
    };
  });

  const subtotal = +parsedItems.reduce((sum, it) => sum + it.total, 0).toFixed(2);
  const disc = Math.max(0, parseFloat(discountAmount) || 0);
  const ship = Math.max(0, parseFloat(shippingAmount) || 0);
  const gstSum = +parsedItems.reduce((sum, it) => sum + it.gstAmount, 0).toFixed(2);
  const totalAmount = Math.max(0, +(subtotal - disc + ship).toFixed(2));

  const isCod = /cod|cash on delivery/i.test(paymentChannel);
  const dbPaymentMethod = isCod ? 'COD' : 'RAZORPAY';
  const dbPaymentStatus = isCod ? 'PENDING' : paymentStatus === 'PENDING' ? 'PENDING' : 'PAID';

  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  const orderNumber = `SW-WA-${stamp}-${rand}`;

  if (deductStock) {
    const itemsToVerify = [];
    for (const item of parsedItems) {
      if (item.productId && item.productSku !== CUSTOM_PRODUCT_SKU) {
        const [product, variant] = await Promise.all([
          prisma.product.findUnique({ where: { id: item.productId } }),
          item.variantId ? prisma.productVariant.findUnique({ where: { id: item.variantId } }) : null,
        ]);
        if (product) {
          itemsToVerify.push({ product, variant, quantity: item.quantity, productName: item.productName });
          continue;
        }
      }
      if (item.erpVariantId || item.barcode) {
        itemsToVerify.push({
          product: {
            name: item.productName,
            barcode: item.barcode,
            erpVariantId: item.erpVariantId,
            sku: item.erpSku || item.productSku,
          },
          variant: null,
          quantity: item.quantity,
          productName: item.productName,
        });
      }
    }
    if (itemsToVerify.length > 0) {
      await erpSyncService.verifyLiveStock(itemsToVerify);
      assertLocalStockForUnbarcodedItems(itemsToVerify);
    }
  }

  const createdOrder = await prisma.$transaction(async (tx) => {
    let customProduct = null;
    const resolvedItems = [];

    for (const item of parsedItems) {
      let targetProductId = item.productId;
      let targetVariantId = item.variantId;

      if (targetProductId) {
        const exists = await tx.product.findUnique({ where: { id: targetProductId } });
        if (!exists) {
          targetProductId = null;
          targetVariantId = null;
        }
      }

      if (!targetProductId) {
        if (!customProduct) customProduct = await getOrCreateCustomProduct(tx);
        targetProductId = customProduct.id;
        targetVariantId = null;
      }

      if (targetVariantId) {
        const vExists = await tx.productVariant.findUnique({ where: { id: targetVariantId } });
        if (!vExists) targetVariantId = null;
      }

      resolvedItems.push({
        ...item,
        productId: targetProductId,
        variantId: targetVariantId,
      });
    }

    const meta = {
      source: 'WHATSAPP_BILLING',
      paymentChannel,
      utrNumber: utrNumber ? String(utrNumber).trim() : '',
      paymentScreenshotUrl: paymentScreenshotUrl ? String(paymentScreenshotUrl).trim() : '',
      linkedUpiEventId: linkedUpiEventId ? String(linkedUpiEventId).trim() : '',
      erpItems: resolvedItems
        .filter((it) => it.erpVariantId || it.barcode)
        .map((it) => ({
          erpProductId: it.erpProductId || null,
          erpVariantId: it.erpVariantId || null,
          barcode: it.barcode || null,
          sku: it.erpSku || it.productSku || null,
          quantity: it.quantity,
        })),
      itemImages: resolvedItems.map((it) => ({
        imageUrl: it.imageUrl || '',
        variantLabel: it.variantLabel || '',
      })),
    };

    const humanNote = [
      'WhatsApp Billing Order',
      paymentChannel ? `Payment: ${paymentChannel}` : '',
      utrNumber ? `Ref/UTR: ${utrNumber}` : '',
      notes ? `Note: ${notes}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    const adminNotes = `${humanNote}\n${WA_META_START}${JSON.stringify(meta)}${WA_META_END}`;

    const order = await tx.order.create({
      data: {
        orderNumber,
        status: 'CONFIRMED',
        confirmedAt: now,
        shippingName: String(shippingName).trim(),
        shippingPhone: cleanPhone,
        shippingAddressLine1: String(shippingAddressLine1).trim(),
        shippingAddressLine2: shippingAddressLine2 ? String(shippingAddressLine2).trim() : null,
        shippingLandmark: shippingLandmark ? String(shippingLandmark).trim() : null,
        shippingCity: String(shippingCity).trim(),
        shippingState: String(shippingState || 'Maharashtra').trim(),
        shippingPincode: String(shippingPincode).trim(),
        subtotal,
        discountAmount: disc,
        shippingAmount: ship,
        gstAmount: gstSum,
        totalAmount,
        paymentMethod: dbPaymentMethod,
        paymentStatus: dbPaymentStatus,
        notes: notes ? String(notes).trim() : 'Booked via WhatsApp Admin Billing',
        adminNotes,
        items: {
          create: resolvedItems.map((it) => ({
            productId: it.productId,
            variantId: it.variantId,
            productName: it.variantLabel ? `${it.productName} (${it.variantLabel})` : it.productName,
            productSku: it.productSku,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
            gstAmount: it.gstAmount,
            total: it.total,
          })),
        },
        payments: {
          create: {
            amount: totalAmount,
            currency: 'INR',
            status: dbPaymentStatus === 'PAID' ? 'CAPTURED' : 'CREATED',
            method: paymentChannel,
            rawResponse: {
              source: 'WHATSAPP_BILLING',
              createdByAdminId: adminUserId,
              paymentChannel,
              utrNumber: meta.utrNumber,
              paymentScreenshotUrl: meta.paymentScreenshotUrl,
            },
          },
        },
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

    if (deductStock) {
      for (const it of resolvedItems) {
        if (customProduct && it.productId === customProduct.id) continue;

        if (it.variantId) {
          const v = await tx.productVariant.findUnique({ where: { id: it.variantId } });
          if (v && v.stockQuantity > 0) {
            const dec = Math.min(v.stockQuantity, it.quantity);
            await tx.productVariant.update({
              where: { id: it.variantId },
              data: { stockQuantity: { decrement: dec } },
            });
          }
        }

        const p = await tx.product.findUnique({ where: { id: it.productId } });
        if (p && p.stockQuantity > 0) {
          const dec = Math.min(p.stockQuantity, it.quantity);
          const updatedProd = await tx.product.update({
            where: { id: it.productId },
            data: { stockQuantity: { decrement: dec } },
          });
          await tx.inventory.updateMany({
            where: { productId: it.productId, quantity: { gte: dec } },
            data: { quantity: { decrement: dec } },
          });
          await tx.inventoryMovement.create({
            data: {
              productId: it.productId,
              variantId: it.variantId,
              movementType: 'SALE',
              quantity: dec,
              balanceAfter: updatedProd.stockQuantity,
              referenceType: 'WHATSAPP_BILLING',
              referenceId: order.id,
              createdById: adminUserId,
              notes: `WhatsApp bill #${orderNumber}`,
            },
          });
        }
      }
    }

    return order;
  });

  if (saveContact) {
    await upsertSavedContact({
      name: shippingName,
      phone: cleanPhone,
      lastAddress: {
        shippingName: String(shippingName).trim(),
        shippingPhone: cleanPhone,
        shippingAddressLine1: String(shippingAddressLine1).trim(),
        shippingAddressLine2: shippingAddressLine2 ? String(shippingAddressLine2).trim() : '',
        shippingLandmark: shippingLandmark ? String(shippingLandmark).trim() : '',
        shippingCity: String(shippingCity).trim(),
        shippingState: String(shippingState || 'Maharashtra').trim(),
        shippingPincode: String(shippingPincode).trim(),
      },
    });
  }

  if (linkedUpiEventId) {
    await adminUpiService.markUpiEventLinked(linkedUpiEventId, createdOrder);
  }

  if (deductStock) {
    erpSyncService
      .syncOrderStockMovement(createdOrder, 'deduct')
      .catch((err) => console.warn('ERP WhatsApp order deduct error:', err.message));
  }

  return createdOrder;
};

const getIstDateString = (offsetDays = 0) => {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000);
  return istNow.toISOString().slice(0, 10);
};

/**
 * List WhatsApp Billing orders for quick history, date filtering & batch label printing
 */
const listWhatsAppOrders = async (query = {}) => {
  const limitVal = typeof query === 'object' ? query.limit : query;
  const take = Math.min(200, Math.max(1, parseInt(limitVal, 10) || 50));

  const where = {
    OR: [
      { orderNumber: { startsWith: 'SW-WA-' } },
      { adminNotes: { contains: WA_META_START } },
    ],
  };

  let targetDay = null;
  if (query?.dateFilter === 'today') targetDay = getIstDateString(0);
  else if (query?.dateFilter === 'yesterday') targetDay = getIstDateString(-1);
  else if (query?.date && /^\d{4}-\d{2}-\d{2}$/.test(String(query.date).trim())) {
    targetDay = String(query.date).trim();
  }

  if (targetDay) {
    where.createdAt = {
      gte: new Date(`${targetDay}T00:00:00+05:30`),
      lte: new Date(`${targetDay}T23:59:59.999+05:30`),
    };
  }

  return prisma.order.findMany({
    where,
    take,
    orderBy: { createdAt: 'desc' },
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
};

const updateWhatsAppOrder = async (orderIdRaw, payload = {}, adminUserId = null) => {
  const orderId = parseInt(orderIdRaw, 10);
  if (!orderId) throw new AppError('Invalid order ID.', 400);

  const {
    shippingName,
    shippingPhone,
    shippingAddressLine1,
    shippingAddressLine2 = '',
    shippingLandmark = '',
    shippingCity,
    shippingState = 'Maharashtra',
    shippingPincode,
    items = [],
    discountAmount = 0,
    shippingAmount = 0,
    paymentChannel = 'UPI / GPay / PhonePe',
    paymentStatus = 'PAID',
    utrNumber = '',
    paymentScreenshotUrl = '',
    notes = '',
    deductStock = true,
    saveContact = true,
    linkedUpiEventId = '',
  } = payload;

  if (!shippingName || !String(shippingName).trim()) {
    throw new AppError('Customer name is required.', 400);
  }
  const cleanPhone = normalizePhone(shippingPhone);
  if (!cleanPhone || cleanPhone.length < 10) {
    throw new AppError('Valid 10-digit customer phone number is required.', 400);
  }
  if (!shippingAddressLine1 || !String(shippingAddressLine1).trim()) {
    throw new AppError('Customer delivery address is required.', 400);
  }
  if (!shippingCity || !String(shippingCity).trim()) {
    throw new AppError('City / District is required.', 400);
  }
  if (!shippingPincode || !/^\d{6}$/.test(String(shippingPincode).trim())) {
    throw new AppError('Valid 6-digit pincode is required.', 400);
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('Please add at least one product to the bill.', 400);
  }

  const parsedItems = items.map((item, idx) => {
    const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
    const price = parseFloat(item.unitPrice);
    if (!Number.isFinite(price) || price < 0) {
      throw new AppError(`Invalid price for item #${idx + 1}.`, 400);
    }
    const lineTotal = +(qty * price).toFixed(2);
    const gstAmount = +(lineTotal - lineTotal / 1.05).toFixed(2);
    return {
      productId: item.productId ? parseInt(item.productId, 10) : null,
      variantId: item.variantId ? parseInt(item.variantId, 10) : null,
      erpProductId: item.erpProductId ? String(item.erpProductId).trim() : null,
      erpVariantId: item.erpVariantId ? String(item.erpVariantId).trim() : null,
      barcode: item.barcode ? String(item.barcode).trim() : null,
      erpSku: item.erpSku ? String(item.erpSku).trim() : null,
      productName: String(item.productName || 'Handloom Saree').trim(),
      productSku: String(item.productSku || `WA-${idx + 1}`).trim(),
      variantLabel: item.variantLabel ? String(item.variantLabel).trim() : '',
      imageUrl: item.imageUrl ? String(item.imageUrl).trim() : '',
      quantity: qty,
      unitPrice: +price.toFixed(2),
      gstAmount,
      total: lineTotal,
    };
  });

  const subtotal = +parsedItems.reduce((sum, it) => sum + it.total, 0).toFixed(2);
  const disc = Math.max(0, parseFloat(discountAmount) || 0);
  const ship = Math.max(0, parseFloat(shippingAmount) || 0);
  const gstSum = +parsedItems.reduce((sum, it) => sum + it.gstAmount, 0).toFixed(2);
  const totalAmount = Math.max(0, +(subtotal - disc + ship).toFixed(2));

  const isCod = /cod|cash on delivery/i.test(paymentChannel);
  const dbPaymentMethod = isCod ? 'COD' : 'RAZORPAY';
  const dbPaymentStatus = isCod ? 'PENDING' : paymentStatus === 'PENDING' ? 'PENDING' : 'PAID';

  const preExistingOrder = await prisma.order.findUnique({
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
  if (!preExistingOrder) throw new AppError('Order not found.', 404);

  const priorErpDeductLog = await prisma.integrationLog.findFirst({
    where: {
      service: 'ERP',
      referenceType: 'ORDER',
      referenceId: orderId,
      status: 'SUCCESS',
      action: { in: ['STOCK_DEDUCT', 'STOCK_RESTORE'] },
    },
    orderBy: { id: 'desc' },
  });
  const hadPriorErpDeduct = priorErpDeductLog?.action === 'STOCK_DEDUCT';

  if (deductStock) {
    const itemsToVerify = [];
    for (const item of parsedItems) {
      if (item.productId && item.productSku !== CUSTOM_PRODUCT_SKU) {
        const [product, variant] = await Promise.all([
          prisma.product.findUnique({ where: { id: item.productId } }),
          item.variantId ? prisma.productVariant.findUnique({ where: { id: item.variantId } }) : null,
        ]);
        if (product) {
          itemsToVerify.push({ product, variant, quantity: item.quantity, productName: item.productName });
          continue;
        }
      }
      if (item.erpVariantId || item.barcode) {
        itemsToVerify.push({
          product: {
            name: item.productName,
            barcode: item.barcode,
            erpVariantId: item.erpVariantId,
            sku: item.erpSku || item.productSku,
          },
          variant: null,
          quantity: item.quantity,
          productName: item.productName,
        });
      }
    }
    if (itemsToVerify.length > 0) {
      await erpSyncService.verifyLiveStock(itemsToVerify);
    }
  }

  const updatedOrder = await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true, payments: true },
    });
    if (!existing) throw new AppError('Order not found.', 404);

    // Restore any previously deducted inventory for this WhatsApp billing order
    const priorMovements = await tx.inventoryMovement.findMany({
      where: {
        referenceType: 'WHATSAPP_BILLING',
        referenceId: existing.id,
        movementType: 'SALE',
      },
    });
    for (const mv of priorMovements) {
      if (mv.variantId) {
        await tx.productVariant.updateMany({
          where: { id: mv.variantId },
          data: { stockQuantity: { increment: mv.quantity } },
        });
      }
      await tx.product.updateMany({
        where: { id: mv.productId },
        data: { stockQuantity: { increment: mv.quantity } },
      });
      await tx.inventory.updateMany({
        where: { productId: mv.productId },
        data: { quantity: { increment: mv.quantity } },
      });
    }
    if (priorMovements.length > 0) {
      await tx.inventoryMovement.deleteMany({
        where: { id: { in: priorMovements.map((m) => m.id) } },
      });
    }

    let customProduct = null;
    const resolvedItems = [];
    for (const item of parsedItems) {
      let targetProductId = item.productId;
      let targetVariantId = item.variantId;

      if (targetProductId) {
        const exists = await tx.product.findUnique({ where: { id: targetProductId } });
        if (!exists) {
          targetProductId = null;
          targetVariantId = null;
        }
      }

      if (!targetProductId) {
        if (!customProduct) customProduct = await getOrCreateCustomProduct(tx);
        targetProductId = customProduct.id;
        targetVariantId = null;
      }

      if (targetVariantId) {
        const vExists = await tx.productVariant.findUnique({ where: { id: targetVariantId } });
        if (!vExists) targetVariantId = null;
      }

      resolvedItems.push({
        ...item,
        productId: targetProductId,
        variantId: targetVariantId,
      });
    }

    const prevMeta = (() => {
      const notesStr = existing.adminNotes || '';
      const s = notesStr.indexOf(WA_META_START);
      const e = notesStr.indexOf(WA_META_END);
      if (s === -1 || e === -1 || e <= s) return null;
      try {
        return JSON.parse(notesStr.slice(s + WA_META_START.length, e).trim());
      } catch {
        return null;
      }
    })();

    const meta = {
      source: 'WHATSAPP_BILLING',
      paymentChannel,
      utrNumber: utrNumber ? String(utrNumber).trim() : '',
      paymentScreenshotUrl: paymentScreenshotUrl ? String(paymentScreenshotUrl).trim() : '',
      linkedUpiEventId: linkedUpiEventId ? String(linkedUpiEventId).trim() : '',
      ...(prevMeta?.labelPrintedAt ? { labelPrintedAt: prevMeta.labelPrintedAt } : {}),
      erpItems: resolvedItems
        .filter((it) => it.erpVariantId || it.barcode)
        .map((it) => ({
          erpProductId: it.erpProductId || null,
          erpVariantId: it.erpVariantId || null,
          barcode: it.barcode || null,
          sku: it.erpSku || it.productSku || null,
          quantity: it.quantity,
        })),
      itemImages: resolvedItems.map((it) => ({
        imageUrl: it.imageUrl || '',
        variantLabel: it.variantLabel || '',
      })),
    };

    const humanNote = [
      'WhatsApp Billing Order',
      paymentChannel ? `Payment: ${paymentChannel}` : '',
      utrNumber ? `Ref/UTR: ${utrNumber}` : '',
      notes ? `Note: ${notes}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    const adminNotes = `${humanNote}\n${WA_META_START}${JSON.stringify(meta)}${WA_META_END}`;

    await tx.orderItem.deleteMany({ where: { orderId: existing.id } });

    const order = await tx.order.update({
      where: { id: existing.id },
      data: {
        shippingName: String(shippingName).trim(),
        shippingPhone: cleanPhone,
        shippingAddressLine1: String(shippingAddressLine1).trim(),
        shippingAddressLine2: shippingAddressLine2 ? String(shippingAddressLine2).trim() : null,
        shippingLandmark: shippingLandmark ? String(shippingLandmark).trim() : null,
        shippingCity: String(shippingCity).trim(),
        shippingState: String(shippingState || 'Maharashtra').trim(),
        shippingPincode: String(shippingPincode).trim(),
        subtotal,
        discountAmount: disc,
        shippingAmount: ship,
        gstAmount: gstSum,
        totalAmount,
        paymentMethod: dbPaymentMethod,
        paymentStatus: dbPaymentStatus,
        notes: notes ? String(notes).trim() : 'Booked via WhatsApp Admin Billing',
        adminNotes,
        items: {
          create: resolvedItems.map((it) => ({
            productId: it.productId,
            variantId: it.variantId,
            productName: it.variantLabel ? `${it.productName} (${it.variantLabel})` : it.productName,
            productSku: it.productSku,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
            gstAmount: it.gstAmount,
            total: it.total,
          })),
        },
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

    const primaryPayment = existing.payments?.[0];
    if (primaryPayment) {
      await tx.payment.update({
        where: { id: primaryPayment.id },
        data: {
          amount: totalAmount,
          status: dbPaymentStatus === 'PAID' ? 'CAPTURED' : 'CREATED',
          method: paymentChannel,
          rawResponse: {
            source: 'WHATSAPP_BILLING',
            updatedByAdminId: adminUserId,
            paymentChannel,
            utrNumber: meta.utrNumber,
            paymentScreenshotUrl: meta.paymentScreenshotUrl,
          },
        },
      });
    }

    if (deductStock) {
      for (const it of resolvedItems) {
        if (customProduct && it.productId === customProduct.id) continue;

        if (it.variantId) {
          const v = await tx.productVariant.findUnique({ where: { id: it.variantId } });
          if (v && v.stockQuantity > 0) {
            const dec = Math.min(v.stockQuantity, it.quantity);
            await tx.productVariant.update({
              where: { id: it.variantId },
              data: { stockQuantity: { decrement: dec } },
            });
          }
        }

        const p = await tx.product.findUnique({ where: { id: it.productId } });
        if (p && p.stockQuantity > 0) {
          const dec = Math.min(p.stockQuantity, it.quantity);
          const updatedProd = await tx.product.update({
            where: { id: it.productId },
            data: { stockQuantity: { decrement: dec } },
          });
          await tx.inventory.updateMany({
            where: { productId: it.productId, quantity: { gte: dec } },
            data: { quantity: { decrement: dec } },
          });
          await tx.inventoryMovement.create({
            data: {
              productId: it.productId,
              variantId: it.variantId,
              movementType: 'SALE',
              quantity: dec,
              balanceAfter: updatedProd.stockQuantity,
              referenceType: 'WHATSAPP_BILLING',
              referenceId: order.id,
              createdById: adminUserId,
              notes: `WhatsApp bill #${existing.orderNumber} (edited)`,
            },
          });
        }
      }
    }

    return order;
  });

  if (saveContact) {
    await upsertSavedContact({
      name: shippingName,
      phone: cleanPhone,
      lastAddress: {
        shippingName: String(shippingName).trim(),
        shippingPhone: cleanPhone,
        shippingAddressLine1: String(shippingAddressLine1).trim(),
        shippingAddressLine2: shippingAddressLine2 ? String(shippingAddressLine2).trim() : '',
        shippingLandmark: shippingLandmark ? String(shippingLandmark).trim() : '',
        shippingCity: String(shippingCity).trim(),
        shippingState: String(shippingState || 'Maharashtra').trim(),
        shippingPincode: String(shippingPincode).trim(),
      },
    });
  }

  if (linkedUpiEventId) {
    await adminUpiService.markUpiEventLinked(linkedUpiEventId, updatedOrder);
  }

  if (hadPriorErpDeduct && preExistingOrder?.items?.length > 0) {
    const priorItems = preExistingOrder.items
      .filter((it) => it.productSku !== CUSTOM_PRODUCT_SKU)
      .map((it) => ({
        erpVariantId: it.variant?.erpVariantId || it.product?.erpVariantId || null,
        barcode: it.variant?.barcode || it.product?.barcode || null,
        sku: it.variant?.sku || it.productSku || it.product?.sku || null,
        quantity: it.quantity,
      }));
    const prevOrderMeta = parseWaMetaFromNotes(preExistingOrder.adminNotes || '').meta;
    if (Array.isArray(prevOrderMeta?.erpItems)) {
      for (const ei of prevOrderMeta.erpItems) {
        if (!ei || (!ei.erpVariantId && !ei.barcode && !ei.sku)) continue;
        const already = priorItems.some(
          (p) =>
            (ei.erpVariantId && p.erpVariantId === ei.erpVariantId) ||
            (ei.barcode && p.barcode === ei.barcode)
        );
        if (!already) priorItems.push(ei);
      }
    }
    if (priorItems.length > 0) {
      await erpSyncService
        .syncExplicitStockMovement(updatedOrder.id, 'restore', priorItems)
        .catch((err) => console.warn('ERP WhatsApp edit restore error:', err.message));
    }
  }
  if (deductStock) {
    erpSyncService
      .syncOrderStockMovement(updatedOrder, 'deduct', { force: true })
      .catch((err) => console.warn('ERP WhatsApp edit deduct error:', err.message));
  }

  return updatedOrder;
};

const parseWaMetaFromNotes = (adminNotes = '') => {
  if (!adminNotes || typeof adminNotes !== 'string') {
    return { meta: null, cleanNotes: '' };
  }
  const s = adminNotes.indexOf(WA_META_START);
  const e = adminNotes.indexOf(WA_META_END);
  if (s === -1 || e === -1 || e <= s) {
    return { meta: null, cleanNotes: adminNotes.trim() };
  }
  const jsonStr = adminNotes.slice(s + WA_META_START.length, e).trim();
  const cleanNotes = (adminNotes.slice(0, s) + adminNotes.slice(e + WA_META_END.length)).trim();
  try {
    return { meta: JSON.parse(jsonStr), cleanNotes };
  } catch {
    return { meta: null, cleanNotes };
  }
};

const serializeWaMetaToNotes = (meta, cleanNotes = '') => {
  const payload = `${WA_META_START}${JSON.stringify(meta)}${WA_META_END}`;
  return cleanNotes ? `${cleanNotes.trim()}\n${payload}` : payload;
};

/**
 * Record shipping label print timestamp (`labelPrintedAt`) so uploaded WhatsApp bill photos
 * are automatically cleaned 50 days after printing while keeping customer addresses forever.
 */
const markLabelsPrinted = async (orderIds = []) => {
  const ids = Array.from(
    new Set(
      (Array.isArray(orderIds) ? orderIds : [orderIds])
        .map((x) => parseInt(x, 10))
        .filter((x) => Number.isFinite(x) && x > 0)
    )
  );
  if (ids.length === 0) return [];

  const orders = await prisma.order.findMany({
    where: { id: { in: ids } },
    select: { id: true, orderNumber: true, adminNotes: true },
  });

  const nowIso = new Date().toISOString();
  const updatedList = [];

  for (const ord of orders) {
    const { meta, cleanNotes } = parseWaMetaFromNotes(ord.adminNotes || '');
    const printedAt = meta?.labelPrintedAt || nowIso;
    if (!meta || !meta.labelPrintedAt) {
      const nextMeta = {
        ...(meta || { source: ord.orderNumber?.startsWith('SW-WA-') ? 'WHATSAPP_BILLING' : 'STORE_ORDER' }),
        labelPrintedAt: printedAt,
      };
      await prisma.order.update({
        where: { id: ord.id },
        data: { adminNotes: serializeWaMetaToNotes(nextMeta, cleanNotes) },
      });
    }
    updatedList.push({ id: ord.id, labelPrintedAt: printedAt });
  }

  return updatedList;
};

const extractUploadBaseName = (url = '') => {
  if (!url || typeof url !== 'string') return '';
  const clean = url.split('?')[0].trim();
  if (!clean.includes('/uploads/') && !path.basename(clean).startsWith('swarada_')) return '';
  return path.basename(clean);
};

/**
 * Delete uploaded WhatsApp billing photos (item photos & payment screenshot)
 * once 50 days have elapsed after the shipping label was printed.
 * Customer names, phones, addresses, order totals & saved contacts are preserved.
 */
const cleanupExpiredWhatsAppBillPhotos = async (retentionDays = 50) => {
  const days = Math.max(1, parseInt(retentionDays, 10) || 50);
  const cutoffMs = Date.now() - days * 24 * 60 * 60 * 1000;

  const waOrders = await prisma.order.findMany({
    where: {
      OR: [
        { orderNumber: { startsWith: 'SW-WA-' } },
        { adminNotes: { contains: WA_META_START } },
      ],
    },
    include: {
      payments: { select: { id: true, rawResponse: true } },
    },
  });

  const expiredOrders = [];
  const activeWaUploadNames = new Set();

  for (const ord of waOrders) {
    const { meta, cleanNotes } = parseWaMetaFromNotes(ord.adminNotes || '');
    if (!meta) continue;

    const candidateUrls = [];
    if (Array.isArray(meta.itemImages)) {
      for (const im of meta.itemImages) {
        if (im?.imageUrl) candidateUrls.push(im.imageUrl);
      }
    }
    if (meta.paymentScreenshotUrl) candidateUrls.push(meta.paymentScreenshotUrl);
    for (const pay of ord.payments || []) {
      const shot = pay?.rawResponse?.paymentScreenshotUrl;
      if (shot) candidateUrls.push(shot);
    }

    const printedMs = meta.labelPrintedAt ? new Date(meta.labelPrintedAt).getTime() : NaN;
    const isExpired = Number.isFinite(printedMs) && printedMs <= cutoffMs;
    const hasMediaToClean = candidateUrls.length > 0 && !meta.photosCleanedAt;

    if (isExpired && hasMediaToClean) {
      expiredOrders.push({ ord, meta, cleanNotes, candidateUrls });
    } else if (!isExpired) {
      for (const u of candidateUrls) {
        const b = extractUploadBaseName(u);
        if (b) activeWaUploadNames.add(b);
      }
    }
  }

  if (expiredOrders.length === 0) {
    return { cleanedOrders: 0, deletedFiles: 0, freedBytes: 0 };
  }

  // Gather all upload filenames referenced anywhere in the catalog / storefront settings
  const [prodImages, variants, categories, banners, settings] = await Promise.all([
    prisma.productImage.findMany({ select: { url: true } }),
    prisma.productVariant.findMany({ where: { imageUrl: { not: null } }, select: { imageUrl: true } }),
    prisma.category.findMany({ where: { imageUrl: { not: null } }, select: { imageUrl: true } }),
    prisma.banner.findMany({ select: { imageUrl: true, mobileImageUrl: true } }),
    prisma.setting.findMany({
      where: { value: { contains: '/uploads/' } },
      select: { value: true },
    }),
  ]);

  const protectedNames = new Set(activeWaUploadNames);
  const addProtected = (val) => {
    if (!val || typeof val !== 'string') return;
    const b = extractUploadBaseName(val);
    if (b) protectedNames.add(b);
  };
  for (const r of prodImages) addProtected(r.url);
  for (const r of variants) addProtected(r.imageUrl);
  for (const r of categories) addProtected(r.imageUrl);
  for (const r of banners) {
    addProtected(r.imageUrl);
    addProtected(r.mobileImageUrl);
  }
  for (const s of settings) {
    const matches = String(s.value || '').match(/\/uploads\/[A-Za-z0-9._-]+/g);
    if (matches) matches.forEach(addProtected);
  }

  let cleanedOrders = 0;
  let deletedFiles = 0;
  let freedBytes = 0;
  const nowIso = new Date().toISOString();

  for (const { ord, meta, cleanNotes, candidateUrls } of expiredOrders) {
    // 1) Delete unreferenced upload files from storage
    const seenUrls = new Set(candidateUrls);
    for (const u of seenUrls) {
      const base = extractUploadBaseName(u);
      if (base && !protectedNames.has(base)) {
        const res = deleteUploadFile(u);
        deletedFiles += res.deletedFiles;
        freedBytes += res.freedBytes;
      }
    }

    // 2) Clear photo URLs inside DB metadata & payment rawResponse while preserving customer & address
    const nextMeta = {
      ...meta,
      paymentScreenshotUrl: '',
      photosCleanedAt: nowIso,
      itemImages: Array.isArray(meta.itemImages)
        ? meta.itemImages.map((im) => ({ ...im, imageUrl: '' }))
        : [],
    };

    await prisma.order.update({
      where: { id: ord.id },
      data: { adminNotes: serializeWaMetaToNotes(nextMeta, cleanNotes) },
    });

    for (const pay of ord.payments || []) {
      if (pay?.rawResponse && pay.rawResponse.paymentScreenshotUrl) {
        await prisma.payment.update({
          where: { id: pay.id },
          data: {
            rawResponse: {
              ...pay.rawResponse,
              paymentScreenshotUrl: '',
              photosCleanedAt: nowIso,
            },
          },
        });
      }
    }

    cleanedOrders++;
  }

  return { cleanedOrders, deletedFiles, freedBytes };
};

/**
 * Dispatch Center: list parcels ready for dispatch and parcels dispatched for a date (default today IST)
 */
const getDispatchSummary = async (query = {}) => {
  let targetDay = getIstDateString(0);
  if (query?.dateFilter === 'yesterday') targetDay = getIstDateString(-1);
  else if (query?.date && /^\d{4}-\d{2}-\d{2}$/.test(String(query.date).trim())) {
    targetDay = String(query.date).trim();
  }

  const startOfDay = new Date(`${targetDay}T00:00:00+05:30`);
  const endOfDay = new Date(`${targetDay}T23:59:59.999+05:30`);

  const includeRelations = {
    items: {
      include: {
        product: { include: { images: true, variants: true } },
        variant: true,
      },
    },
    shipment: true,
    payments: true,
  };

  const [readyToDispatch, dispatchedToday] = await Promise.all([
    prisma.order.findMany({
      where: {
        status: { in: ['CONFIRMED', 'PROCESSING', 'PACKED'] },
      },
      take: 250,
      orderBy: { createdAt: 'desc' },
      include: includeRelations,
    }),
    prisma.order.findMany({
      where: {
        status: { in: ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'] },
        shippedAt: { gte: startOfDay, lte: endOfDay },
      },
      take: 300,
      orderBy: { shippedAt: 'desc' },
      include: includeRelations,
    }),
  ]);

  const totalWeightKg = +dispatchedToday
    .reduce((sum, ord) => sum + (parseFloat(ord.shipment?.weight || 0) || 0), 0)
    .toFixed(2);
  const totalAmount = +dispatchedToday
    .reduce((sum, ord) => sum + (parseFloat(ord.totalAmount || 0) || 0), 0)
    .toFixed(2);

  return {
    date: targetDay,
    readyToDispatch,
    dispatchedToday,
    readyCount: readyToDispatch.length,
    dispatchedTodayCount: dispatchedToday.length,
    totalWeightKg,
    totalAmount,
  };
};

/**
 * Scan a parcel barcode (orderNumber), optionally save weight (kg), and mark it as Dispatched (SHIPPED)
 */
const scanDispatchBarcode = async (rawCode = '', rawWeightKg = null) => {
  const cleanCode = String(rawCode || '')
    .trim()
    .replace(/^#/, '')
    .trim();

  if (!cleanCode) {
    throw new AppError('Please scan or enter a parcel barcode.', 400);
  }

  const hasWeight =
    rawWeightKg !== null &&
    rawWeightKg !== undefined &&
    String(rawWeightKg).trim() !== '' &&
    Number.isFinite(parseFloat(rawWeightKg));
  const parsedWeight = hasWeight ? Math.max(0, +parseFloat(rawWeightKg).toFixed(2)) : undefined;

  const includeRelations = {
    items: {
      include: {
        product: { include: { images: true, variants: true } },
        variant: true,
      },
    },
    shipment: true,
    payments: true,
  };

  let order = await prisma.order.findFirst({
    where: { orderNumber: cleanCode },
    include: includeRelations,
  });
  if (!order) {
    order = await prisma.order.findFirst({
      where: { orderNumber: cleanCode.toUpperCase() },
      include: includeRelations,
    });
  }

  if (!order) {
    throw new AppError(`No parcel / order found for barcode "${cleanCode}".`, 404);
  }

  if (order.status === 'CANCELLED' || order.status === 'REFUNDED') {
    throw new AppError(
      `Parcel #${order.orderNumber} is ${order.status} and cannot be dispatched.`,
      400
    );
  }

  if (
    order.status === 'SHIPPED' ||
    order.status === 'OUT_FOR_DELIVERY' ||
    order.status === 'DELIVERED'
  ) {
    // If weight was supplied on a re-scan, update Shipment.weight cleanly
    if (parsedWeight !== undefined) {
      await prisma.shipment.upsert({
        where: { orderId: order.id },
        update: { weight: parsedWeight },
        create: {
          orderId: order.id,
          provider: 'Dispatch Center Scan',
          trackingNumber: order.orderNumber,
          status: 'IN_TRANSIT',
          shippedAt: order.shippedAt || new Date(),
          weight: parsedWeight,
        },
      });
      order = await prisma.order.findUnique({
        where: { id: order.id },
        include: includeRelations,
      });
    }
    return {
      order,
      alreadyDispatched: true,
      message: `Parcel #${order.orderNumber} was already marked dispatched${
        parsedWeight !== undefined ? ` (weight updated to ${parsedWeight} kg)` : ''
      }.`,
    };
  }

  const now = new Date();
  const preExistingOrder = await prisma.order.findUnique({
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
  if (!preExistingOrder) throw new AppError('Order not found.', 404);

  const priorErpDeductLog = await prisma.integrationLog.findFirst({
    where: {
      service: 'ERP',
      referenceType: 'ORDER',
      referenceId: orderId,
      status: 'SUCCESS',
      action: { in: ['STOCK_DEDUCT', 'STOCK_RESTORE'] },
    },
    orderBy: { id: 'desc' },
  });
  const hadPriorErpDeduct = priorErpDeductLog?.action === 'STOCK_DEDUCT';

  if (deductStock) {
    const itemsToVerify = [];
    for (const item of parsedItems) {
      if (!item.productId || item.productSku === CUSTOM_PRODUCT_SKU) continue;
      const [product, variant] = await Promise.all([
        prisma.product.findUnique({ where: { id: item.productId } }),
        item.variantId ? prisma.productVariant.findUnique({ where: { id: item.variantId } }) : null,
      ]);
      if (product) {
        itemsToVerify.push({ product, variant, quantity: item.quantity, productName: item.productName });
      }
    }
    if (itemsToVerify.length > 0) {
      await erpSyncService.verifyLiveStock(itemsToVerify);
      assertLocalStockForUnbarcodedItems(itemsToVerify);
    }
  }

  const updatedOrder = await prisma.$transaction(async (tx) => {
    const existingShipment = await tx.shipment.findUnique({ where: { orderId: order.id } });
    if (existingShipment) {
      await tx.shipment.update({
        where: { orderId: order.id },
        data: {
          status: 'IN_TRANSIT',
          shippedAt: existingShipment.shippedAt || now,
          ...(parsedWeight !== undefined ? { weight: parsedWeight } : {}),
        },
      });
    } else {
      await tx.shipment.create({
        data: {
          orderId: order.id,
          provider: 'Dispatch Center Scan',
          trackingNumber: order.orderNumber,
          status: 'IN_TRANSIT',
          shippedAt: now,
          ...(parsedWeight !== undefined ? { weight: parsedWeight } : {}),
        },
      });
    }

    return tx.order.update({
      where: { id: order.id },
      data: {
        status: 'SHIPPED',
        shippedAt: now,
      },
      include: includeRelations,
    });
  });

  return {
    order: updatedOrder,
    alreadyDispatched: false,
    message: `Parcel #${updatedOrder.orderNumber} marked as Dispatched${
      parsedWeight !== undefined ? ` (${parsedWeight} kg)` : ''
    }!`,
  };
};

/**
 * Add or update parcel weight (in kg) on any dispatched / packed order
 */
const updateDispatchWeight = async (orderIdRaw, rawWeightKg) => {
  const orderId = parseInt(orderIdRaw, 10);
  if (!orderId) throw new AppError('Invalid order ID.', 400);

  const parsed = parseFloat(rawWeightKg);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new AppError('Please enter a valid parcel weight.', 400);
  }
  const weightVal = +parsed.toFixed(2);

  const existing = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, orderNumber: true, shippedAt: true },
  });
  if (!existing) throw new AppError('Order not found.', 404);

  await prisma.shipment.upsert({
    where: { orderId },
    update: { weight: weightVal },
    create: {
      orderId,
      provider: 'Dispatch Center Scan',
      trackingNumber: existing.orderNumber,
      status: existing.shippedAt ? 'IN_TRANSIT' : 'LABEL_CREATED',
      shippedAt: existing.shippedAt,
      weight: weightVal,
    },
  });

  return prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: {
        include: {
          product: { include: { images: true, variants: true } },
          variant: true,
        },
      },
      shipment: true,
      payments: true,
    },
  });
};

/**
 * Revert a dispatched parcel back to CONFIRMED (undo accidental scan)
 */
const undoDispatchScan = async (orderIdRaw) => {
  const orderId = parseInt(orderIdRaw, 10);
  if (!orderId) throw new AppError('Invalid order ID.', 400);

  const existing = await prisma.order.findUnique({ where: { id: orderId } });
  if (!existing) throw new AppError('Order not found.', 404);

  return prisma.$transaction(async (tx) => {
    const ship = await tx.shipment.findUnique({ where: { orderId } });
    if (ship) {
      await tx.shipment.update({
        where: { orderId },
        data: {
          status: 'LABEL_CREATED',
          shippedAt: null,
        },
      });
    }
    return tx.order.update({
      where: { id: orderId },
      data: {
        status: 'CONFIRMED',
        shippedAt: null,
      },
      include: {
        items: {
          include: {
            product: { include: { images: true, variants: true } },
            variant: true,
          },
        },
        shipment: true,
        payments: true,
      },
    });
  });
};

module.exports = {
  listContacts,
  importContacts,
  upsertSavedContact,
  deleteContact,
  lookupPincodeDetails,
  createWhatsAppOrder,
  updateWhatsAppOrder,
  listWhatsAppOrders,
  markLabelsPrinted,
  cleanupExpiredWhatsAppBillPhotos,
  getDispatchSummary,
  scanDispatchBarcode,
  updateDispatchWeight,
  undoDispatchScan,
};
