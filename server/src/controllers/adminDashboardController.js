const dashboardService = require('../services/dashboardService');
const notificationService = require('../services/notificationService');
const { catchAsync } = require('../middleware/errorHandler');

const getStats = catchAsync(async (req, res) => {
  const stats = await dashboardService.getDashboardStats();
  res.json({
    success: true,
    data: stats,
  });
});

const getNotifications = catchAsync(async (req, res) => {
  const data = await notificationService.getAdminNotifications(req.user.id, {
    limit: req.query.limit,
  });
  res.json({
    success: true,
    data,
  });
});

const markNotificationRead = catchAsync(async (req, res) => {
  const data = await notificationService.markAsRead(req.user.id, req.params.id);
  res.json({
    success: true,
    data,
  });
});

const markAllNotificationsRead = catchAsync(async (req, res) => {
  const data = await notificationService.markAllAsRead(req.user.id);
  res.json({
    success: true,
    data,
  });
});

module.exports = {
  getStats,
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};
