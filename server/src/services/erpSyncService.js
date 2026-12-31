const prisma = require('../config/database');
const { AppError } = require('../middleware/errorHandler');

const getErpConfig = () => {
  const rawUrl = process.env.ERP_API_URL || '';
  const apiUrl = rawUrl.trim().replace(/\/+$/, '');
  const syncSecret = (process.env.ERP_SYNC_SECRET || '').trim();
  return {
    apiUrl,
    syncSecret,
    isConfigured: Boolean(apiUrl && syncSecret),
  };
};

const normalizeStr = (val) => {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  return trimmed !== '' ? trimmed : null;
};

const parseStockInt = (val) => {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.floor(num));
};

const parseDecimalNumber = (val) => {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
};

const normalizeCatalogItem = (item = {}) => {
  const currentStock = parseStockInt(item.currentStock ?? item.stock ?? item.quantity) ?? 0;
  const availableStock = parseStockInt(item.availableStock ?? item.currentStock ?? item.stock ?? item.quantity) ?? 0;
  const sellingPrice = parseDecimalNumber(item.sellingPrice ?? item.price) ?? 0;
  const mrp = parseDecimalNumber(item.mrp) ?? sellingPrice;
  const costPrice = parseDecimalNumber(item.costPrice ?? item.purchasePrice);
  const gstRate = parseDecimalNumber(item.gstRate);

  return {
    erpProductId: normalizeStr(item.erpProductId ?? item.productId),
    erpVariantId: normalizeStr(item.erpVariantId ?? item.variantId),
    name: normalizeStr(item.name ?? item.productName) || '',
    variantName: normalizeStr(item.variantName ?? item.variantValue) || '',
    productCode: normalizeStr(item.productCode) || '',
    sku: normalizeStr(item.sku) || '',
    barcode: normalizeStr(item.barcode) || '',
    sellingPrice,
    mrp,
    costPrice: costPrice !== null ? costPrice : 0,
    categoryName: normalizeStr(item.categoryName) || '',
    brandName: normalizeStr(item.brandName) || '',
    hsnCode: normalizeStr(item.hsnCode) || '',
    gstRate: gstRate !== null ? gstRate : 5,
    currentStock,
    availableStock,
  };
};

/**
 * Proxy GET ${ERP_API_URL}/api/sync/catalog for the Admin Portal picker.
 */
const fetchErpCatalog = async (query = {}) => {
  const { apiUrl, syncSecret, isConfigured } = getErpConfig();
  if (!isConfigured) {
    throw new AppError('ERP integration is not configured (missing ERP_API_URL or ERP_SYNC_SECRET).', 500);
  }

  const targetUrl = new URL(`${apiUrl}/api/sync/catalog`);
  if (query.search && String(query.search).trim()) {
    targetUrl.searchParams.set('search', String(query.search).trim());
  }
  if (query.limit) {
    targetUrl.searchParams.set('limit', String(query.limit));
  }
  if (query.page) {
    targetUrl.searchParams.set('page', String(query.page));
  }

  let response;
  try {
    response = await fetch(targetUrl.toString(), {
      method: 'GET',
      headers: {
        'x-sync-secret': syncSecret,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    throw new AppError(`Failed to reach ERP server: ${err.message}`, 502);
  }

  const rawText = await response.text();
  let json = null;
  try {
    json = rawText ? JSON.parse(rawText) : {};
  } catch {
    json = null;
  }

  if (!response.ok) {
    const errMsg = json?.message || json?.error || rawText || `HTTP ${response.status}`;
    throw new AppError(`ERP catalog request failed: ${errMsg}`, response.status >= 500 ? 502 : response.status);
  }

  const rawItems = Array.isArray(json)
    ? json
    : Array.isArray(json?.items)
    ? json.items
    : Array.isArray(json?.data)
    ? json.data
    : Array.isArray(json?.catalog)
    ? json.catalog
    : [];

  let items = rawItems.map(normalizeCatalogItem);

  if (query.search && String(query.search).trim()) {
    const q = String(query.search).trim().toLowerCase();
    items = items.filter(
      (it) =>
        it.name.toLowerCase().includes(q) ||
        it.variantName.toLowerCase().includes(q) ||
        it.barcode.toLowerCase().includes(q) ||
        it.sku.toLowerCase().includes(q) ||
        it.productCode.toLowerCase().includes(q) ||
        it.categoryName.toLowerCase().includes(q)
    );
  }

  return items;
};

const extractStockArrayFromResponse = (json) => {
  if (!json) return [];
  if (Array.isArray(json)) return json;
  if (Array.isArray(json.items)) return json.items;
  if (Array.isArray(json.data)) return json.data;
  if (Array.isArray(json.stocks)) return json.stocks;

  const mapSource = json.stock && typeof json.stock === 'object' ? json.stock : typeof json === 'object' ? json : null;
  if (mapSource) {
    return Object.entries(mapSource)
      .filter(([key]) => !['success', 'status', 'message'].includes(key))
      .map(([barcodeKey, val]) =>
        typeof val === 'object' && val !== null
          ? { barcode: val.barcode || barcodeKey, ...val }
          : { barcode: barcodeKey, availableStock: val, currentStock: val }
      );
  }
  return [];
};

/**
 * Sync local stock for a single Product or ProductVariant from live ERP stock check.
 */
const syncLocalStockFromVerification = async (item, availableStock) => {
  try {
    if (item.variant?.id) {
      const updatedVariant = await prisma.productVariant.update({
        where: { id: item.variant.id },
        data: { stockQuantity: availableStock },
      });
      const refreshed = await prisma.productVariant.findMany({
        where: { productId: updatedVariant.productId },
        select: { stockQuantity: true },
      });
      const totalStock = refreshed.reduce((sum, v) => sum + (v.stockQuantity || 0), 0);
      await prisma.product.update({
        where: { id: updatedVariant.productId },
        data: { stockQuantity: totalStock },
      });
      await prisma.inventory.updateMany({
        where: { productId: updatedVariant.productId },
        data: { quantity: totalStock },
      });
      return;
    }

    if (item.product?.id) {
      await prisma.product.update({
        where: { id: item.product.id },
        data: { stockQuantity: availableStock },
      });
      await prisma.inventory.updateMany({
        where: { productId: item.product.id },
        data: { quantity: availableStock },
      });
      if (availableStock === 0) {
        await prisma.productVariant.updateMany({
          where: { productId: item.product.id },
          data: { stockQuantity: 0 },
        });
      }
    }
  } catch (err) {
    console.warn('[ERP Stock Verify] Local stock sync note:', err.message);
  }
};

const conflictsWithItemVariant = (row, item) => {
  if (!row) return true;
  const itemSvId = item.variant?.id != null ? String(item.variant.id) : null;
  const rowSvId =
    row.storefrontVariantId != null && String(row.storefrontVariantId).trim() !== ''
      ? String(row.storefrontVariantId).trim()
      : null;
  if (itemSvId && rowSvId && itemSvId !== rowSvId) return true;

  const itemErpVId = normalizeStr(item.variant?.erpVariantId);
  const rowErpVId = normalizeStr(row.erpVariantId ?? row.variantId);
  if (itemErpVId && rowErpVId && itemErpVId !== rowErpVId) return true;

  return false;
};

const findMatchingStockRow = (item, lookup) => {
  const { byStorefrontVariantId, byErpVariantId, rowsByBarcode, bySku } = lookup;
  const itemSvId = item.variant?.id != null ? String(item.variant.id) : null;
  const erpVariantId = normalizeStr(item.variant?.erpVariantId || item.product?.erpVariantId);
  const barcode = normalizeStr(item.variant?.barcode || item.product?.barcode);
  const sku = normalizeStr(item.variant?.sku || item.product?.sku || item.productSku);

  if (itemSvId && byStorefrontVariantId.has(itemSvId)) {
    return byStorefrontVariantId.get(itemSvId);
  }

  if (erpVariantId && byErpVariantId.has(erpVariantId)) {
    const candidate = byErpVariantId.get(erpVariantId);
    if (!conflictsWithItemVariant(candidate, item)) return candidate;
  }

  if (barcode && rowsByBarcode.has(barcode)) {
    const candidates = (rowsByBarcode.get(barcode) || []).filter(
      (r) => !conflictsWithItemVariant(r, item)
    );
    if (sku) {
      const byExactSku = candidates.find((r) => normalizeStr(r.sku) === sku);
      if (byExactSku) return byExactSku;
    }
    if (candidates.length === 1) {
      return candidates[0];
    }
  }

  if (sku && bySku.has(sku)) {
    const candidate = bySku.get(sku);
    if (!conflictsWithItemVariant(candidate, item)) return candidate;
  }

  return null;
};

const getLocalItemStock = (item) => {
  if (item.variant?.id != null) {
    return parseStockInt(item.variant.stockQuantity);
  }
  if (item.product?.id != null) {
    return parseStockInt(item.product.stockQuantity);
  }
  return null;
};

/**
 * Verify live stock with ERP before confirming checkout.
 * Items should have { product, variant, quantity, productName }.
 */
const verifyLiveStock = async (items = []) => {
  const { apiUrl, syncSecret, isConfigured } = getErpConfig();
  if (!isConfigured || !Array.isArray(items) || items.length === 0) {
    return { checked: false, skippedReason: !isConfigured ? 'ERP_NOT_CONFIGURED' : 'NO_ITEMS', results: [] };
  }

  const erpItems = items.filter((item) => {
    const sku = item.variant?.sku || item.product?.sku || item.productSku;
    if (sku === 'WA-CUSTOM') return false;
    const barcode = normalizeStr(item.variant?.barcode || item.product?.barcode);
    return Boolean(barcode);
  });

  if (erpItems.length === 0) {
    return { checked: false, skippedReason: 'NO_ERP_BARCODES', results: [] };
  }

  const barcodes = Array.from(
    new Set(erpItems.map((it) => normalizeStr(it.variant?.barcode || it.product?.barcode)).filter(Boolean))
  );

  const targetUrl = `${apiUrl}/api/sync/stock?barcodes=${encodeURIComponent(barcodes.join(','))}`;

  let response;
  try {
    response = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        'x-sync-secret': syncSecret,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    await prisma.integrationLog
      .create({
        data: {
          service: 'ERP',
          action: 'STOCK_VERIFY',
          status: 'FAILED',
          requestData: { barcodes },
          errorMessage: err.message,
        },
      })
      .catch(() => {});

    if (process.env.ERP_STRICT_STOCK_CHECK === 'true') {
      throw new AppError('Unable to verify live stock with ERP inventory. Please try again shortly.', 503);
    }
    console.warn('[ERP Stock Verify] Network error, falling back to local stock:', err.message);
    return { checked: false, skippedReason: 'ERP_UNREACHABLE', results: [] };
  }

  const rawText = await response.text();
  let json = null;
  try {
    json = rawText ? JSON.parse(rawText) : {};
  } catch {
    json = null;
  }

  if (!response.ok) {
    const errMsg = json?.message || json?.error || rawText || `HTTP ${response.status}`;
    await prisma.integrationLog
      .create({
        data: {
          service: 'ERP',
          action: 'STOCK_VERIFY',
          status: 'FAILED',
          requestData: { barcodes },
          responseData: json || { rawText },
          errorMessage: errMsg,
        },
      })
      .catch(() => {});

    if (process.env.ERP_STRICT_STOCK_CHECK === 'true') {
      throw new AppError(`Live stock check failed: ${errMsg}`, 502);
    }
    console.warn('[ERP Stock Verify] ERP returned error, falling back to local stock:', errMsg);
    return { checked: false, skippedReason: 'ERP_HTTP_ERROR', results: [] };
  }

  const stockRows = extractStockArrayFromResponse(json);
  const byStorefrontVariantId = new Map();
  const rowsByBarcode = new Map();
  const byErpVariantId = new Map();
  const bySku = new Map();

  for (const row of stockRows) {
    const svId =
      row.storefrontVariantId != null && String(row.storefrontVariantId).trim() !== ''
        ? String(row.storefrontVariantId).trim()
        : null;
    const b = normalizeStr(row.barcode);
    const vId = normalizeStr(row.erpVariantId ?? row.variantId);
    const s = normalizeStr(row.sku);
    if (svId) byStorefrontVariantId.set(svId, row);
    if (b) {
      if (!rowsByBarcode.has(b)) rowsByBarcode.set(b, []);
      rowsByBarcode.get(b).push(row);
    }
    if (vId) byErpVariantId.set(vId, row);
    if (s) bySku.set(s, row);
  }

  const lookup = { byStorefrontVariantId, rowsByBarcode, byErpVariantId, bySku };
  const results = [];
  for (const item of erpItems) {
    const barcode = normalizeStr(item.variant?.barcode || item.product?.barcode);
    const sku = normalizeStr(item.variant?.sku || item.product?.sku || item.productSku);
    const matched = findMatchingStockRow(item, lookup);
    const localStock = getLocalItemStock(item);
    const displayName = item.product?.name || item.productName || 'Saree';
    const shadeLabel = item.variant?.variantValue ? ` (${item.variant.variantValue})` : '';

    if (!matched) {
      if (localStock !== null && localStock < item.quantity) {
        throw new AppError(
          `Insufficient live stock for "${displayName}"${shadeLabel}. Only ${localStock} piece(s) available in store inventory.`,
          400
        );
      }
      results.push({ barcode, sku, availableStock: localStock, status: 'NOT_RETURNED' });
      continue;
    }

    const availableStock = parseStockInt(
      matched.availableStock ?? matched.currentStock ?? matched.stock ?? matched.quantity
    );

    if (availableStock !== null) {
      const isUnstockedStorefrontMirror =
        availableStock === 0 &&
        matched.storefrontVariantId != null &&
        String(matched.storefrontVariantId).trim() !== '' &&
        localStock !== null &&
        localStock > 0;

      if (isUnstockedStorefrontMirror) {
        if (localStock < item.quantity) {
          throw new AppError(
            `Insufficient live stock for "${displayName}"${shadeLabel}. Only ${localStock} piece(s) available in store inventory.`,
            400
          );
        }
        results.push({
          barcode,
          sku,
          availableStock: localStock,
          requested: item.quantity,
          status: 'OK_LOCAL_STOCK',
        });
        continue;
      }

      await syncLocalStockFromVerification(item, availableStock);
      if (availableStock < item.quantity) {
        throw new AppError(
          `Insufficient live stock for "${displayName}"${shadeLabel}. Only ${availableStock} piece(s) available in store inventory.`,
          400
        );
      }
      results.push({ barcode, sku, availableStock, requested: item.quantity, status: 'OK' });
    }
  }

  await prisma.integrationLog
    .create({
      data: {
        service: 'ERP',
        action: 'STOCK_VERIFY',
        status: 'SUCCESS',
        requestData: { barcodes },
        responseData: { results },
      },
    })
    .catch(() => {});

  return { checked: true, results };
};

const detectOrderChannel = (order = {}) => {
  const ordNo = String(order.orderNumber || '').trim().toUpperCase();
  const adminNotes = String(order.adminNotes || '');
  if (ordNo.startsWith('SW-WA-') || adminNotes.includes('[WA_BILL_META]')) {
    return 'whatsapp';
  }
  return 'storefront';
};

const extractAllOrderItemsForErp = (order = {}) => {
  const items = [];
  const metaErpItems = [];

  if (typeof order.adminNotes === 'string' && order.adminNotes.includes('[WA_BILL_META]')) {
    try {
      const s = order.adminNotes.indexOf('[WA_BILL_META]');
      const e = order.adminNotes.indexOf('[/WA_BILL_META]');
      if (s !== -1 && e > s) {
        const meta = JSON.parse(order.adminNotes.slice(s + 14, e).trim());
        if (Array.isArray(meta?.erpItems)) {
          metaErpItems.push(...meta.erpItems);
        }
      }
    } catch {}
  }

  for (const item of (order.items || [])) {
    const rawSku = normalizeStr(item.productSku || item.product?.sku);
    const hasDistinctErpVar = Boolean(normalizeStr(item.variant?.erpVariantId));
    let erpVariantId = normalizeStr(item.variant?.erpVariantId || item.product?.erpVariantId);
    let barcode = normalizeStr(item.variant?.barcode || item.product?.barcode);
    let sku = hasDistinctErpVar
      ? normalizeStr(item.variant?.sku || rawSku)
      : normalizeStr(item.product?.sku || rawSku || item.variant?.sku);

    if (rawSku === 'WA-CUSTOM' && !erpVariantId && metaErpItems.length > 0) {
      const matchMeta = metaErpItems.find((m) => m && (m.sku === rawSku || m.erpVariantId || m.barcode));
      if (matchMeta) {
        erpVariantId = erpVariantId || normalizeStr(matchMeta.erpVariantId);
        barcode = barcode || normalizeStr(matchMeta.barcode);
        sku = normalizeStr(matchMeta.sku) || sku;
      }
    }

    items.push({
      erpVariantId: erpVariantId || null,
      barcode: barcode || null,
      sku: sku || rawSku || 'WA-CUSTOM',
      productName: item.productName || item.product?.name || 'Saree Item',
      quantity: Math.max(1, parseInt(item.quantity, 10) || 1),
      unitPrice: parseFloat(item.unitPrice || 0) || 0,
    });
  }

  for (const ei of metaErpItems) {
    if (!ei || (!ei.erpVariantId && !ei.barcode && !ei.sku)) continue;
    const exists = items.some(
      (m) =>
        (ei.erpVariantId && m.erpVariantId === ei.erpVariantId) ||
        (ei.barcode && m.barcode === ei.barcode)
    );
    if (!exists) {
      items.push({
        erpVariantId: normalizeStr(ei.erpVariantId),
        barcode: normalizeStr(ei.barcode),
        sku: normalizeStr(ei.sku),
        quantity: Math.max(1, parseInt(ei.quantity, 10) || 1),
        unitPrice: parseFloat(ei.unitPrice || 0) || 0,
      });
    }
  }

  return items;
};

const buildErpOrderPayload = (order = {}) => {
  const channel = detectOrderChannel(order);
  const payStatus = String(order.paymentStatus || '').toUpperCase();
  const totalAmount = parseFloat(order.totalAmount || 0) || 0;
  return {
    externalOrderId: order.id,
    source: channel === 'whatsapp' ? 'WHATSAPP' : 'WEBSITE',
    channel,
    orderNumber: order.orderNumber || null,
    orderDate: (order.confirmedAt || order.createdAt || new Date()).toISOString
      ? new Date(order.confirmedAt || order.createdAt || new Date()).toISOString()
      : new Date().toISOString(),
    status: order.status || 'CONFIRMED',
    customer: {
      name: order.shippingName || null,
      phone: order.shippingPhone || null,
      email: order.shippingEmail || null,
      state: order.shippingState || 'Maharashtra',
    },
    paymentMethod: order.paymentMethod || 'RAZORPAY',
    paymentStatus: order.paymentStatus || 'PAID',
    paidAmount: payStatus === 'PAID' ? totalAmount : 0,
    discountAmount: parseFloat(order.discountAmount || 0) || 0,
    shippingAmount: parseFloat(order.shippingAmount || 0) || 0,
    grandTotal: totalAmount,
    items: extractAllOrderItemsForErp(order),
  };
};

/**
 * Push stock movement (deduct or restore) AND full sales order record for an order to ERP.
 */
const syncOrderStockMovement = async (orderOrId, mode = 'deduct', options = {}) => {
  const { apiUrl, syncSecret, isConfigured } = getErpConfig();
  if (!isConfigured) {
    return { skipped: true, reason: 'ERP_NOT_CONFIGURED' };
  }

  if (mode !== 'deduct' && mode !== 'restore') {
    throw new AppError(`Invalid ERP stock movement mode: ${mode}`, 400);
  }

  let order = typeof orderOrId === 'object' && orderOrId !== null ? orderOrId : null;
  const orderId = order ? order.id : parseInt(orderOrId, 10);

  if (!orderId || isNaN(orderId)) {
    return { skipped: true, reason: 'INVALID_ORDER_ID' };
  }

  // Ensure order items include product and variant metadata
  const hasRichItems =
    order &&
    Array.isArray(order.items) &&
    order.items.every((it) => it.product !== undefined);

  if (!hasRichItems) {
    order = await prisma.order.findUnique({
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
  }

  if (!order || !Array.isArray(order.items) || order.items.length === 0) {
    return { skipped: true, reason: 'ORDER_OR_ITEMS_NOT_FOUND' };
  }

  const orderMetaPayload = buildErpOrderPayload(order);

  const movementItems = [];
  for (const item of order.items) {
    const rawProductSku = normalizeStr(item.productSku || item.product?.sku);
    if (rawProductSku === 'WA-CUSTOM' || item.product?.sku === 'WA-CUSTOM') continue;

    const hasDistinctErpVariant = Boolean(normalizeStr(item.variant?.erpVariantId));
    const erpVariantId = normalizeStr(item.variant?.erpVariantId || item.product?.erpVariantId);
    const barcode = normalizeStr(item.variant?.barcode || item.product?.barcode);
    const sku = hasDistinctErpVariant
      ? normalizeStr(item.variant?.sku || rawProductSku)
      : normalizeStr(item.product?.sku || rawProductSku || item.variant?.sku);

    if (!erpVariantId && !barcode && !sku) continue;

    movementItems.push({
      erpVariantId: erpVariantId || null,
      barcode: barcode || null,
      sku: sku || null,
      quantity: Math.max(1, parseInt(item.quantity, 10) || 1),
      unitPrice: parseFloat(item.unitPrice || 0) || 0,
    });
  }

  // Also include ERP-only items recorded in WhatsApp billing metadata (for items not yet published on storefront)
  if (typeof order.adminNotes === 'string' && order.adminNotes.includes('[WA_BILL_META]')) {
    try {
      const s = order.adminNotes.indexOf('[WA_BILL_META]');
      const e = order.adminNotes.indexOf('[/WA_BILL_META]');
      if (s !== -1 && e > s) {
        const meta = JSON.parse(order.adminNotes.slice(s + 14, e).trim());
        if (Array.isArray(meta?.erpItems)) {
          for (const ei of meta.erpItems) {
            if (!ei || (!ei.erpVariantId && !ei.barcode && !ei.sku)) continue;
            // Avoid duplicating if already added from a catalog Product/Variant item
            const alreadyAdded = movementItems.some(
              (m) =>
                (ei.erpVariantId && m.erpVariantId === ei.erpVariantId) ||
                (ei.barcode && m.barcode === ei.barcode)
            );
            if (!alreadyAdded) {
              movementItems.push({
                erpVariantId: normalizeStr(ei.erpVariantId),
                barcode: normalizeStr(ei.barcode),
                sku: normalizeStr(ei.sku),
                quantity: Math.max(1, parseInt(ei.quantity, 10) || 1),
              });
            }
          }
        }
      }
    } catch {}
  }

  // If no stock-tracked items exist (e.g., manual WA-CUSTOM WhatsApp bill), still sync the sales order record via /api/sync/order
  if (movementItems.length === 0) {
    return syncOrderRecordOnly(order, {
      force: Boolean(options.force),
      status: mode === 'restore' ? 'cancelled' : order.status,
    });
  }

  // Idempotency guard via IntegrationLog
  if (!options.force) {
    const lastMovementLog = await prisma.integrationLog.findFirst({
      where: {
        service: 'ERP',
        referenceType: 'ORDER',
        referenceId: order.id,
        status: 'SUCCESS',
        action: { in: ['STOCK_DEDUCT', 'STOCK_RESTORE'] },
      },
      orderBy: { id: 'desc' },
    });

    if (mode === 'deduct' && lastMovementLog?.action === 'STOCK_DEDUCT') {
      return { skipped: true, reason: 'ALREADY_DEDUCTED' };
    }
    if (mode === 'restore') {
      if (lastMovementLog?.action === 'STOCK_RESTORE') {
        return { skipped: true, reason: 'ALREADY_RESTORED' };
      }
      if (!lastMovementLog && (options.previousStatus === 'PENDING_PAYMENT' || options.onlyIfDeducted)) {
        return { skipped: true, reason: 'NOT_PREVIOUSLY_DEDUCTED' };
      }
    }
  }

  const payload = {
    ...orderMetaPayload,
    mode,
    forceUpdate: Boolean(options.force),
    items: movementItems,
  };

  const actionName = mode === 'restore' ? 'STOCK_RESTORE' : 'STOCK_DEDUCT';
  let responseData = null;
  let errorMessage = null;
  let status = 'FAILED';

  try {
    const response = await fetch(`${apiUrl}/api/sync/stock-movement`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sync-secret': syncSecret,
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });

    const rawText = await response.text();
    try {
      responseData = rawText ? JSON.parse(rawText) : { httpStatus: response.status };
    } catch {
      responseData = { rawText, httpStatus: response.status };
    }

    if (response.ok) {
      status = 'SUCCESS';
    } else {
      errorMessage = responseData?.message || responseData?.error || `HTTP ${response.status}`;
    }
  } catch (err) {
    errorMessage = err.message;
  }

  await prisma.integrationLog
    .create({
      data: {
        service: 'ERP',
        action: actionName,
        referenceType: 'ORDER',
        referenceId: order.id,
        status,
        requestData: payload,
        responseData,
        errorMessage,
      },
    })
    .catch((logErr) => console.warn('[ERP Stock Movement] Failed to write IntegrationLog:', logErr.message));

  if (status !== 'SUCCESS') {
    console.warn(`[ERP Stock Movement] ${mode} failed for order #${order.orderNumber || order.id}: ${errorMessage}`);
  }

  return {
    success: status === 'SUCCESS',
    mode,
    orderId: order.id,
    itemsCount: movementItems.length,
    responseData,
    errorMessage,
  };
};

/**
 * Sync specific item list directly (e.g. restoring old items when a WhatsApp order is edited).
 */
const syncExplicitStockMovement = async (externalOrderId, mode, rawItems = []) => {
  const { apiUrl, syncSecret, isConfigured } = getErpConfig();
  if (!isConfigured || !Array.isArray(rawItems) || rawItems.length === 0) {
    return { skipped: true };
  }

  const items = rawItems
    .filter((it) => it && it.sku !== 'WA-CUSTOM' && (it.erpVariantId || it.barcode || it.sku))
    .map((it) => ({
      erpVariantId: normalizeStr(it.erpVariantId),
      barcode: normalizeStr(it.barcode),
      sku: normalizeStr(it.sku),
      quantity: Math.max(1, parseInt(it.quantity, 10) || 1),
    }));

  if (items.length === 0) {
    return { skipped: true };
  }

  const payload = {
    externalOrderId,
    source: 'WEBSITE',
    mode,
    stockOnly: true,
    items,
  };

  let responseData = null;
  let errorMessage = null;
  let status = 'FAILED';

  try {
    const response = await fetch(`${apiUrl}/api/sync/stock-movement`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sync-secret': syncSecret,
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const rawText = await response.text();
    try {
      responseData = rawText ? JSON.parse(rawText) : { httpStatus: response.status };
    } catch {
      responseData = { rawText, httpStatus: response.status };
    }
    if (response.ok) status = 'SUCCESS';
    else errorMessage = responseData?.message || responseData?.error || `HTTP ${response.status}`;
  } catch (err) {
    errorMessage = err.message;
  }

  await prisma.integrationLog
    .create({
      data: {
        service: 'ERP',
        action: mode === 'restore' ? 'STOCK_RESTORE' : 'STOCK_DEDUCT',
        referenceType: 'ORDER',
        referenceId: typeof externalOrderId === 'number' ? externalOrderId : null,
        status,
        requestData: payload,
        responseData,
        errorMessage,
      },
    })
    .catch(() => {});

  return { success: status === 'SUCCESS', responseData, errorMessage };
};

/**
 * Process incoming ERP webhook:
 * { event: 'STOCK_UPDATED' | 'PRODUCT_UPDATED' | 'FULL_CATALOG_SYNC', items: [...] }
 */
const processErpWebhook = async (payload = {}) => {
  const event = normalizeStr(payload.event) || 'STOCK_UPDATED';
  const items = payload.items;

  if (!Array.isArray(items)) {
    throw new AppError('Webhook payload must contain an "items" array.', 400);
  }

  const results = [];

  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== 'object') continue;

    const erpProductId = normalizeStr(rawItem.erpProductId);
    const erpVariantId = normalizeStr(rawItem.erpVariantId);
    const rawStorefrontVariantId = parseInt(rawItem.storefrontVariantId, 10);
    const storefrontVariantId =
      Number.isInteger(rawStorefrontVariantId) && rawStorefrontVariantId > 0
        ? rawStorefrontVariantId
        : null;
    const barcode = normalizeStr(rawItem.barcode);
    const sku = normalizeStr(rawItem.sku);

    const hasAvailableStock =
      rawItem.availableStock !== undefined && rawItem.availableStock !== null && rawItem.availableStock !== '';
    const newStock = parseStockInt(hasAvailableStock ? rawItem.availableStock : rawItem.currentStock);
    const newSellingPrice = parseDecimalNumber(rawItem.sellingPrice);
    const newMrp = parseDecimalNumber(rawItem.mrp);

    // 1. Match ONLY that exact ProductVariant by erpVariantId OR storefrontVariantId OR barcode (fallback sku)
    let matchedVariants = [];
    if (erpVariantId) {
      matchedVariants = await prisma.productVariant.findMany({
        where: { erpVariantId },
        include: { product: true },
      });
      if (matchedVariants.length > 1 && storefrontVariantId) {
        const exactById = matchedVariants.find((v) => v.id === storefrontVariantId);
        if (exactById) matchedVariants = [exactById];
      }
      if (matchedVariants.length > 1 && barcode) {
        const exactByBarcode = matchedVariants.find((v) => v.barcode === barcode);
        if (exactByBarcode) matchedVariants = [exactByBarcode];
      }
    }
    if (matchedVariants.length === 0 && storefrontVariantId) {
      matchedVariants = await prisma.productVariant.findMany({
        where: { id: storefrontVariantId },
        include: { product: true },
      });
    }
    if (matchedVariants.length === 0 && barcode) {
      matchedVariants = await prisma.productVariant.findMany({
        where: { barcode },
        include: { product: true },
      });
    }
    if (matchedVariants.length === 0 && sku) {
      matchedVariants = await prisma.productVariant.findMany({
        where: { sku },
        include: { product: true },
      });
    }
    if (matchedVariants.length > 1) {
      matchedVariants = [matchedVariants[0]];
    }

    if (matchedVariants.length > 0) {
      const variant = matchedVariants[0];
      const product = variant.product;
      const oldVariantStock = variant.stockQuantity;
      const targetVariantStock = newStock !== null ? newStock : oldVariantStock;

      await prisma.$transaction(async (tx) => {
        const variantUpdate = {};
        if (newStock !== null) variantUpdate.stockQuantity = targetVariantStock;
        if (erpProductId && !variant.erpProductId) variantUpdate.erpProductId = erpProductId;
        if (erpVariantId && !variant.erpVariantId) variantUpdate.erpVariantId = erpVariantId;
        if (barcode && !variant.barcode) variantUpdate.barcode = barcode;

          if (Object.keys(variantUpdate).length > 0) {
            await tx.productVariant.update({
              where: { id: variant.id },
              data: variantUpdate,
            });
          }

          const allVariants = await tx.productVariant.findMany({
            where: { productId: product.id },
            select: { stockQuantity: true },
          });
          const totalProductStock = allVariants.reduce((sum, v) => sum + (v.stockQuantity || 0), 0);

          const productUpdate = {
            stockQuantity: totalProductStock,
          };
          if (newSellingPrice !== null) productUpdate.sellingPrice = newSellingPrice;
          if (newMrp !== null) productUpdate.mrp = newMrp;
          if (erpProductId && !product.erpProductId) productUpdate.erpProductId = erpProductId;

          await tx.product.update({
            where: { id: product.id },
            data: productUpdate,
          });

          await tx.inventory.upsert({
            where: { productId: product.id },
            update: {
              quantity: totalProductStock,
              lastRestockAt: targetVariantStock > oldVariantStock ? new Date() : undefined,
            },
            create: {
              productId: product.id,
              quantity: totalProductStock,
              reservedQuantity: 0,
              lastRestockAt: new Date(),
            },
          });

          const stockDiff = targetVariantStock - oldVariantStock;
          if (stockDiff !== 0) {
            await tx.inventoryMovement.create({
              data: {
                productId: product.id,
                variantId: variant.id,
                movementType: 'ADJUSTMENT',
                quantity: stockDiff,
                balanceAfter: totalProductStock,
                referenceType: 'ERP_WEBHOOK',
                notes: `ERP ${event}: variant "${variant.variantValue}" stock ${oldVariantStock} -> ${targetVariantStock}`,
              },
            });
          }
        });

        results.push({
          type: 'VARIANT',
          id: variant.id,
          productId: product.id,
          erpVariantId: erpVariantId || variant.erpVariantId,
          barcode: barcode || variant.barcode,
          sku: sku || variant.sku,
          oldStock: oldVariantStock,
          newStock: targetVariantStock,
          sellingPrice: newSellingPrice,
          mrp: newMrp,
          status: 'UPDATED',
        });
      continue;
    }

    // 2. Fallback: match Product directly by erpVariantId -> barcode -> sku
    let product = null;
    if (erpVariantId) {
      product = await prisma.product.findFirst({ where: { erpVariantId } });
    }
    if (!product && barcode) {
      product = await prisma.product.findFirst({ where: { barcode } });
    }
    if (!product && sku) {
      product = await prisma.product.findFirst({ where: { sku } });
    }

    if (!product) {
      results.push({
        erpProductId,
        erpVariantId,
        barcode,
        sku,
        status: 'NOT_FOUND',
      });
      continue;
    }

    const oldStock = product.stockQuantity;
    const targetStock = newStock !== null ? newStock : oldStock;

    await prisma.$transaction(async (tx) => {
      const productUpdate = {};
      if (newStock !== null) productUpdate.stockQuantity = targetStock;
      if (newSellingPrice !== null) productUpdate.sellingPrice = newSellingPrice;
      if (newMrp !== null) productUpdate.mrp = newMrp;
      if (erpProductId && !product.erpProductId) productUpdate.erpProductId = erpProductId;
      if (erpVariantId && !product.erpVariantId) productUpdate.erpVariantId = erpVariantId;

      if (Object.keys(productUpdate).length > 0) {
        await tx.product.update({
          where: { id: product.id },
          data: productUpdate,
        });
      }

      if (newStock !== null) {
        if (targetStock === 0) {
          await tx.productVariant.updateMany({
            where: { productId: product.id },
            data: { stockQuantity: 0 },
          });
        }
        await tx.inventory.upsert({
          where: { productId: product.id },
          update: {
            quantity: targetStock,
            lastRestockAt: targetStock > oldStock ? new Date() : undefined,
          },
          create: {
            productId: product.id,
            quantity: targetStock,
            reservedQuantity: 0,
            lastRestockAt: new Date(),
          },
        });

        const diff = targetStock - oldStock;
        if (diff !== 0) {
          await tx.inventoryMovement.create({
            data: {
              productId: product.id,
              movementType: 'ADJUSTMENT',
              quantity: diff,
              balanceAfter: targetStock,
              referenceType: 'ERP_WEBHOOK',
              notes: `ERP ${event}: product stock ${oldStock} -> ${targetStock}`,
            },
          });
        }
      }
    });

    results.push({
      type: 'PRODUCT',
      id: product.id,
      erpVariantId: erpVariantId || product.erpVariantId,
      barcode: barcode || product.barcode,
      sku: sku || product.sku,
      oldStock,
      newStock: targetStock,
      sellingPrice: newSellingPrice,
      mrp: newMrp,
      status: 'UPDATED',
    });
  }

  const updatedCount = results.filter((r) => r.status === 'UPDATED').length;
  const notFoundCount = results.filter((r) => r.status === 'NOT_FOUND').length;

  await prisma.integrationLog
    .create({
      data: {
        service: 'ERP',
        action: event,
        status: 'SUCCESS',
        requestData: { event, totalItems: items.length, items: items.slice(0, 50) },
        responseData: { updatedCount, notFoundCount, results: results.slice(0, 100) },
      },
    })
    .catch(() => {});

  // If POS fired STOCK_UPDATED/PRODUCT_UPDATED right before committing its DB transaction,
  // re-verify committed stock after 1.5s via GET /api/sync/stock?barcodes=...
  if (
    process.env.NODE_ENV !== 'test' &&
    !payload._skipReconcile &&
    (event === 'STOCK_UPDATED' || event === 'PRODUCT_UPDATED')
  ) {
    const barcodesToReconcile = Array.from(
      new Set(items.map((it) => normalizeStr(it?.barcode)).filter(Boolean))
    );
    if (barcodesToReconcile.length > 0 && barcodesToReconcile.length <= 25) {
      const timer = setTimeout(() => {
        reconcileBarcodesFromErp(barcodesToReconcile).catch((err) =>
          console.warn('[ERP Post-Webhook Reconcile] Note:', err.message)
        );
      }, 1500);
      if (timer.unref) timer.unref();
    }
  }

  return {
    success: true,
    event,
    totalReceived: items.length,
    updatedCount,
    notFoundCount,
    results,
  };
};

/**
 * Re-fetch committed stock from ERP by barcodes and apply to local DB.
 */
const reconcileBarcodesFromErp = async (barcodes = []) => {
  const { apiUrl, syncSecret, isConfigured } = getErpConfig();
  if (!isConfigured || !Array.isArray(barcodes) || barcodes.length === 0) {
    return null;
  }

  const targetUrl = `${apiUrl}/api/sync/stock?barcodes=${encodeURIComponent(barcodes.join(','))}`;
  const response = await fetch(targetUrl, {
    method: 'GET',
    headers: {
      'x-sync-secret': syncSecret,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) return null;
  const rawText = await response.text();
  let json = null;
  try {
    json = rawText ? JSON.parse(rawText) : {};
  } catch {
    return null;
  }

  const rows = extractStockArrayFromResponse(json);
  if (rows.length === 0) return null;

  return processErpWebhook({
    event: 'POST_WEBHOOK_RECONCILE',
    items: rows,
    _skipReconcile: true,
  });
};

/**
 * Pull full catalog from ERP and sync all matched storefront products/variants.
 */
const syncFullCatalogFromErp = async () => {
  const items = await fetchErpCatalog();
  return processErpWebhook({
    event: 'FULL_CATALOG_SYNC',
    items,
    _skipReconcile: true,
  });
};

/**
 * Get recent ERP integration logs for admin troubleshooting.
 */
const getErpLogs = async (limit = 50) => {
  return prisma.integrationLog.findMany({
    where: { service: 'ERP' },
    orderBy: { createdAt: 'desc' },
    take: Math.min(100, Math.max(1, parseInt(limit, 10) || 50)),
  });
};

/**
 * Idempotently ensure ERP columns/indexes exist on MySQL in environments
 * where automated deploys run `prisma generate` without `prisma db push`.
 */
const ensureErpSchemaColumns = async () => {
  try {
    const existingCols = await prisma.$queryRawUnsafe(`
      SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME IN ('products', 'product_variants', 'orders')
    `);

    const hasCol = (table, col) =>
      existingCols.some((r) => r.TABLE_NAME === table && r.COLUMN_NAME === col);

    const alters = [];
    if (!hasCol('products', 'erp_product_id')) {
      alters.push('ALTER TABLE products ADD COLUMN erp_product_id VARCHAR(191) NULL');
      alters.push('CREATE INDEX products_erp_product_id_idx ON products(erp_product_id)');
    }
    if (!hasCol('products', 'erp_variant_id')) {
      alters.push('ALTER TABLE products ADD COLUMN erp_variant_id VARCHAR(191) NULL');
      alters.push('CREATE INDEX products_erp_variant_id_idx ON products(erp_variant_id)');
    }
    if (!hasCol('product_variants', 'erp_product_id')) {
      alters.push('ALTER TABLE product_variants ADD COLUMN erp_product_id VARCHAR(191) NULL');
      alters.push('CREATE INDEX product_variants_erp_product_id_idx ON product_variants(erp_product_id)');
    }
    if (!hasCol('product_variants', 'erp_variant_id')) {
      alters.push('ALTER TABLE product_variants ADD COLUMN erp_variant_id VARCHAR(191) NULL');
      alters.push('CREATE INDEX product_variants_erp_variant_id_idx ON product_variants(erp_variant_id)');
    }
    if (!hasCol('product_variants', 'barcode')) {
      alters.push('ALTER TABLE product_variants ADD COLUMN barcode VARCHAR(191) NULL');
      alters.push('CREATE INDEX product_variants_barcode_idx ON product_variants(barcode)');
    }

    const orderStatusCol = existingCols.find(
      (r) => r.TABLE_NAME === 'orders' && r.COLUMN_NAME === 'status'
    );
    if (orderStatusCol && !String(orderStatusCol.COLUMN_TYPE || '').includes('RETURNED')) {
      alters.push(
        "ALTER TABLE orders MODIFY COLUMN status ENUM('PENDING_PAYMENT','CONFIRMED','PROCESSING','PACKED','SHIPPED','OUT_FOR_DELIVERY','DELIVERED','CANCELLED','RETURNED','REFUNDED') NOT NULL DEFAULT 'PENDING_PAYMENT'"
      );
    }

    for (const sql of alters) {
      await prisma.$executeRawUnsafe(sql);
    }
    if (alters.length > 0) {
      console.log(`✅ [ERP Schema] Applied ${alters.length} schema update(s) to database.`);
    }

    // Reconcile any parent Product.stockQuantity mismatch with the sum of its variants
    const productsWithVariants = await prisma.product.findMany({
      where: { isActive: true, variants: { some: {} } },
      select: {
        id: true,
        stockQuantity: true,
        variants: { where: { isActive: true }, select: { stockQuantity: true } },
      },
    });
    for (const p of productsWithVariants) {
      if (!p.variants || p.variants.length === 0) continue;
      const variantSum = p.variants.reduce((sum, v) => sum + (v.stockQuantity || 0), 0);
      if (p.stockQuantity !== variantSum) {
        await prisma.product.update({
          where: { id: p.id },
          data: { stockQuantity: variantSum },
        });
        await prisma.inventory.updateMany({
          where: { productId: p.id },
          data: { quantity: variantSum },
        });
      }
    }
  } catch (err) {
    console.warn('⚠️ [ERP Schema] Auto-migration check notice:', err.message);
  }
};

const resolveProductCoverUrl = (product = {}) => {
  const primaryImg = (product.images || []).find((img) => img.isPrimary)?.url;
  const firstImg = (product.images || [])[0]?.url;
  const variantImg = (product.variants || []).find((v) => v.imageUrl)?.imageUrl;
  return primaryImg || firstImg || variantImg || '';
};

const buildProductVariantSyncPayload = (product = {}) => {
  const coverImageUrl = resolveProductCoverUrl(product);
  const baseSellingPrice = Number(product.sellingPrice || 0);
  const mrp = Number(product.mrp || 0);

  return {
    product: {
      erpProductId: product.erpProductId || null,
      name: product.name,
      productCode: product.sku,
      sellingPrice: baseSellingPrice,
      imageUrl: coverImageUrl,
    },
    variants: (product.variants || []).map((variant) => ({
      storefrontVariantId: variant.id,
      erpVariantId: variant.erpVariantId || null,
      variantName: variant.variantValue,
      sku: variant.sku,
      barcode: variant.barcode || '',
      sellingPrice: baseSellingPrice + Number(variant.priceAdjustment || 0),
      mrp,
      stock: variant.stockQuantity ?? 0,
      imageUrl: variant.imageUrl || coverImageUrl,
    })),
  };
};

/**
 * Push newly created or updated storefront product & variants to POS ERP
 * (`POST ${ERP_API_URL}/api/sync/variants-upsert`) and persist returned
 * `erpProductId`, `erpVariantId`, and `barcode` back onto local records.
 */
const upsertVariantsToErp = async (product) => {
  const { apiUrl, syncSecret, isConfigured } = getErpConfig();
  if (!isConfigured || !product || product.sku === 'WA-CUSTOM') {
    return { synced: false, skipped: true };
  }

  const payload = buildProductVariantSyncPayload(product);

  let response;
  try {
    response = await fetch(`${apiUrl}/api/sync/variants-upsert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-sync-secret': syncSecret,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    console.warn(`⚠️ [ERP] variants-upsert failed for product ${product.sku}:`, err.message);
    try {
      await prisma.integrationLog.create({
        data: {
          service: 'ERP',
          action: 'VARIANTS_UPSERT',
          status: 'FAILED',
          requestPayload: JSON.stringify(payload),
          errorMessage: err.message,
        },
      });
    } catch {
      // Ignore logging failure
    }
    return { synced: false, error: err.message };
  }

  if (!response) {
    return { synced: false };
  }

  const rawText = await response.text();
  let json = null;
  try {
    json = rawText ? JSON.parse(rawText) : {};
  } catch {
    json = null;
  }

  if (!response.ok) {
    const errMsg = json?.message || json?.error || rawText || `HTTP ${response.status}`;
    console.warn(`⚠️ [ERP] variants-upsert HTTP ${response.status} for ${product.sku}: ${errMsg}`);
    try {
      await prisma.integrationLog.create({
        data: {
          service: 'ERP',
          action: 'VARIANTS_UPSERT',
          status: 'FAILED',
          requestPayload: JSON.stringify(payload),
          responsePayload: rawText || null,
          errorMessage: errMsg,
        },
      });
    } catch {
      // Ignore logging failure
    }
    return { synced: false, status: response.status, error: errMsg };
  }

  const body = json?.data && typeof json.data === 'object' && !Array.isArray(json.data) ? json.data : json;
  const returnedErpProductId = normalizeStr(body?.erpProductId ?? body?.product?.erpProductId ?? json?.erpProductId);
  const returnedVariants = Array.isArray(body?.variants)
    ? body.variants
    : Array.isArray(body?.items)
    ? body.items
    : Array.isArray(json?.variants)
    ? json.variants
    : [];

  if (returnedErpProductId && returnedErpProductId !== product.erpProductId) {
    await prisma.product.update({
      where: { id: product.id },
      data: { erpProductId: returnedErpProductId },
    });
    product.erpProductId = returnedErpProductId;
  }

  const localVariants = Array.isArray(product.variants) ? product.variants : [];
  const usedErpVariantIds = new Set();
  const matchedLocalIds = new Set();

  for (const rv of returnedVariants) {
    if (!rv || typeof rv !== 'object') continue;
    const rvStorefrontId = parseInt(rv.storefrontVariantId, 10);
    const rvSku = normalizeStr(rv.sku);
    const rvName = normalizeStr(rv.variantName ?? rv.variantValue);

    const localVariant =
      (Number.isInteger(rvStorefrontId) && localVariants.find((v) => v.id === rvStorefrontId)) ||
      (rvSku && localVariants.find((v) => v.sku === rvSku && !matchedLocalIds.has(v.id))) ||
      (rvName && localVariants.find((v) => v.variantValue === rvName && !matchedLocalIds.has(v.id)));

    if (!localVariant) continue;
    matchedLocalIds.add(localVariant.id);

    const rvErpProductId = normalizeStr(rv.erpProductId) || returnedErpProductId;
    const rvErpVariantId = normalizeStr(rv.erpVariantId);
    const rvBarcode = normalizeStr(rv.barcode);

    const variantUpdate = {};
    if (rvErpProductId) variantUpdate.erpProductId = rvErpProductId;
    if (rvErpVariantId && !usedErpVariantIds.has(rvErpVariantId)) {
      variantUpdate.erpVariantId = rvErpVariantId;
      usedErpVariantIds.add(rvErpVariantId);
    }
    if (rvBarcode && !localVariant.barcode) variantUpdate.barcode = rvBarcode;

    if (Object.keys(variantUpdate).length > 0) {
      await prisma.productVariant.update({
        where: { id: localVariant.id },
        data: variantUpdate,
      });
      Object.assign(localVariant, variantUpdate);
    }
  }

  try {
    await prisma.integrationLog.create({
      data: {
        service: 'ERP',
        action: 'VARIANTS_UPSERT',
        status: 'SUCCESS',
        requestPayload: JSON.stringify(payload),
        responsePayload: rawText || null,
      },
    });
  } catch {
    // Ignore logging failure
  }

  return {
    synced: true,
    erpProductId: product.erpProductId || returnedErpProductId || null,
    updatedVariants: returnedVariants.length,
  };
};

/**
 * Export all active storefront products and variants for POS ERP pull
 * (`GET /api/sync/export-variants`).
 */
const exportActiveVariants = async () => {
  const products = await prisma.product.findMany({
    where: {
      isActive: true,
      NOT: { sku: 'WA-CUSTOM' },
    },
    orderBy: { id: 'asc' },
    include: {
      images: {
        orderBy: [{ isPrimary: 'desc' }, { displayOrder: 'asc' }],
        select: { url: true, isPrimary: true },
      },
      variants: {
        where: { isActive: true },
        orderBy: { id: 'asc' },
      },
    },
  });

  return products.map(buildProductVariantSyncPayload);
};

/**
 * Sync order financials to ERP (/api/sync/order) without modifying stock
 * (used for WA-CUSTOM WhatsApp bills or when deductStock=false).
 */
const syncOrderRecordOnly = async (orderOrId, options = {}) => {
  const { apiUrl, syncSecret, isConfigured } = getErpConfig();
  if (!isConfigured) {
    return { skipped: true, reason: 'ERP_NOT_CONFIGURED' };
  }

  let order = typeof orderOrId === 'object' && orderOrId !== null ? orderOrId : null;
  const orderId = order ? order.id : parseInt(orderOrId, 10);
  if (!orderId || isNaN(orderId)) return { skipped: true };

  if (!order || !Array.isArray(order.items)) {
    order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { product: true, variant: true } } },
    });
  }
  if (!order) return { skipped: true };

  const payload = {
    ...buildErpOrderPayload(order),
    ...(options.status ? { status: options.status } : {}),
    forceUpdate: Boolean(options.force),
  };

  let responseData = null;
  let errorMessage = null;
  let status = 'FAILED';

  try {
    const response = await fetch(`${apiUrl}/api/sync/order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sync-secret': syncSecret,
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const rawText = await response.text();
    try {
      responseData = rawText ? JSON.parse(rawText) : { httpStatus: response.status };
    } catch {
      responseData = { rawText, httpStatus: response.status };
    }
    if (response.ok) status = 'SUCCESS';
    else errorMessage = responseData?.message || responseData?.error || `HTTP ${response.status}`;
  } catch (err) {
    errorMessage = err.message;
  }

  await prisma.integrationLog
    .create({
      data: {
        service: 'ERP',
        action: 'ORDER_RECORD_SYNC',
        referenceType: 'ORDER',
        referenceId: order.id,
        status,
        requestData: payload,
        responseData,
        errorMessage,
      },
    })
    .catch(() => {});

  return { success: status === 'SUCCESS', responseData, errorMessage };
};

/**
 * Export Website & WhatsApp Billing orders for ERP pull (`GET /api/sync/export-orders`).
 */
const exportOrdersForErp = async ({ limit = 1000 } = {}) => {
  const take = Math.min(2000, Math.max(1, parseInt(limit, 10) || 1000));
  const orders = await prisma.order.findMany({
    where: {
      status: {
        in: ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'REFUNDED'],
      },
    },
    orderBy: { createdAt: 'asc' },
    take,
    include: {
      items: {
        include: {
          product: true,
          variant: true,
        },
      },
    },
  });

  return orders.map(buildErpOrderPayload);
};

module.exports = {
  getErpConfig,
  fetchErpCatalog,
  verifyLiveStock,
  syncOrderStockMovement,
  syncOrderRecordOnly,
  syncExplicitStockMovement,
  processErpWebhook,
  reconcileBarcodesFromErp,
  syncFullCatalogFromErp,
  upsertVariantsToErp,
  exportActiveVariants,
  exportOrdersForErp,
  getErpLogs,
  ensureErpSchemaColumns,
};
