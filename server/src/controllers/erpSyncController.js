const erpSyncService = require('../services/erpSyncService');
const { catchAsync } = require('../middleware/errorHandler');

/**
 * Admin-protected proxy for GET ${ERP_API_URL}/api/sync/catalog
 */
const getErpCatalog = catchAsync(async (req, res) => {
  const items = await erpSyncService.fetchErpCatalog(req.query);
  res.json({
    success: true,
    data: items,
    total: items.length,
  });
});

/**
 * Public webhook receiver for ERP -> Website stock/catalog sync
 * Verifies x-sync-secret header against process.env.ERP_SYNC_SECRET
 */
const handleErpStockWebhook = catchAsync(async (req, res) => {
  const incomingSecret = req.headers['x-sync-secret'];
  const expectedSecret = (process.env.ERP_SYNC_SECRET || '').trim();

  if (!expectedSecret || !incomingSecret || incomingSecret !== expectedSecret) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized: Invalid or missing x-sync-secret header.',
    });
  }

  const result = await erpSyncService.processErpWebhook(req.body);
  return res.status(200).json(result);
});

module.exports = {
  getErpCatalog,
  handleErpStockWebhook,
};
