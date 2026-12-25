const express = require('express');
const erpSyncController = require('../controllers/erpSyncController');

const router = express.Router();

// Incoming webhook from Main ERP (POS) -> Storefront
router.post('/erp-stock-webhook', erpSyncController.handleErpStockWebhook);

module.exports = router;
