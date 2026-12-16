const express = require('express');
const adminUpiService = require('../services/adminUpiService');
const { catchAsync, AppError } = require('../middleware/errorHandler');

const router = express.Router();

const requireDeviceToken = catchAsync(async (req, res, next) => {
  const token =
    req.headers['x-device-token'] ||
    req.headers.authorization ||
    req.query?.token ||
    '';
  const ok = await adminUpiService.verifyDeviceToken(token);
  if (!ok) {
    return next(new AppError('Invalid or missing device listener token.', 401));
  }
  next();
});

router.get(
  '/ping',
  requireDeviceToken,
  catchAsync(async (req, res) => {
    res.json({
      success: true,
      message: 'Connected to Swarada Saree Center Billing Listener',
      timestamp: new Date().toISOString(),
    });
  })
);

router.post(
  '/events',
  requireDeviceToken,
  catchAsync(async (req, res) => {
    const result = await adminUpiService.ingestUpiNotification(req.body);
    res.status(result.duplicate ? 200 : 201).json({
      success: true,
      duplicate: result.duplicate,
      data: result.event,
    });
  })
);

module.exports = router;
