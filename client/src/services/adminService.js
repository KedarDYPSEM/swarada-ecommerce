import api from './api';

const adminService = {
  // Dashboard Stats
  getDashboardStats: async () => {
    const res = await api.get('/admin/dashboard/stats');
    return res.data;
  },

  // Products
  getErpCatalog: async (params = {}) => {
    const res = await api.get('/admin/erp-catalog', { params });
    return res.data;
  },
  syncErpNow: async () => {
    const res = await api.post('/admin/erp-sync-now', {});
    return res.data;
  },
  getProducts: async (params = {}) => {
    const res = await api.get('/admin/products', { params });
    return res.data;
  },
  getProductById: async (id) => {
    const res = await api.get(`/admin/products/${id}`);
    return res.data;
  },
  createProduct: async (productData) => {
    const res = await api.post('/admin/products', productData);
    return res.data;
  },
  updateProduct: async (id, productData) => {
    const res = await api.put(`/admin/products/${id}`, productData);
    return res.data;
  },
  toggleProductStatus: async (id) => {
    const res = await api.patch(`/admin/products/${id}/toggle-status`);
    return res.data;
  },
  duplicateProduct: async (id) => {
    const res = await api.post(`/admin/products/${id}/duplicate`);
    return res.data;
  },
  deleteProduct: async (id) => {
    const res = await api.delete(`/admin/products/${id}`);
    return res.data;
  },
  adjustStock: async (id, data) => {
    const res = await api.post(`/admin/products/${id}/adjust-stock`, data);
    return res.data;
  },
  clearAutoHandloomTags: async () => {
    const res = await api.post('/admin/products/clear-handloom-tags', {});
    return res.data;
  },

  // Orders
  getOrders: async (params = {}) => {
    const res = await api.get('/admin/orders', { params });
    return res.data;
  },
  getOrderById: async (id) => {
    const res = await api.get(`/admin/orders/${id}`);
    return res.data;
  },
  updateOrderStatus: async (id, data) => {
    const res = await api.put(`/admin/orders/${id}/status`, data);
    return res.data;
  },
  updateShipmentTracking: async (id, data) => {
    const res = await api.put(`/admin/orders/${id}/shipment`, data);
    return res.data;
  },
  cancelOrder: async (id, data) => {
    const res = await api.post(`/admin/orders/${id}/cancel`, data);
    return res.data;
  },
  deleteOrder: async (id) => {
    const res = await api.delete(`/admin/orders/${id}`);
    return res.data;
  },

  // Customers
  getCustomers: async (params = {}) => {
    const res = await api.get('/admin/customers', { params });
    return res.data;
  },
  getCustomerById: async (id) => {
    const res = await api.get(`/admin/customers/${id}`);
    return res.data;
  },
  updateCustomer: async (id, data) => {
    const res = await api.put(`/admin/customers/${id}`, data);
    return res.data;
  },
  toggleCustomerStatus: async (id) => {
    const res = await api.patch(`/admin/customers/${id}/status`);
    return res.data;
  },

  // Coupons
  getCoupons: async () => {
    const res = await api.get('/admin/coupons');
    return res.data;
  },
  createCoupon: async (couponData) => {
    const res = await api.post('/admin/coupons', couponData);
    return res.data;
  },
  updateCoupon: async (id, couponData) => {
    const res = await api.put(`/admin/coupons/${id}`, couponData);
    return res.data;
  },
  deleteCoupon: async (id) => {
    const res = await api.delete(`/admin/coupons/${id}`);
    return res.data;
  },

  // Categories
  getCategories: async () => {
    const res = await api.get('/admin/categories');
    return res.data;
  },
  createCategory: async (categoryData) => {
    const res = await api.post('/admin/categories', categoryData);
    return res.data;
  },
  updateCategory: async (id, categoryData) => {
    const res = await api.put(`/admin/categories/${id}`, categoryData);
    return res.data;
  },
  deleteCategory: async (id) => {
    const res = await api.delete(`/admin/categories/${id}`);
    return res.data;
  },

  // Banners
  getBanners: async () => {
    const res = await api.get('/admin/banners');
    return res.data;
  },
  createBanner: async (bannerData) => {
    const res = await api.post('/admin/banners', bannerData);
    return res.data;
  },
  updateBanner: async (id, bannerData) => {
    const res = await api.put(`/admin/banners/${id}`, bannerData);
    return res.data;
  },
  deleteBanner: async (id) => {
    const res = await api.delete(`/admin/banners/${id}`);
    return res.data;
  },

  // Reviews
  getReviews: async (params = {}) => {
    const res = await api.get('/admin/reviews', { params });
    return res.data;
  },
  toggleReviewApproval: async (id, isApproved) => {
    const res = await api.put(`/admin/reviews/${id}/approval`, { isApproved });
    return res.data;
  },
  deleteReview: async (id) => {
    const res = await api.delete(`/admin/reviews/${id}`);
    return res.data;
  },

  // Reports
  getSalesReport: async (params = {}) => {
    const res = await api.get('/admin/reports/sales', { params });
    return res.data;
  },

  // Media Upload (Images & Videos)
  uploadImage: async (file) => {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('file', file);
    const res = await api.post('/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
  uploadVideo: async (file) => {
    const formData = new FormData();
    formData.append('video', file);
    formData.append('file', file);
    const res = await api.post('/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
  uploadImages: async (files) => {
    const formData = new FormData();
    Array.from(files).forEach((file) => formData.append('images', file));
    const res = await api.post('/upload/multiple', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  // Notifications
  getNotifications: async (limit = 20) => {
    const res = await api.get('/admin/notifications', { params: { limit } });
    return res.data;
  },
  markNotificationRead: async (id) => {
    const res = await api.patch(`/admin/notifications/${id}/read`);
    return res.data;
  },
  markAllNotificationsRead: async () => {
    const res = await api.patch('/admin/notifications/read-all');
    return res.data;
  },

  // Settings & Menu Management
  getSettings: async () => {
    const res = await api.get('/settings');
    return res.data;
  },
  updateSettings: async (settingsData) => {
    const res = await api.put('/settings', settingsData);
    return res.data;
  },
  getPublicSettings: async () => {
    const res = await api.get('/settings/public');
    return res.data;
  },
  testEmailSettings: async (to) => {
    const res = await api.post('/settings/test-email', { to });
    return res.data;
  },

  // WhatsApp Custom Billing (Admin Only)
  getBillingContacts: async () => {
    const res = await api.get('/admin/billing/contacts');
    return res.data;
  },
  saveBillingContact: async (data) => {
    const res = await api.post('/admin/billing/contacts', data);
    return res.data;
  },
  importBillingContacts: async (contacts) => {
    const res = await api.post('/admin/billing/contacts/import', { contacts });
    return res.data;
  },
  deleteBillingContact: async (id) => {
    const res = await api.delete(`/admin/billing/contacts/${id}`);
    return res.data;
  },
  lookupBillingPincode: async (pincode) => {
    const res = await api.get(`/admin/billing/pincode/${pincode}`);
    return res.data;
  },
  getWhatsAppOrders: async (paramsOrLimit = 50) => {
    const params =
      typeof paramsOrLimit === 'object' && paramsOrLimit !== null
        ? paramsOrLimit
        : { limit: paramsOrLimit };
    const res = await api.get('/admin/billing/orders', { params });
    return res.data;
  },
  createWhatsAppOrder: async (orderData) => {
    const res = await api.post('/admin/billing/orders', orderData);
    return res.data;
  },
  updateWhatsAppOrder: async (id, orderData) => {
    const res = await api.put(`/admin/billing/orders/${id}`, orderData);
    return res.data;
  },
  markBillingLabelsPrinted: async (orderIds = []) => {
    const res = await api.post('/admin/billing/orders/mark-printed', { orderIds });
    return res.data;
  },
  cleanupExpiredBillingPhotos: async () => {
    const res = await api.post('/admin/billing/cleanup-expired-photos', {});
    return res.data;
  },
  getUpiEvents: async () => {
    const res = await api.get('/admin/billing/upi-events');
    return res.data;
  },
  regenerateUpiToken: async () => {
    const res = await api.post('/admin/billing/upi-events/regenerate-token');
    return res.data;
  },
  linkUpiEventToOrder: async (eventId, orderId) => {
    const res = await api.post(`/admin/billing/upi-events/${eventId}/link`, { orderId });
    return res.data;
  },
  setUpiEventStatus: async (eventId, status) => {
    const res = await api.patch(`/admin/billing/upi-events/${eventId}/status`, { status });
    return res.data;
  },

  // Dispatch Center
  getDispatchSummary: async (params = {}) => {
    const res = await api.get('/admin/dispatch/summary', { params });
    return res.data;
  },
  scanDispatchBarcode: async (code, weightKg = null) => {
    const res = await api.post('/admin/dispatch/scan', { code, weightKg });
    return res.data;
  },
  updateDispatchWeight: async (id, weightKg) => {
    const res = await api.patch(`/admin/dispatch/${id}/weight`, { weightKg });
    return res.data;
  },
  undoDispatchScan: async (id) => {
    const res = await api.post(`/admin/dispatch/${id}/undo`, {});
    return res.data;
  },
};

export const adminOrderService = adminService;
export default adminService;
