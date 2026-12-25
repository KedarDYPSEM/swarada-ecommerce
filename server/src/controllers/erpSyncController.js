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

/**
 * Admin-protected trigger to sync all matched storefront products from ERP catalog
 */
const syncErpNow = catchAsync(async (req, res) => {
  const result = await erpSyncService.syncFullCatalogFromErp();
  res.json({
    success: true,
    message: `Synced from ERP: ${result.updatedCount} updated out of ${result.totalReceived} ERP items.`,
    data: result,
  });
});

/**
 * Admin-protected endpoint to inspect recent ERP sync logs
 */
const getErpLogs = catchAsync(async (req, res) => {
  const logs = await erpSyncService.getErpLogs(req.query.limit);
  res.json({
    success: true,
    data: logs,
  });
});

module.exports = {
  getErpCatalog,
  handleErpStockWebhook,
  syncErpNow,
  getErpLogs,
};
