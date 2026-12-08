const nodemailer = require('nodemailer');
const prisma = require('../config/database');

const getSmtpConfig = async () => {
  let dbMap = {};
  try {
    const rows = await prisma.setting.findMany({
      where: {
        key: { in: ['smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'email_from'] },
      },
    });
    rows.forEach((r) => {
      dbMap[r.key] = r.value;
    });
  } catch (e) {}

  const host = (dbMap.smtp_host || process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = parseInt(dbMap.smtp_port || process.env.SMTP_PORT || '587', 10) || 587;
  const user = (dbMap.smtp_user || process.env.SMTP_USER || 'kedardyp@gmail.com').trim();
  const pass = (dbMap.smtp_pass || process.env.SMTP_PASS || '').trim();
  const from = (dbMap.email_from || process.env.EMAIL_FROM || `"Swarada Saree Center" <${user}>`).trim();

  const isConfigured = Boolean(host && user && pass && pass !== 'placeholder_pass');

  return { host, port, user, pass, from, isConfigured };
};

const getTransporter = async () => {
  const cfg = await getSmtpConfig();

  if (cfg.isConfigured) {
    const mailer = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.port === 465,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
    });
    return { mailer, cfg };
  }

  // Stream fallback when SMTP credentials are not configured
  const mailer = nodemailer.createTransport({
    streamTransport: true,
    newline: 'unix',
    buffer: true,
  });
  return { mailer, cfg };
};

/**
 * Send Order Confirmation Email
 */
const sendOrderConfirmation = async (order) => {
  if (!order.shippingEmail || order.shippingEmail.includes('@customer.swarada.com')) return;

  const { mailer, cfg } = await getTransporter();

  const itemsHtml = order.items
    ?.map(
      (it) => `
    <tr>
      <td style="padding: 10px; border-bottom: 1px solid #eee;">
        <strong>${it.productName}</strong><br/>
        <span style="font-size: 11px; color: #777;">Code: ${it.sku}</span>
      </td>
      <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: center;">${it.quantity}</td>
      <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: right;">₹${it.total}</td>
    </tr>
  `
    )
    .join('');

  const html = `
    <div style="font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #292323; background-color: #FFF9F0; padding: 24px; border: 1px solid #e0d5c1; border-radius: 8px;">
      <div style="text-align: center; border-bottom: 2px solid #C5A05A; padding-bottom: 16px;">
        <h1 style="color: #641B32; margin: 0; font-size: 24px; font-weight: bold; letter-spacing: 1px;">SWARADA SAREE CENTER</h1>
        <p style="color: #C5A05A; margin: 4px 0 0; font-size: 12px; letter-spacing: 2px; text-transform: uppercase;">Kolhapur • Pure Handloom Tradition</p>
      </div>

      <div style="padding: 20px 0;">
        <h2 style="color: #641B32; font-size: 18px;">Namaste ${order.shippingName},</h2>
        <p style="font-size: 14px; line-height: 1.6;">Thank you for your order! We are delighted to prepare your authentic handloom sarees with our signature packaging.</p>

        <div style="background: #ffffff; padding: 16px; border-radius: 6px; margin: 20px 0; border: 1px solid #eee;">
          <p style="margin: 0 0 10px; font-size: 13px;"><strong>Order Reference:</strong> <span style="color: #641B32;">${order.orderNumber}</span></p>
          <p style="margin: 0 0 10px; font-size: 13px;"><strong>Payment Method:</strong> ${order.paymentMethod} (${order.paymentStatus})</p>
          <p style="margin: 0; font-size: 13px;"><strong>Delivery Destination:</strong> ${order.shippingAddress1}, ${order.shippingCity}, ${order.shippingState} - ${order.shippingPincode}</p>
        </div>

        <h3 style="font-size: 14px; color: #641B32; text-transform: uppercase; letter-spacing: 1px;">Items in Your Order</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px; background: #ffffff; border-radius: 6px; overflow: hidden;">
          <thead>
            <tr style="background-color: #641B32; color: #ffffff;">
              <th style="padding: 10px; text-align: left;">Saree</th>
              <th style="padding: 10px; text-align: center;">Qty</th>
              <th style="padding: 10px; text-align: right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="2" style="padding: 12px 10px; text-align: right; font-weight: bold; font-size: 14px;">Total Payable:</td>
              <td style="padding: 12px 10px; text-align: right; font-weight: bold; font-size: 16px; color: #641B32;">₹${order.totalAmount}</td>
            </tr>
          </tfoot>
        </table>

        <div style="margin-top: 24px; text-align: center; font-size: 12px; color: #777;">
          <p>Questions about your order? WhatsApp us at <strong>+91 93255 85754</strong> or email support@swaradasarees.com</p>
          <p>Swarada Saree Center, Mahadwar Road, Kolhapur, Maharashtra 416002</p>
        </div>
      </div>
    </div>
  `;

  try {
    const info = await mailer.sendMail({
      from: cfg.from,
      to: order.shippingEmail,
      subject: `Order Confirmed: ${order.orderNumber} – Swarada Saree Center, Kolhapur`,
      html,
    });
    console.log(`✉️ Order confirmation email queued for ${order.shippingEmail}`);
    return info;
  } catch (err) {
    console.warn('Failed to send confirmation email:', err.message);
  }
};

/**
 * Send Shipping Dispatch Email
 */
const sendShippingDispatch = async (order, shipment) => {
  if (!order.shippingEmail || order.shippingEmail.includes('@customer.swarada.com')) return;

  const { mailer, cfg } = await getTransporter();

  const html = `
    <div style="font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #292323; background-color: #FFF9F0; padding: 24px; border: 1px solid #e0d5c1; border-radius: 8px;">
      <div style="text-align: center; border-bottom: 2px solid #C5A05A; padding-bottom: 16px;">
        <h1 style="color: #641B32; margin: 0; font-size: 24px; font-weight: bold;">SWARADA SAREE CENTER</h1>
        <p style="color: #C5A05A; margin: 4px 0 0; font-size: 12px; letter-spacing: 2px;">Your Consignment is on its way!</p>
      </div>

      <div style="padding: 20px 0;">
        <h2 style="color: #641B32; font-size: 18px;">Good News ${order.shippingName}!</h2>
        <p style="font-size: 14px; line-height: 1.6;">Your package has been carefully steamed, packaged in silk mark protective covers, and handed over to our courier partner.</p>

        <div style="background: #ffffff; padding: 16px; border-radius: 6px; margin: 20px 0; border: 1px solid #eee;">
          <p style="margin: 0 0 10px; font-size: 13px;"><strong>Order ID:</strong> ${order.orderNumber}</p>
          <p style="margin: 0 0 10px; font-size: 13px;"><strong>Logistics Partner:</strong> ${shipment.provider}</p>
          <p style="margin: 0 0 10px; font-size: 14px;"><strong>AWB Tracking Number:</strong> <span style="font-family: monospace; color: #641B32; font-weight: bold;">${shipment.awbNumber}</span></p>
          <p style="margin: 0; font-size: 13px;"><strong>Estimated Arrival:</strong> ${new Date(shipment.estimatedDelivery).toLocaleDateString('en-IN')}</p>
        </div>
      </div>
    </div>
  `;

  try {
    const info = await mailer.sendMail({
      from: cfg.from,
      to: order.shippingEmail,
      subject: `Dispatched: Order ${order.orderNumber} is on its way via ${shipment.provider}`,
      html,
    });
    return info;
  } catch (err) {
    console.warn('Failed to send shipping email:', err.message);
  }
};

/**
 * Send Password Reset & Temporary Credentials Email
 */
const sendPasswordResetEmail = async ({ to, resetUrl, recipientName = 'Valued Customer' }) => {
  const { mailer, cfg } = await getTransporter();

  if (!cfg.isConfigured) {
    return {
      success: false,
      error: `Email SMTP password is not configured yet for ${cfg.user}. Please configure your Hostinger Email or Gmail App Password in Admin Settings → Admin Account & Password (or server/.env SMTP_PASS).`,
    };
  }

  const html = `
    <div style="font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #292323; background-color: #FFF9F0; padding: 24px; border: 1px solid #e0d5c1; border-radius: 8px;">
      <div style="text-align: center; border-bottom: 2px solid #C5A05A; padding-bottom: 16px;">
        <h1 style="color: #641B32; margin: 0; font-size: 24px; font-weight: bold; letter-spacing: 1px;">SWARADA SAREE CENTER</h1>
        <p style="color: #C5A05A; margin: 4px 0 0; font-size: 12px; letter-spacing: 2px; text-transform: uppercase;">Kolhapur • Account Security</p>
      </div>

      <div style="padding: 24px 0;">
        <h2 style="color: #641B32; font-size: 18px; margin-top: 0;">Change Your Password</h2>
        <p style="font-size: 14px; line-height: 1.6; color: #444;">
          Namaste ${recipientName},<br/>
          We received a request to change or reset the password for your Swarada Saree Center account linked to <strong>${to}</strong>.
        </p>

        <div style="text-align: center; margin: 28px 0;">
          <a href="${resetUrl}" style="background-color: #641B32; color: #ffffff; padding: 14px 32px; text-decoration: none; font-size: 14px; font-weight: bold; border-radius: 999px; display: inline-block; letter-spacing: 0.5px;">
            Change Password Now
          </a>
          <p style="margin-top: 12px; font-size: 12px; color: #777;">
            Or copy and paste this link into your browser:<br/>
            <span style="word-break: break-all; color: #641B32;">${resetUrl}</span>
          </p>
          <p style="margin-top: 10px; font-size: 11px; color: #888;">
            This link is valid for 1 hour. If you did not request a password change, you can safely ignore this email.
          </p>
        </div>

        <div style="margin-top: 30px; padding-top: 16px; border-top: 1px solid #e0d5c1; text-align: center; font-size: 12px; color: #777;">
          <p style="margin: 0;">Swarada Saree Center • Flagship Store: Mahadwar Road, Kolhapur 416002</p>
          <p style="margin: 4px 0 0;">Support: +91 93255 85754</p>
        </div>
      </div>
    </div>
  `;

  try {
    const info = await mailer.sendMail({
      from: cfg.from,
      to,
      subject: `Change Your Password – Swarada Saree Center`,
      html,
    });
    console.log(`✉️ Password reset email successfully dispatched from ${cfg.user} to ${to}`);
    return { success: true, info };
  } catch (err) {
    console.warn(`Failed to dispatch reset email to ${to}:`, err.message);
    return { success: false, error: err.message };
  }
};

/**
 * Send a test email using current SMTP config
 */
const sendTestEmail = async (to) => {
  const { mailer, cfg } = await getTransporter();
  if (!cfg.isConfigured) {
    return {
      success: false,
      error: `SMTP password is not configured for ${cfg.user}. Enter your Hostinger email password or Gmail App Password and save settings first.`,
    };
  }

  try {
    await mailer.verify();
    const info = await mailer.sendMail({
      from: cfg.from,
      to: to || cfg.user,
      subject: 'Test Email – Swarada Saree Center SMTP Connected',
      html: `<div style="font-family:sans-serif;padding:20px;background:#FFF9F0;border:1px solid #D4AF37;border-radius:8px;">
        <h2 style="color:#641B32;margin-top:0;">SMTP Email Connected!</h2>
        <p>Your Swarada Saree Center email sender (<strong>${cfg.user}</strong> via <code>${cfg.host}:${cfg.port}</code>) is working properly.</p>
      </div>`,
    });
    return { success: true, info, sender: cfg.user, host: cfg.host };
  } catch (err) {
    return { success: false, error: err.message };
  }
};

module.exports = {
  sendOrderConfirmation,
  sendShippingDispatch,
  sendPasswordResetEmail,
  sendTestEmail,
};
