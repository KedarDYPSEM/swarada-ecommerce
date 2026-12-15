const adminBillingService = require('../services/adminBillingService');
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
  const orders = await adminBillingService.listWhatsAppOrders(req.query.limit);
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

module.exports = {
  listContacts,
  saveContact,
  importContacts,
  deleteContact,
  listWhatsAppOrders,
  createWhatsAppOrder,
};
