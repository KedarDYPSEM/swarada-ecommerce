const adminBillingService = require('../services/adminBillingService');
const adminUpiService = require('../services/adminUpiService');
const { catchAsync } = require('../middleware/errorHandler');

const listContacts = catchAsync(async (req, res) => {
  const contacts = await adminBillingService.listContacts();
  res.json({ success: true, data: contacts });
});

const saveContact = catchAsync(async (req, res) => {
  const contact = await adminBillingService.upsertSavedContact(req.body);
  res.status(201).json({ success: true, data: contact });
});

const importContacts = catchAsync(async (req, res) => {
  const result = await adminBillingService.importContacts(req.body.contacts);
  res.json({ success: true, data: result });
});

const deleteContact = catchAsync(async (req, res) => {
  const result = await adminBillingService.deleteContact(req.params.id);
  res.json({ success: true, data: result });
});

const listWhatsAppOrders = catchAsync(async (req, res) => {
  const orders = await adminBillingService.listWhatsAppOrders(req.query);
  res.json({ success: true, data: orders });
});

const createWhatsAppOrder = catchAsync(async (req, res) => {
  const order = await adminBillingService.createWhatsAppOrder(req.body, req.user?.id);
  res.status(201).json({
    success: true,
    message: `WhatsApp order #${order.orderNumber} created and marked CONFIRMED for dispatch`,
    data: order,
  });
});

const updateWhatsAppOrder = catchAsync(async (req, res) => {
  const order = await adminBillingService.updateWhatsAppOrder(
    req.params.id,
    req.body,
    req.user?.id
  );
  res.json({
    success: true,
    message: `WhatsApp order #${order.orderNumber} updated successfully`,
    data: order,
  });
});

const lookupPincode = catchAsync(async (req, res) => {
  const details = await adminBillingService.lookupPincodeDetails(req.params.pincode);
  res.json({ success: true, data: details });
});

const markLabelsPrinted = catchAsync(async (req, res) => {
  const orderIds = req.body?.orderIds || [];
  const data = await adminBillingService.markLabelsPrinted(orderIds);
  res.json({ success: true, data });
});

const cleanupExpiredPhotos = catchAsync(async (req, res) => {
  const retentionDays = req.body?.retentionDays || 50;
  const result = await adminBillingService.cleanupExpiredWhatsAppBillPhotos(retentionDays);
  res.json({
    success: true,
    message: `Cleaned ${result.cleanedOrders} expired order(s), freed ${result.deletedFiles} photo file(s)`,
    data: result,
  });
});

const getDispatchSummary = catchAsync(async (req, res) => {
  const summary = await adminBillingService.getDispatchSummary(req.query);
  res.json({ success: true, data: summary });
});

const scanDispatchBarcode = catchAsync(async (req, res) => {
  const result = await adminBillingService.scanDispatchBarcode(
    req.body?.code || req.body?.orderNumber,
    req.body?.weightKg
  );
  res.json({
    success: true,
    message: result.message,
    data: result,
  });
});

const updateDispatchWeight = catchAsync(async (req, res) => {
  const order = await adminBillingService.updateDispatchWeight(req.params.id, req.body?.weightKg);
  res.json({
    success: true,
    message: `Weight saved for parcel #${order.orderNumber}`,
    data: order,
  });
});

const undoDispatchScan = catchAsync(async (req, res) => {
  const order = await adminBillingService.undoDispatchScan(req.params.id);
  res.json({
    success: true,
    message: `Order #${order.orderNumber} reverted back to Ready to Dispatch`,
    data: order,
  });
});

const listUpiEvents = catchAsync(async (req, res) => {
  const result = await adminUpiService.listUpiEvents();
  res.json({ success: true, data: result });
});

const regenerateUpiToken = catchAsync(async (req, res) => {
  const deviceToken = await adminUpiService.regenerateDeviceToken();
  res.json({ success: true, data: { deviceToken } });
});

const linkUpiEvent = catchAsync(async (req, res) => {
  const result = await adminUpiService.linkUpiEventToOrder(req.params.eventId, req.body.orderId);
  res.json({
    success: true,
    message: `Payment linked to Order #${result.order.orderNumber} and marked PAID`,
    data: result,
  });
});

const setUpiEventStatus = catchAsync(async (req, res) => {
  const event = await adminUpiService.setUpiEventStatus(req.params.eventId, req.body.status);
  res.json({ success: true, data: event });
});

module.exports = {
  listContacts,
  saveContact,
  importContacts,
  deleteContact,
  listWhatsAppOrders,
  createWhatsAppOrder,
  updateWhatsAppOrder,
  lookupPincode,
  markLabelsPrinted,
  cleanupExpiredPhotos,
  getDispatchSummary,
  scanDispatchBarcode,
  updateDispatchWeight,
  undoDispatchScan,
  listUpiEvents,
  regenerateUpiToken,
  linkUpiEvent,
  setUpiEventStatus,
};
