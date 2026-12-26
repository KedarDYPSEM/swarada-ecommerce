const request = require('supertest');
const jwt = require('jsonwebtoken');

// Mock Prisma client before importing app/services
const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
  },
  product: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  productVariant: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  inventory: {
    upsert: jest.fn(),
    updateMany: jest.fn(),
  },
  inventoryMovement: {
    create: jest.fn(),
  },
  integrationLog: {
    findFirst: jest.fn(),
    create: jest.fn(),
  },
  setting: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
  },
  cart: {
    findUnique: jest.fn(),
    create: jest.fn(),
  },
  cartItem: {
    deleteMany: jest.fn(),
    updateMany: jest.fn(),
  },
  customerAddress: {
    findFirst: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
  },
  order: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    delete: jest.fn(),
  },
  payment: {
    updateMany: jest.fn(),
    update: jest.fn(),
    create: jest.fn(),
  },
  coupon: {
    update: jest.fn(),
  },
  couponUsage: {
    deleteMany: jest.fn(),
    create: jest.fn(),
  },
  shipment: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    upsert: jest.fn(),
  },
  $transaction: jest.fn(async (cb) => cb(mockPrisma)),
};

jest.mock('../../src/config/database', () => mockPrisma);
jest.mock('../../src/services/notificationService', () => ({
  notifyAdminsOrderConfirmed: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../src/services/emailService', () => ({
  sendOrderConfirmation: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../src/integrations/whatsapp/whatsappService', () => ({
  sendWhatsAppNotification: jest.fn().mockResolvedValue(undefined),
  formatOrderConfirmationMessage: jest.fn().mockReturnValue('Order Confirmed'),
}));
jest.mock('../../src/integrations/vyapar/vyaparService', () => ({
  queueOrderSale: jest.fn().mockResolvedValue(undefined),
}));

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret';
process.env.ERP_API_URL = 'https://pos.swaradasareecenter.in';
process.env.ERP_SYNC_SECRET = '178af6f49495139caee79c36c7d357a7246a89f5';

const app = require('../../src/app');
const erpSyncService = require('../../src/services/erpSyncService');
const orderService = require('../../src/services/orderService');
const adminOrderService = require('../../src/services/adminOrderService');
const adminProductService = require('../../src/services/adminProductService');
const adminBillingService = require('../../src/services/adminBillingService');

describe('ERP Inventory Sync Integration', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.integrationLog.create.mockResolvedValue({ id: 1 });
    mockPrisma.integrationLog.findFirst.mockResolvedValue(null);
    mockPrisma.inventory.upsert.mockResolvedValue({});
    mockPrisma.inventory.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.inventoryMovement.create.mockResolvedValue({});
    mockPrisma.setting.findMany.mockResolvedValue([]);
    mockPrisma.setting.findUnique.mockResolvedValue(null);
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  describe('GET /api/admin/erp-catalog', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/admin/erp-catalog');
      expect(res.status).toBe(401);
    });

    it('proxies ERP catalog with x-sync-secret for admin users', async () => {
      const adminToken = jwt.sign(
        { id: 1, role: 'ADMIN', email: 'admin@swarada.com' },
        process.env.JWT_ACCESS_SECRET
      );
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 1,
        email: 'admin@swarada.com',
        role: 'ADMIN',
        isActive: true,
        profile: null,
      });

      const erpItems = [
        {
          erpProductId: 'erp-p1',
          erpVariantId: 'erp-v1',
          name: 'Yeola Paithani Silk',
          variantName: 'Peacock Blue',
          productCode: 'YP-100',
          sku: 'YP-100-PB',
          barcode: '890111222333',
          sellingPrice: 12500,
          mrp: 15000,
          categoryName: 'Paithani',
          brandName: 'Swarada',
          hsnCode: '5007',
          gstRate: 5,
          currentStock: 8,
          availableStock: 6,
        },
      ];

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ items: erpItems }),
      });

      const res = await request(app)
        .get('/api/admin/erp-catalog')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toMatchObject({
        erpProductId: 'erp-p1',
        erpVariantId: 'erp-v1',
        barcode: '890111222333',
        availableStock: 6,
      });
      expect(global.fetch).toHaveBeenCalledWith(
        'https://pos.swaradasareecenter.in/api/sync/catalog',
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({
            'x-sync-secret': process.env.ERP_SYNC_SECRET,
          }),
        })
      );
    });
  });

  describe('POST /api/sync/erp-stock-webhook', () => {
    it('returns 401 if x-sync-secret is missing or invalid', async () => {
      const res = await request(app)
        .post('/api/sync/erp-stock-webhook')
        .set('x-sync-secret', 'wrong-secret')
        .send({ event: 'STOCK_UPDATED', items: [] });

      expect(res.status).toBe(401);
    });

    it('matches variant by erpVariantId (fallback barcode/sku) and updates availableStock, sellingPrice, mrp', async () => {
      mockPrisma.productVariant.findMany
        .mockResolvedValueOnce([
          {
            id: 10,
            productId: 100,
            erpProductId: 'erp-p1',
            erpVariantId: 'erp-v1',
            variantValue: 'Wine Red',
            barcode: '890001',
            sku: 'SAREE-WR',
            stockQuantity: 5,
            product: { id: 100, erpProductId: 'erp-p1', stockQuantity: 8 },
          },
        ])
        .mockResolvedValueOnce([
          { stockQuantity: 3 },
          { stockQuantity: 3 },
        ]);
      mockPrisma.productVariant.update.mockResolvedValue({});
      mockPrisma.product.update.mockResolvedValue({});

      const res = await request(app)
        .post('/api/sync/erp-stock-webhook')
        .set('x-sync-secret', process.env.ERP_SYNC_SECRET)
        .send({
          event: 'STOCK_UPDATED',
          items: [
            {
              erpProductId: 'erp-p1',
              erpVariantId: 'erp-v1',
              barcode: '890001',
              sku: 'SAREE-WR',
              sellingPrice: 13999,
              mrp: 16999,
              currentStock: 4,
              availableStock: 3,
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.updatedCount).toBe(1);

      expect(mockPrisma.productVariant.update).toHaveBeenCalledWith({
        where: { id: 10 },
        data: { stockQuantity: 3 },
      });
      expect(mockPrisma.product.update).toHaveBeenCalledWith({
        where: { id: 100 },
        data: expect.objectContaining({
          stockQuantity: 6,
          sellingPrice: 13999,
          mrp: 16999,
        }),
      });
    });

    it('falls back to matching Product by barcode when no variant matches', async () => {
      mockPrisma.productVariant.findMany.mockResolvedValue([]);
      mockPrisma.product.findFirst
        .mockResolvedValueOnce(null) // erpVariantId miss
        .mockResolvedValueOnce({
          id: 200,
          erpProductId: null,
          erpVariantId: null,
          barcode: '890002',
          sku: 'SAREE-200',
          stockQuantity: 10,
        });
      mockPrisma.productVariant.updateMany.mockResolvedValue({ count: 0 });
      mockPrisma.product.update.mockResolvedValue({});

      const res = await request(app)
        .post('/api/sync/erp-stock-webhook')
        .set('x-sync-secret', process.env.ERP_SYNC_SECRET)
        .send({
          event: 'FULL_CATALOG_SYNC',
          items: [
            {
              erpProductId: 'erp-p2',
              erpVariantId: 'erp-v2',
              barcode: '890002',
              sku: 'SAREE-200',
              sellingPrice: 8500,
              mrp: 9999,
              currentStock: 4,
              availableStock: 2,
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.updatedCount).toBe(1);
      expect(mockPrisma.product.update).toHaveBeenCalledWith({
        where: { id: 200 },
        data: expect.objectContaining({
          stockQuantity: 2,
          sellingPrice: 8500,
          mrp: 9999,
          erpProductId: 'erp-p2',
          erpVariantId: 'erp-v2',
        }),
      });
    });

    it('preserves individual website color split quantities when single POS item (e.g. KCG15) updates stock', async () => {
      mockPrisma.productVariant.findMany.mockResolvedValue([]);
      mockPrisma.product.findFirst.mockResolvedValueOnce({
        id: 300,
        erpProductId: 'ab91',
        erpVariantId: 'f3ee',
        barcode: '8909321010562',
        sku: 'KCG15',
        stockQuantity: 15,
      });
      mockPrisma.product.update.mockResolvedValue({});

      const res = await request(app)
        .post('/api/sync/erp-stock-webhook')
        .set('x-sync-secret', process.env.ERP_SYNC_SECRET)
        .send({
          event: 'STOCK_UPDATED',
          items: [
            {
              erpProductId: 'ab91',
              erpVariantId: 'f3ee',
              barcode: '8909321010562',
              sku: 'VY-32100-561',
              sellingPrice: 960,
              mrp: 1500,
              currentStock: 14,
              availableStock: 14,
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.updatedCount).toBe(1);
      expect(mockPrisma.productVariant.updateMany).not.toHaveBeenCalled();
      expect(mockPrisma.product.update).toHaveBeenCalledWith({
        where: { id: 300 },
        data: expect.objectContaining({
          stockQuantity: 14,
          sellingPrice: 960,
          mrp: 1500,
        }),
      });
    });

    it('matches ONLY the exact variant by storefrontVariantId or barcode without touching sibling variants', async () => {
      mockPrisma.productVariant.findMany
        .mockResolvedValueOnce([
          {
            id: 115,
            productId: 26,
            erpProductId: 'ab91',
            erpVariantId: null,
            variantValue: 'Bottle Green',
            barcode: '8909321010563',
            sku: 'KCG15-CLR3',
            stockQuantity: 1,
            product: { id: 26, erpProductId: 'ab91', stockQuantity: 15 },
          },
        ])
        .mockResolvedValueOnce([
          { stockQuantity: 0 },
          { stockQuantity: 1 },
          { stockQuantity: 1 },
        ]);
      mockPrisma.productVariant.update.mockResolvedValue({});
      mockPrisma.product.update.mockResolvedValue({});

      const res = await request(app)
        .post('/api/sync/erp-stock-webhook')
        .set('x-sync-secret', process.env.ERP_SYNC_SECRET)
        .send({
          event: 'STOCK_UPDATED',
          items: [
            {
              erpProductId: 'ab91',
              erpVariantId: 'erp-v-green',
              storefrontVariantId: 115,
              barcode: '8909321010563',
              sku: 'KCG15-CLR3',
              availableStock: 0,
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.updatedCount).toBe(1);
      expect(mockPrisma.productVariant.updateMany).not.toHaveBeenCalled();
      expect(mockPrisma.productVariant.update).toHaveBeenCalledTimes(1);
      expect(mockPrisma.productVariant.update).toHaveBeenCalledWith({
        where: { id: 115 },
        data: {
          stockQuantity: 0,
          erpVariantId: 'erp-v-green',
        },
      });
      expect(mockPrisma.product.update).toHaveBeenCalledWith({
        where: { id: 26 },
        data: expect.objectContaining({
          stockQuantity: 2,
        }),
      });
    });
  });

  describe('Two-way Variant Sync (/api/sync/export-variants & /api/sync/variants-upsert)', () => {
    it('GET /api/sync/export-variants rejects invalid x-sync-secret with 401', async () => {
      const res = await request(app)
        .get('/api/sync/export-variants')
        .set('x-sync-secret', 'bad-secret');

      expect(res.status).toBe(401);
    });

    it('GET /api/sync/export-variants returns active storefront products and variants', async () => {
      mockPrisma.product.findMany.mockResolvedValueOnce([
        {
          id: 26,
          erpProductId: 'ab91',
          name: 'Kanchipuram Cotton Gold',
          sku: 'KCG15',
          sellingPrice: 960,
          mrp: 1500,
          images: [{ url: 'https://swaradasareecenter.in/uploads/kcg15.jpg', isPrimary: true }],
          variants: [
            {
              id: 113,
              erpVariantId: 'ev-113',
              variantValue: 'Wine Red',
              sku: 'KCG15-CLR1',
              barcode: '890113',
              priceAdjustment: 0,
              stockQuantity: 1,
              imageUrl: 'https://swaradasareecenter.in/uploads/kcg15-red.jpg',
            },
          ],
        },
      ]);

      const res = await request(app)
        .get('/api/sync/export-variants')
        .set('x-sync-secret', process.env.ERP_SYNC_SECRET);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        data: [
          {
            product: {
              erpProductId: 'ab91',
              name: 'Kanchipuram Cotton Gold',
              productCode: 'KCG15',
              sellingPrice: 960,
              imageUrl: 'https://swaradasareecenter.in/uploads/kcg15.jpg',
            },
            variants: [
              {
                storefrontVariantId: 113,
                erpVariantId: 'ev-113',
                variantName: 'Wine Red',
                sku: 'KCG15-CLR1',
                barcode: '890113',
                sellingPrice: 960,
                mrp: 1500,
                stock: 1,
                imageUrl: 'https://swaradasareecenter.in/uploads/kcg15-red.jpg',
              },
            ],
          },
        ],
      });
    });

    it('adminProductService.createProduct calls POS variants-upsert and saves returned IDs & barcodes', async () => {
      mockPrisma.product.findUnique.mockResolvedValue(null);
      mockPrisma.product.create.mockResolvedValue({
        id: 501,
        erpProductId: null,
        name: 'Paithani Silk',
        sku: 'PAI-01',
        sellingPrice: 12000,
        mrp: 15000,
        isActive: true,
        images: [{ url: 'https://swaradasareecenter.in/uploads/pai01.jpg', isPrimary: true }],
        categories: [],
        variants: [
          {
            id: 901,
            erpProductId: null,
            erpVariantId: null,
            variantValue: 'Peacock Blue',
            sku: 'PAI-01-CLR1',
            barcode: null,
            priceAdjustment: 0,
            stockQuantity: 1,
            imageUrl: 'https://swaradasareecenter.in/uploads/pai01-blue.jpg',
          },
        ],
      });
      mockPrisma.product.update.mockResolvedValue({});
      mockPrisma.productVariant.update.mockResolvedValue({});

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            success: true,
            erpProductId: 'erp-p-501',
            variants: [
              {
                storefrontVariantId: 901,
                erpProductId: 'erp-p-501',
                erpVariantId: 'erp-v-901',
                barcode: '890999000901',
              },
            ],
          }),
      });

      const created = await adminProductService.createProduct(
        {
          name: 'Paithani Silk',
          sku: 'PAI-01',
          sellingPrice: 12000,
          mrp: 15000,
          images: ['https://swaradasareecenter.in/uploads/pai01.jpg'],
          variants: [
            {
              variantValue: 'Peacock Blue',
              sku: 'PAI-01-CLR1',
              stockQuantity: 1,
              imageUrl: 'https://swaradasareecenter.in/uploads/pai01-blue.jpg',
            },
          ],
        },
        1
      );

      expect(global.fetch).toHaveBeenCalledWith(
        'https://pos.swaradasareecenter.in/api/sync/variants-upsert',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'x-sync-secret': process.env.ERP_SYNC_SECRET,
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify({
            product: {
              erpProductId: null,
              name: 'Paithani Silk',
              productCode: 'PAI-01',
              sellingPrice: 12000,
              imageUrl: 'https://swaradasareecenter.in/uploads/pai01.jpg',
            },
            variants: [
              {
                storefrontVariantId: 901,
                erpVariantId: null,
                variantName: 'Peacock Blue',
                sku: 'PAI-01-CLR1',
                barcode: '',
                sellingPrice: 12000,
                mrp: 15000,
                stock: 1,
                imageUrl: 'https://swaradasareecenter.in/uploads/pai01-blue.jpg',
              },
            ],
          }),
        })
      );

      expect(mockPrisma.product.update).toHaveBeenCalledWith({
        where: { id: 501 },
        data: { erpProductId: 'erp-p-501' },
      });
      expect(mockPrisma.productVariant.update).toHaveBeenCalledWith({
        where: { id: 901 },
        data: {
          erpProductId: 'erp-p-501',
          erpVariantId: 'erp-v-901',
          barcode: '890999000901',
        },
      });
      expect(created.erpProductId).toBe('erp-p-501');
      expect(created.variants[0].erpVariantId).toBe('erp-v-901');
      expect(created.variants[0].barcode).toBe('890999000901');
    });

    it('preserves distinct local barcodes when POS variants-upsert echoes a single shared barcode', async () => {
      mockPrisma.product.findUnique.mockResolvedValue({
        id: 17,
        erpProductId: 'erp-17',
        name: 'Pocham Pallu Silk',
        sku: 'SN666',
        barcode: null,
        stockQuantity: 2,
      });
      mockPrisma.productVariant.findMany.mockResolvedValue([
        { id: 48 },
        { id: 49 },
      ]);
      mockPrisma.product.update.mockResolvedValue({
        id: 17,
        erpProductId: 'erp-17',
        name: 'Pocham Pallu Silk',
        sku: 'SN666',
        sellingPrice: 999,
        mrp: 1450,
        images: [],
        categories: [],
        attributes: [],
        variants: [
          {
            id: 48,
            erpProductId: 'erp-17',
            erpVariantId: 'ev-48',
            variantValue: 'Purple',
            sku: 'SN666-CLR1',
            barcode: 'PP966',
            priceAdjustment: 0,
            stockQuantity: 1,
          },
          {
            id: 49,
            erpProductId: 'erp-17',
            erpVariantId: 'ev-49',
            variantValue: 'Petrol blue',
            sku: 'SN666-CLR2',
            barcode: 'PP727',
            priceAdjustment: 0,
            stockQuantity: 1,
          },
        ],
      });
      mockPrisma.productVariant.update.mockResolvedValue({});

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            success: true,
            data: {
              erpProductId: 'erp-17',
              variants: [
                {
                  storefrontVariantId: '48',
                  erpVariantId: 'ev-48',
                  variantName: 'Purple',
                  sku: 'SN666-CLR1',
                  barcode: 'PP727',
                },
                {
                  storefrontVariantId: '49',
                  erpVariantId: 'ev-49',
                  variantName: 'Petrol blue',
                  sku: 'SN666-CLR2',
                  barcode: 'PP727',
                },
              ],
            },
          }),
      });

      const updated = await adminProductService.updateProduct(17, { name: 'Pocham Pallu Silk' }, 1);
      expect(updated.variants[0].barcode).toBe('PP966');
      expect(updated.variants[1].barcode).toBe('PP727');
    });
  });

  describe('Live Stock Verification & Order Movements', () => {
    it('ignores shared-barcode collision from a different variant and uses local variant stock (e.g. KG24 Orange has 3)', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            success: true,
            data: [
              {
                barcode: 'KG191',
                erpVariantId: '82ce1e94-shewali-green',
                storefrontVariantId: '110',
                variantName: 'Shewali Green',
                availableStock: 0,
                currentStock: 0,
              },
            ],
          }),
      });

      const res = await erpSyncService.verifyLiveStock([
        {
          product: { id: 25, name: 'Kalyani Gadhwal ', sku: 'KG24', stockQuantity: 31 },
          variant: {
            id: 92,
            variantValue: 'Orange',
            sku: 'KG24-CLR4',
            barcode: 'KG191',
            erpVariantId: 'a2015fbb-orange',
            stockQuantity: 3,
          },
          quantity: 1,
          productName: 'Kalyani Gadhwal ',
        },
      ]);

      expect(res.results[0]).toMatchObject({
        sku: 'KG24-CLR4',
        availableStock: 3,
        status: 'NOT_RETURNED',
      });
      expect(mockPrisma.productVariant.update).not.toHaveBeenCalled();
    });

    it('trusts positive local variant stock when POS mirrors storefront variant at 0 opening stock', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            success: true,
            data: [
              {
                barcode: 'KG191',
                erpVariantId: 'a2015fbb-orange',
                storefrontVariantId: '92',
                variantName: 'Orange',
                availableStock: 0,
                currentStock: 0,
              },
            ],
          }),
      });

      const res = await erpSyncService.verifyLiveStock([
        {
          product: { id: 25, name: 'Kalyani Gadhwal ', sku: 'KG24', stockQuantity: 31 },
          variant: {
            id: 92,
            variantValue: 'Orange',
            sku: 'KG24-CLR4',
            barcode: 'KG191',
            erpVariantId: 'a2015fbb-orange',
            stockQuantity: 3,
          },
          quantity: 1,
          productName: 'Kalyani Gadhwal ',
        },
      ]);

      expect(res.results[0]).toMatchObject({
        sku: 'KG24-CLR4',
        availableStock: 3,
        status: 'OK_LOCAL_STOCK',
      });
      expect(mockPrisma.productVariant.update).not.toHaveBeenCalled();
    });

    it('adminBillingService.scanDispatchBarcode marks CONFIRMED order as SHIPPED without error', async () => {
      mockPrisma.order.findFirst.mockResolvedValueOnce({
        id: 888,
        orderNumber: 'SW-WA-20261226-3758',
        status: 'CONFIRMED',
        items: [],
        shipment: null,
        payments: [],
      });
      mockPrisma.shipment.findUnique.mockResolvedValueOnce(null);
      mockPrisma.shipment.create.mockResolvedValueOnce({ id: 1, orderId: 888, status: 'IN_TRANSIT' });
      mockPrisma.order.update.mockResolvedValueOnce({
        id: 888,
        orderNumber: 'SW-WA-20261226-3758',
        status: 'SHIPPED',
      });

      const res = await adminBillingService.scanDispatchBarcode('SW-WA-20261226-3758', 0.75);
      expect(res.alreadyDispatched).toBe(false);
      expect(res.order.status).toBe('SHIPPED');
      expect(mockPrisma.shipment.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          orderId: 888,
          trackingNumber: 'SW-WA-20261226-3758',
          status: 'IN_TRANSIT',
          weight: 0.75,
        }),
      });
    });
    it('blocks checkout if ERP /api/sync/stock reports insufficient availableStock', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            items: [{ barcode: '890999', availableStock: 1, currentStock: 1 }],
          }),
      });

      mockPrisma.cart.findUnique.mockResolvedValue({
        id: 1,
        sessionId: 'sess-1',
        items: [
          {
            productId: 50,
            variantId: 51,
            quantity: 2,
            product: {
              id: 50,
              name: 'Kanjivaram Silk',
              sku: 'KJ-50',
              barcode: '890999',
              sellingPrice: 15000,
              stockQuantity: 5,
              isActive: true,
            },
            variant: {
              id: 51,
              variantValue: 'Gold',
              sku: 'KJ-50-G',
              barcode: '890999',
              erpVariantId: 'erp-v51',
              stockQuantity: 5,
            },
          },
        ],
      });
      mockPrisma.productVariant.update.mockResolvedValue({ id: 51, productId: 50, stockQuantity: 1 });
      mockPrisma.productVariant.findMany.mockResolvedValue([{ stockQuantity: 1 }]);
      mockPrisma.product.update.mockResolvedValue({});

      await expect(
        orderService.createOrder({
          userId: 10,
          sessionId: 'sess-1',
          paymentMethod: 'COD',
          shippingDetails: {
            shippingName: 'Asha Patil',
            shippingPhone: '9876543210',
            shippingAddressLine1: '101 Lotus Apt',
            shippingAddressLine2: 'Rajarampuri',
            shippingCity: 'Kolhapur',
            shippingState: 'Maharashtra',
            shippingPincode: '416008',
          },
        })
      ).rejects.toThrow(/Insufficient live stock/i);

      expect(global.fetch).toHaveBeenCalledWith(
        'https://pos.swaradasareecenter.in/api/sync/stock?barcodes=890999',
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({
            'x-sync-secret': process.env.ERP_SYNC_SECRET,
          }),
        })
      );
    });

    it('sends deduct stock-movement on confirmed order and restore on cancel', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true }),
      });

      const order = {
        id: 777,
        orderNumber: 'SW-2026-1077',
        status: 'CONFIRMED',
        items: [
          {
            quantity: 2,
            productSku: 'KJ-50',
            product: { id: 50, sku: 'KJ-50', barcode: '890999', erpVariantId: null },
            variant: { id: 51, sku: 'KJ-50-G', barcode: '890999', erpVariantId: 'erp-v51' },
          },
        ],
      };

      const deductRes = await erpSyncService.syncOrderStockMovement(order, 'deduct');
      expect(deductRes.success).toBe(true);
      expect(global.fetch).toHaveBeenCalledWith(
        'https://pos.swaradasareecenter.in/api/sync/stock-movement',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'x-sync-secret': process.env.ERP_SYNC_SECRET,
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify({
            externalOrderId: 777,
            source: 'WEBSITE',
            mode: 'deduct',
            items: [
              {
                erpVariantId: 'erp-v51',
                barcode: '890999',
                sku: 'KJ-50-G',
                quantity: 2,
              },
            ],
          }),
        })
      );

      // Now simulate admin marking the order RETURNED -> triggers restore
      mockPrisma.order.findUnique.mockResolvedValue({
        id: 777,
        orderNumber: 'SW-2026-1077',
        status: 'DELIVERED',
        adminNotes: null,
        confirmedAt: new Date(),
        shippedAt: new Date(),
        deliveredAt: new Date(),
        cancelledAt: null,
      });
      mockPrisma.order.update.mockResolvedValue({
        ...order,
        status: 'RETURNED',
      });
      mockPrisma.integrationLog.findFirst.mockResolvedValue({
        action: 'STOCK_DEDUCT',
        status: 'SUCCESS',
      });

      await adminOrderService.updateOrderStatus(777, 'RETURNED', 'Customer returned parcel');
      // Allow background promise tick
      await new Promise((r) => setImmediate(r));

      expect(global.fetch).toHaveBeenLastCalledWith(
        'https://pos.swaradasareecenter.in/api/sync/stock-movement',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            externalOrderId: 777,
            source: 'WEBSITE',
            mode: 'restore',
            items: [
              {
                erpVariantId: 'erp-v51',
                barcode: '890999',
                sku: 'KJ-50-G',
                quantity: 2,
              },
            ],
          }),
        })
      );
    });
  });
});
