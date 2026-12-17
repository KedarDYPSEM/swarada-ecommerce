const prisma = require('../config/database');

const STORE_HOME_STATE = 'maharashtra';
const round2 = (n) => +Number(n || 0).toFixed(2);

const toIstDateKey = (dt) => {
  const ist = new Date(new Date(dt).getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
};

/**
 * Generate Comprehensive Executive Sales, Profit & GST Accounting Reports
 */
const getSalesReport = async (query = {}) => {
  const dateWhere = {};
  if (query.startDate) {
    const raw = String(query.startDate).trim();
    dateWhere.gte = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00+05:30`) : new Date(raw);
  }
  if (query.endDate) {
    const raw = String(query.endDate).trim();
    dateWhere.lte = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T23:59:59.999+05:30`) : new Date(raw);
  }

  const hasDateFilter = Boolean(dateWhere.gte || dateWhere.lte);
  const channel = String(query.channel || '').trim().toUpperCase();
  const channelFilter =
    channel === 'WHATSAPP'
      ? { orderNumber: { startsWith: 'SW-WA-' } }
      : channel === 'WEBSITE'
        ? { NOT: { orderNumber: { startsWith: 'SW-WA-' } } }
        : {};

  const validWhere = {
    status: { notIn: ['CANCELLED', 'REFUNDED'] },
    ...(hasDateFilter ? { createdAt: dateWhere } : {}),
    ...channelFilter,
  };
  const cancelledWhere = {
    status: { in: ['CANCELLED', 'REFUNDED'] },
    ...(hasDateFilter ? { createdAt: dateWhere } : {}),
    ...channelFilter,
  };

  const [orders, cancelledAgg, categories] = await Promise.all([
    prisma.order.findMany({
      where: validWhere,
      orderBy: { createdAt: 'desc' },
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
                purchasePrice: true,
                gstRate: true,
              },
            },
          },
        },
        shipment: {
          select: {
            weight: true,
            status: true,
            provider: true,
            trackingNumber: true,
            shippedAt: true,
          },
        },
        payments: {
          select: {
            method: true,
            status: true,
            amount: true,
          },
        },
      },
    }),
    prisma.order.aggregate({
      where: cancelledWhere,
      _count: { id: true },
      _sum: { totalAmount: true },
    }),
    prisma.category.findMany({
      include: {
        productCategories: {
          include: {
            product: {
              include: {
                orderItems: {
                  where: { order: validWhere },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  let grossSales = 0;
  let totalDiscounts = 0;
  let totalTax = 0;
  let totalShipping = 0;
  let netRevenue = 0;
  let totalTaxableSales = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  let totalCostOfGoods = 0;
  let totalUnitsSold = 0;
  let itemsWithCostCount = 0;
  let itemsWithoutCostCount = 0;
  let websiteOrdersCount = 0;
  let websiteRevenue = 0;
  let whatsappOrdersCount = 0;
  let whatsappRevenue = 0;
  let paidRevenue = 0;
  let pendingRevenue = 0;
  let totalDispatchedWeightKg = 0;

  const paymentMap = new Map();
  const stateGstMap = new Map();
  const productMap = new Map();
  const dailyMap = new Map();
  const orderLedger = [];

  for (const ord of orders) {
    const subtotal = parseFloat(ord.subtotal || 0);
    const discount = parseFloat(ord.discountAmount || 0);
    const shipping = parseFloat(ord.shippingAmount || 0);
    const gst = parseFloat(ord.gstAmount || 0);
    const total = parseFloat(ord.totalAmount || 0);
    const productSalesAfterDiscount = Math.max(0, total - shipping);
    const taxableValue = Math.max(0, round2(productSalesAfterDiscount - gst));

    const stName = String(ord.shippingState || 'Maharashtra').trim() || 'Maharashtra';
    const isIntra = stName.toLowerCase().includes(STORE_HOME_STATE);
    const cgst = isIntra ? round2(gst / 2) : 0;
    const sgst = isIntra ? round2(gst - cgst) : 0;
    const igst = isIntra ? 0 : round2(gst);

    const isWhatsApp =
      String(ord.orderNumber || '').startsWith('SW-WA-') ||
      String(ord.adminNotes || '').includes('[WA_BILL_META]');
    const channel = isWhatsApp ? 'WhatsApp Billing' : 'Website Store';

    if (isWhatsApp) {
      whatsappOrdersCount++;
      whatsappRevenue += total;
    } else {
      websiteOrdersCount++;
      websiteRevenue += total;
    }

    if (String(ord.paymentStatus || '').toUpperCase() === 'PAID') {
      paidRevenue += total;
    } else {
      pendingRevenue += total;
    }

    const weightKg = parseFloat(ord.shipment?.weight || 0) || 0;
    if (weightKg > 0) totalDispatchedWeightKg += weightKg;

    // Order item cost & product profitability
    let orderCost = 0;
    let orderUnits = 0;
    let orderHasFullCost = ord.items.length > 0;

    for (const it of ord.items) {
      const qty = it.quantity || 1;
      const lineTotal = parseFloat(it.total || 0);
      const lineGst = parseFloat(it.gstAmount || 0);
      const lineTaxable = Math.max(0, lineTotal - lineGst);
      const unitPurchase =
        it.product?.purchasePrice !== null && it.product?.purchasePrice !== undefined
          ? parseFloat(it.product.purchasePrice)
          : null;

      orderUnits += qty;
      totalUnitsSold += qty;

      let lineCost = 0;
      if (unitPurchase !== null && Number.isFinite(unitPurchase) && unitPurchase > 0) {
        lineCost = round2(unitPurchase * qty);
        orderCost += lineCost;
        itemsWithCostCount += qty;
      } else {
        orderHasFullCost = false;
        itemsWithoutCostCount += qty;
      }

      const skuKey = `${it.productId || 'custom'}::${it.productSku || it.productName}`;
      const prevProd = productMap.get(skuKey) || {
        id: it.productId,
        name: it.productName,
        sku: it.productSku,
        unitsSold: 0,
        totalRevenue: 0,
        taxTotal: 0,
        taxableTotal: 0,
        costTotal: 0,
        hasCostData: false,
      };
      prevProd.unitsSold += qty;
      prevProd.totalRevenue = round2(prevProd.totalRevenue + lineTotal);
      prevProd.taxTotal = round2(prevProd.taxTotal + lineGst);
      prevProd.taxableTotal = round2(prevProd.taxableTotal + lineTaxable);
      if (lineCost > 0) {
        prevProd.costTotal = round2(prevProd.costTotal + lineCost);
        prevProd.hasCostData = true;
      }
      productMap.set(skuKey, prevProd);
    }

    const orderProfit = round2(taxableValue - orderCost);

    grossSales += subtotal;
    totalDiscounts += discount;
    totalTax += gst;
    totalShipping += shipping;
    netRevenue += total;
    totalTaxableSales += taxableValue;
    cgstTotal += cgst;
    sgstTotal += sgst;
    igstTotal += igst;
    totalCostOfGoods += orderCost;

    // Payment method aggregation
    const pmKey = ord.paymentMethod || 'OTHER';
    const prevPm = paymentMap.get(pmKey) || { method: pmKey, orderCount: 0, revenue: 0 };
    prevPm.orderCount += 1;
    prevPm.revenue = round2(prevPm.revenue + total);
    paymentMap.set(pmKey, prevPm);

    // State-wise GST aggregation
    const stKey = stName.toUpperCase();
    const prevSt = stateGstMap.get(stKey) || {
      state: stName,
      isIntrastate: isIntra,
      orderCount: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalGst: 0,
      invoiceTotal: 0,
    };
    prevSt.orderCount += 1;
    prevSt.taxableValue = round2(prevSt.taxableValue + taxableValue);
    prevSt.cgst = round2(prevSt.cgst + cgst);
    prevSt.sgst = round2(prevSt.sgst + sgst);
    prevSt.igst = round2(prevSt.igst + igst);
    prevSt.totalGst = round2(prevSt.totalGst + gst);
    prevSt.invoiceTotal = round2(prevSt.invoiceTotal + total);
    stateGstMap.set(stKey, prevSt);

    // Daily IST trend
    const dayKey = toIstDateKey(ord.createdAt);
    const prevDay = dailyMap.get(dayKey) || {
      date: dayKey,
      ordersCount: 0,
      unitsSold: 0,
      revenue: 0,
      taxableValue: 0,
      tax: 0,
      costOfGoods: 0,
      profit: 0,
    };
    prevDay.ordersCount += 1;
    prevDay.unitsSold += orderUnits;
    prevDay.revenue = round2(prevDay.revenue + total);
    prevDay.taxableValue = round2(prevDay.taxableValue + taxableValue);
    prevDay.tax = round2(prevDay.tax + gst);
    prevDay.costOfGoods = round2(prevDay.costOfGoods + orderCost);
    prevDay.profit = round2(prevDay.profit + orderProfit);
    dailyMap.set(dayKey, prevDay);

    orderLedger.push({
      id: ord.id,
      orderNumber: ord.orderNumber,
      createdAt: ord.createdAt,
      dateIst: dayKey,
      channel,
      customerName: ord.shippingName,
      phone: ord.shippingPhone,
      city: ord.shippingCity,
      state: stName,
      pincode: ord.shippingPincode,
      status: ord.status,
      paymentMethod: ord.payments?.[0]?.method || ord.paymentMethod,
      paymentStatus: ord.paymentStatus,
      itemsCount: ord.items.length,
      units: orderUnits,
      subtotal: round2(subtotal),
      discountAmount: round2(discount),
      shippingAmount: round2(shipping),
      taxableValue,
      cgst,
      sgst,
      igst,
      gstAmount: round2(gst),
      totalAmount: round2(total),
      costOfGoods: round2(orderCost),
      profit: orderProfit,
      hasFullCost: orderHasFullCost,
      weightKg: round2(weightKg),
    });
  }

  const ordersCount = orders.length;
  const averageOrderValue = ordersCount > 0 ? Math.round(netRevenue / ordersCount) : 0;
  const grossProfit = round2(totalTaxableSales - totalCostOfGoods);
  const grossMarginPct =
    totalTaxableSales > 0 ? round2((grossProfit / totalTaxableSales) * 100) : 0;

  const productProfitability = Array.from(productMap.values())
    .map((p) => {
      const profit = round2(p.taxableTotal - p.costTotal);
      const marginPct = p.taxableTotal > 0 ? round2((profit / p.taxableTotal) * 100) : 0;
      return {
        ...p,
        profit,
        marginPct,
      };
    })
    .sort((a, b) => b.totalRevenue - a.totalRevenue);

  const categoryPerformance = categories
    .map((cat) => {
      let revenue = 0;
      let unitsSold = 0;
      let tax = 0;
      cat.productCategories.forEach((pc) => {
        pc.product.orderItems.forEach((item) => {
          revenue += parseFloat(item.total || 0);
          tax += parseFloat(item.gstAmount || 0);
          unitsSold += item.quantity;
        });
      });

      return {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        unitsSold,
        revenue: round2(revenue),
        tax: round2(tax),
      };
    })
    .filter((c) => c.revenue > 0)
    .sort((a, b) => b.revenue - a.revenue);

  return {
    kpis: {
      ordersCount,
      totalUnitsSold,
      grossSales: round2(grossSales),
      totalDiscounts: round2(totalDiscounts),
      totalTax: round2(totalTax),
      taxableSales: round2(totalTaxableSales),
      totalShipping: round2(totalShipping),
      netRevenue: round2(netRevenue),
      averageOrderValue,
      totalCostOfGoods: round2(totalCostOfGoods),
      grossProfit,
      grossMarginPct,
      itemsWithCostCount,
      itemsWithoutCostCount,
      websiteOrdersCount,
      websiteRevenue: round2(websiteRevenue),
      whatsappOrdersCount,
      whatsappRevenue: round2(whatsappRevenue),
      paidRevenue: round2(paidRevenue),
      pendingRevenue: round2(pendingRevenue),
      totalDispatchedWeightKg: round2(totalDispatchedWeightKg),
      cancelledCount: cancelledAgg._count.id || 0,
      cancelledAmount: round2(parseFloat(cancelledAgg._sum.totalAmount || 0)),
    },
    gstSummary: {
      homeState: 'Maharashtra',
      taxableSales: round2(totalTaxableSales),
      cgstTotal: round2(cgstTotal),
      sgstTotal: round2(sgstTotal),
      igstTotal: round2(igstTotal),
      totalTax: round2(totalTax),
      byState: Array.from(stateGstMap.values()).sort((a, b) => b.taxableValue - a.taxableValue),
    },
    paymentMethodBreakdown: Array.from(paymentMap.values()),
    categoryPerformance,
    topProducts: productProfitability.slice(0, 10),
    productProfitability,
    dailyBreakdown: Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
    orderLedger,
  };
};

module.exports = {
  getSalesReport,
};
