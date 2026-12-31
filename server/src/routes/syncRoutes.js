const express = require('express');
const erpSyncController = require('../controllers/erpSyncController');

const router = express.Router();

// Incoming webhook from Main ERP (POS) -> Storefront
router.post('/erp-stock-webhook', erpSyncController.handleErpStockWebhook);

// Outbound variant export for Main ERP (POS) -> Storefront sync
router.get('/export-variants', erpSyncController.exportVariants);

// Outbound orders export (Website + WhatsApp Billing) for Main ERP sales/reports sync
router.get('/export-orders', erpSyncController.exportOrders);

module.exports = router;
