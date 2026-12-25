const express = require('express');
const { requireAdmin } = require('../middleware/admin');

const adminDashboard = require('../controllers/adminDashboardController');
const adminProduct = require('../controllers/adminProductController');
const adminOrder = require('../controllers/adminOrderController');
const adminCustomer = require('../controllers/adminCustomerController');
const adminCoupon = require('../controllers/adminCouponController');
const adminCategory = require('../controllers/adminCategoryController');
const adminBanner = require('../controllers/adminBannerController');
const reviewController = require('../controllers/reviewController');
const reportController = require('../controllers/reportController');
const adminBilling = require('../controllers/adminBillingController');
const erpSyncController = require('../controllers/erpSyncController');

const router = express.Router();

// Apply requireAdmin to all admin routes
router.use(requireAdmin);

// Dashboard stats & live notifications
router.get('/dashboard/stats', adminDashboard.getStats);
router.get('/notifications', adminDashboard.getNotifications);
router.patch('/notifications/read-all', adminDashboard.markAllNotificationsRead);
router.patch('/notifications/:id/read', adminDashboard.markNotificationRead);

// Products
router.get('/erp-catalog', erpSyncController.getErpCatalog);
router.get('/erp-logs', erpSyncController.getErpLogs);
router.post('/erp-sync-now', erpSyncController.syncErpNow);
router.get('/products', adminProduct.listProducts);
router.post('/products/clear-handloom-tags', adminProduct.clearAutoHandloomTags);
router.post('/products', adminProduct.createProduct);
router.get('/products/:id', adminProduct.getProductById);
router.put('/products/:id', adminProduct.updateProduct);
router.patch('/products/:id/toggle-status', adminProduct.toggleProductStatus);
router.delete('/products/:id', adminProduct.deleteProduct);
router.post('/products/:id/duplicate', adminProduct.duplicateProduct);
router.post('/products/:id/adjust-stock', adminProduct.adjustStock);

// Orders
router.get('/orders', adminOrder.listOrders);
router.get('/orders/:id', adminOrder.getOrderById);
router.put('/orders/:id/status', adminOrder.updateOrderStatus);
router.put('/orders/:id/shipment', adminOrder.updateShipmentTracking);
router.post('/orders/:id/cancel', adminOrder.cancelOrder);
router.delete('/orders/:id', adminOrder.deleteOrder);

// Customers
router.get('/customers', adminCustomer.listCustomers);
router.get('/customers/:id', adminCustomer.getCustomerById);
router.put('/customers/:id', adminCustomer.updateCustomer);
router.patch('/customers/:id/status', adminCustomer.toggleCustomerStatus);

// Coupons
router.get('/coupons', adminCoupon.listCoupons);
router.post('/coupons', adminCoupon.createCoupon);
router.put('/coupons/:id', adminCoupon.updateCoupon);
router.delete('/coupons/:id', adminCoupon.deleteCoupon);

// Categories
router.get('/categories', adminCategory.listCategories);
router.post('/categories', adminCategory.createCategory);
router.put('/categories/:id', adminCategory.updateCategory);
router.delete('/categories/:id', adminCategory.deleteCategory);

// Banners
router.get('/banners', adminBanner.listBanners);
router.post('/banners', adminBanner.createBanner);
router.put('/banners/:id', adminBanner.updateBanner);
router.delete('/banners/:id', adminBanner.deleteBanner);

// Reviews Moderation
router.get('/reviews', reviewController.listAdminReviews);
router.put('/reviews/:id/approval', reviewController.toggleApproval);
router.delete('/reviews/:id', reviewController.deleteReview);

// Reports
router.get('/reports/sales', reportController.getSalesReport);

// WhatsApp Custom Billing (Admin Only)
router.get('/billing/contacts', adminBilling.listContacts);
router.post('/billing/contacts', adminBilling.saveContact);
router.post('/billing/contacts/import', adminBilling.importContacts);
router.delete('/billing/contacts/:id', adminBilling.deleteContact);
router.get('/billing/pincode/:pincode', adminBilling.lookupPincode);
router.get('/billing/orders', adminBilling.listWhatsAppOrders);
router.post('/billing/orders', adminBilling.createWhatsAppOrder);
router.put('/billing/orders/:id', adminBilling.updateWhatsAppOrder);
router.post('/billing/orders/mark-printed', adminBilling.markLabelsPrinted);
router.post('/billing/cleanup-expired-photos', adminBilling.cleanupExpiredPhotos);
router.get('/billing/upi-events', adminBilling.listUpiEvents);
router.post('/billing/upi-events/regenerate-token', adminBilling.regenerateUpiToken);
router.post('/billing/upi-events/:eventId/link', adminBilling.linkUpiEvent);
router.patch('/billing/upi-events/:eventId/status', adminBilling.setUpiEventStatus);

// Dispatch Center (Barcode Scanner -> Mark Dispatched)
router.get('/dispatch/summary', adminBilling.getDispatchSummary);
router.post('/dispatch/scan', adminBilling.scanDispatchBarcode);
router.patch('/dispatch/:id/weight', adminBilling.updateDispatchWeight);
router.post('/dispatch/:id/undo', adminBilling.undoDispatchScan);

module.exports = router;
