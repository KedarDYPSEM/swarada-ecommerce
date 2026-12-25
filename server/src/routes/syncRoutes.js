const express = require('express');
const erpSyncController = require('../controllers/erpSyncController');

const router = express.Router();

// Incoming webhook from Main ERP (POS) -> Storefront
router.post('/erp-stock-webhook', erpSyncController.handleErpStockWebhook);

// Outbound variant export for Main ERP (POS) -> Storefront sync
router.get('/export-variants', erpSyncController.exportVariants);

module.exports = router;
