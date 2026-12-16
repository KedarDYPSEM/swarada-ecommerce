import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Printer,
  Truck,
  CheckCircle,
  XCircle,
  Clock,
  MapPin,
  Phone,
  Mail,
  User,
  CreditCard,
  Package,
  Calendar,
  AlertTriangle,
  FileText,
  Share2,
  Trash2,
  Image as ImageIcon,
  Link2,
} from 'lucide-react';
import { formatPrice } from '../../lib/utils';
import { Button } from '../../components/ui/Button';
import adminService from '../../services/adminService';
import {
  parseWhatsAppMeta,
  shareBillOnWhatsApp,
  shareBillImageOrDownload,
} from '../billing/billingUtils';
import SwaradaShippingLabel, {
  printPrintableElement,
  resolveOrderItemImage,
} from '../components/SwaradaShippingLabel';
import SwaradaBillReceipt from '../components/SwaradaBillReceipt';
import LiveUpiPaymentsModal from '../components/LiveUpiPaymentsModal';

const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'PROCESSING',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'REFUNDED',
];

export const OrderDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);

  // Status Update State
  const [newStatus, setNewStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');

  // Shipment Tracking State
  const [shipmentData, setShipmentData] = useState({
    provider: 'Shiprocket',
    awbNumber: '',
    trackingNumber: '',
    estimatedDelivery: '',
  });

  // Packing Slip / Bill Printable View & UPI Linker
  const [printSlip, setPrintSlip] = useState(false);
  const [printMode, setPrintMode] = useState('label'); // 'label' | 'bill'
  const [upiLinkerOpen, setUpiLinkerOpen] = useState(false);

  const fetchOrder = async () => {
    setLoading(true);
    try {
      const res = await adminService.getOrderById(id);
      if (res && res.data) {
        setOrder(res.data);
        setNewStatus(res.data.status);
        if (res.data.shipment) {
          setShipmentData({
            provider: res.data.shipment.provider || 'Shiprocket',
            awbNumber: res.data.shipment.awbNumber || '',
            trackingNumber: res.data.shipment.trackingNumber || '',
            estimatedDelivery: res.data.shipment.estimatedDelivery
              ? new Date(res.data.shipment.estimatedDelivery).toISOString().split('T')[0]
              : '',
          });
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load order details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrder();
  }, [id]);

  const handleUpdateStatus = async (e) => {
    e.preventDefault();
    if (!newStatus) return;
    setActionLoading(true);
    try {
      await adminService.updateOrderStatus(id, {
        status: newStatus,
        note: statusNote || undefined,
      });
      setStatusNote('');
      fetchOrder();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update order status');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveShipment = async (e) => {
    e.preventDefault();
    if (!shipmentData.awbNumber) {
      alert('Please enter an AWB number');
      return;
    }
    setActionLoading(true);
    try {
      await adminService.updateShipmentTracking(id, shipmentData);
      alert('Shipment tracking saved successfully');
      fetchOrder();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save shipment tracking');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelOrder = async () => {
    const reason = window.prompt('Reason for order cancellation (Restores stock to inventory):');
    if (!reason) return;
    setActionLoading(true);
    try {
      await adminService.cancelOrder(id, { reason });
      fetchOrder();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to cancel order');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteOrder = async () => {
    if (!window.confirm(`Permanently delete order #${order?.orderNumber}? This action cannot be undone.`)) {
      return;
    }
    setActionLoading(true);
    try {
      await adminService.deleteOrder(id);
      navigate('/admin/orders');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete order');
      setActionLoading(false);
    }
  };

  const handlePrintLabel = () => {
    printPrintableElement(
      printMode === 'bill' ? 'order-bill-printable' : 'shipping-label-printable'
    );
  };

  if (loading) {
    return <div className="p-12 text-center text-sm text-neutral-500 animate-pulse">Loading order details...</div>;
  }

  if (error || !order) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-rose-600">{error || 'Order not found'}</p>
        <Link to="/admin/orders">
          <Button variant="outline" size="sm">
            Back to Orders
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <Link
            to="/admin/orders"
            className="p-2 border border-neutral-200 rounded-lg hover:bg-neutral-50 text-neutral-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-xs font-semibold tracking-widest uppercase text-[#C5A05A]">
                Order Details
              </span>
              <span className="text-xs px-2 py-0.5 rounded font-mono font-bold uppercase bg-[#641B32]/10 text-[#641B32]">
                {order.orderNumber}
              </span>
            </div>
            <h1 className="text-2xl font-heading font-bold text-[#292323]">
              Placed on {new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
            </h1>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={() => setPrintSlip(true)}
            className="inline-flex items-center space-x-1.5 px-3 py-2 bg-[#641B32] hover:bg-[#7B1E35] text-white rounded text-xs font-semibold shadow-xs transition-colors"
          >
            <Truck className="w-4 h-4 text-[#C5A05A]" />
            <span>Shipping Label</span>
          </button>

          <button
            onClick={() => window.print()}
            className="inline-flex items-center space-x-1.5 px-3 py-2 border border-neutral-300 rounded text-xs font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
          >
            <Printer className="w-4 h-4 text-neutral-500" />
            <span>Print Invoice</span>
          </button>

          {order.status !== 'CANCELLED' && order.status !== 'REFUNDED' && (
            <button
              onClick={handleCancelOrder}
              disabled={actionLoading}
              className="px-3 py-2 border border-rose-200 rounded text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              Cancel Order
            </button>
          )}

          <button
            onClick={handleDeleteOrder}
            disabled={actionLoading}
            className="inline-flex items-center space-x-1 px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-semibold cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Line Items & Customer Details */}
        <div className="lg:col-span-2 space-y-6">
          {/* Products Ordered Table */}
          <div className="bg-white rounded-lg border border-neutral-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-neutral-200 font-heading font-bold text-[#292323] text-sm">
              Sarees & Products Ordered ({order.items?.length || 0})
            </div>
            <div className="divide-y divide-neutral-100">
              {order.items?.map((item, idx) => {
                const { meta: waMeta } = parseWhatsAppMeta(order.adminNotes);
                return (
                <div key={item.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                  <div className="flex items-center space-x-3">
                    <img
                      src={resolveOrderItemImage(item, idx, waMeta)}
                      alt={item.productName}
                      className="w-12 h-16 object-cover rounded border border-neutral-200"
                    />
                    <div>
                      <div className="font-semibold text-[#292323]">{item.productName}</div>
                      {item.variant && (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-900 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 mt-0.5">
                          {item.variant.colorCode && (
                            <span className="w-2.5 h-2.5 rounded-full border border-black/20" style={{ backgroundColor: item.variant.colorCode }} />
                          )}
                          <span>Variant: {item.variant.variantValue}</span>
                        </div>
                      )}
                      <div className="text-[10px] text-neutral-500 font-mono mt-0.5">
                        SKU: {item.sku || item.productSku}
                      </div>
                      <div className="text-[11px] text-neutral-600 mt-0.5">
                        {formatPrice(item.unitPrice)} × {item.quantity} qty
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="font-bold text-sm text-[#292323]">
                      {formatPrice(item.total)}
                    </div>
                    <div className="text-[10px] text-neutral-400">
                      Incl. ₹{item.gstAmount || 0} GST
                    </div>
                  </div>
                </div>
                );
              })}
            </div>

            {/* Financial Summary */}
            <div className="p-4 bg-neutral-50 border-t border-neutral-200 text-xs space-y-2">
              <div className="flex justify-between text-neutral-600">
                <span>Subtotal (MRP/List)</span>
                <span>{formatPrice(order.subtotal)}</span>
              </div>
              {order.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span>Coupon Discount ({order.couponCode || 'Applied'})</span>
                  <span>- {formatPrice(order.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-neutral-600">
                <span>Shipping Fee</span>
                <span>{order.shippingAmount === 0 ? 'FREE' : formatPrice(order.shippingAmount)}</span>
              </div>
              <div className="flex justify-between text-neutral-600">
                <span>GST (Goods & Services Tax)</span>
                <span>{formatPrice(order.taxAmount)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-[#641B32] pt-2 border-t border-neutral-200">
                <span>Total Amount Charged</span>
                <span>{formatPrice(order.totalAmount)}</span>
              </div>
            </div>
          </div>

          {/* Shipping Address & Customer Details */}
          <div className="bg-white p-5 rounded-lg border border-neutral-200 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <div className="flex items-center space-x-1.5 text-[#641B32] font-semibold mb-2">
                <MapPin className="w-4 h-4 text-[#C5A05A]" />
                <span>Full Shipping & Delivery Address</span>
              </div>
              <div className="font-bold text-neutral-800 text-sm">{order.shippingName}</div>
              <div className="text-neutral-600 mt-1 leading-relaxed space-y-0.5">
                <p className="font-medium text-neutral-800">
                  {order.shippingAddressLine1 || order.shippingAddress1}
                </p>
                {(order.shippingAddressLine2 || order.shippingAddress2) && (
                  <p className="text-neutral-700">
                    {order.shippingAddressLine2 || order.shippingAddress2}
                  </p>
                )}
                {order.shippingLandmark && (
                  <p className="text-[11px] text-neutral-500">
                    <span className="font-semibold text-neutral-600">Landmark:</span> {order.shippingLandmark}
                  </p>
                )}
                <p className="font-bold text-[#641B32] pt-0.5">
                  {order.shippingCity}, {order.shippingState} – <span className="font-mono text-sm tracking-wider font-extrabold">{order.shippingPincode}</span>
                </p>
                <p className="text-[11px] text-neutral-400">Country: {order.shippingCountry || 'India'}</p>
              </div>
            </div>

            <div>
              <div className="flex items-center space-x-1.5 text-[#641B32] font-semibold mb-2">
                <User className="w-4 h-4 text-[#C5A05A]" />
                <span>Customer Contact Information</span>
              </div>
              <div className="space-y-1.5 text-neutral-600">
                <div className="flex items-center space-x-2">
                  <Phone className="w-3.5 h-3.5 text-neutral-400" />
                  <span className="font-mono font-bold text-neutral-800">+91 {order.shippingPhone}</span>
                </div>
                {order.shippingEmail && (
                  <div className="flex items-center space-x-2">
                    <Mail className="w-3.5 h-3.5 text-neutral-400" />
                    <span>{order.shippingEmail}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-neutral-100 mt-2">
                  <span className="text-[10px] uppercase font-bold text-neutral-400">Payment Method:</span>
                  {(() => {
                    const { meta: waMeta } = parseWhatsAppMeta(order.adminNotes);
                    return (
                      <div className="space-y-1.5 mt-0.5">
                        <div className="font-semibold text-[#292323]">
                          {waMeta?.paymentChannel || order.paymentMethod} •{' '}
                          <span className={order.paymentStatus === 'PENDING' ? 'text-amber-700 font-bold' : 'text-emerald-700 font-bold'}>
                            {order.paymentStatus}
                          </span>
                        </div>
                        {(order.paymentId || waMeta?.utrNumber) && (
                          <div className="text-[10px] font-mono text-neutral-400">
                            Ref: {waMeta?.utrNumber || order.paymentId}
                          </div>
                        )}
                        {waMeta?.paymentScreenshotUrl && (
                          <a
                            href={waMeta.paymentScreenshotUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 p-1.5 rounded border border-neutral-200 bg-neutral-50 hover:border-[#641B32]"
                          >
                            <img
                              src={waMeta.paymentScreenshotUrl}
                              alt="Transaction Screenshot"
                              className="w-10 h-12 object-cover rounded"
                            />
                            <span className="text-[11px] font-semibold text-[#641B32] underline">
                              View Transaction Photo
                            </span>
                          </a>
                        )}
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => setUpiLinkerOpen(true)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#641B32] text-[#641B32] hover:bg-[#641B32]/5 text-[11px] font-semibold cursor-pointer"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>Link Received GPay / PhonePe Payment</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right 1 Column: Fulfillment Actions & Shipment Tracking */}
        <div className="space-y-6 text-xs">
          {/* Order Status Control */}
          <div className="bg-white p-5 rounded-lg border border-neutral-200 shadow-sm space-y-4">
            <h3 className="font-heading font-bold text-sm text-[#292323]">
              Update Order Status
            </h3>

            <form onSubmit={handleUpdateStatus} className="space-y-3">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Current Status: <span className="text-[#641B32] uppercase">{order.status}</span>
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-200 rounded focus:outline-none focus:border-[#641B32] bg-white font-medium"
                >
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Internal Note (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Ironed and packed in Swarada brand box"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  className="w-full px-3 py-1.5 border border-neutral-200 rounded"
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={actionLoading || newStatus === order.status}
                className="w-full bg-[#641B32] hover:bg-[#7B1E35]"
              >
                {actionLoading ? 'Updating...' : 'Save New Status'}
              </Button>
            </form>
          </div>

          {/* Courier & AWB Tracking (Shiprocket Architecture) */}
          <div className="bg-white p-5 rounded-lg border border-neutral-200 shadow-sm space-y-4">
            <div className="flex items-center space-x-2 text-[#641B32]">
              <Truck className="w-4 h-4" />
              <h3 className="font-heading font-bold text-sm text-[#292323]">
                Shipment & AWB Details
              </h3>
            </div>

            <form onSubmit={handleSaveShipment} className="space-y-3">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Logistics Carrier / Provider
                </label>
                <select
                  value={shipmentData.provider}
                  onChange={(e) => setShipmentData({ ...shipmentData, provider: e.target.value })}
                  className="w-full px-3 py-1.5 border border-neutral-200 rounded bg-white"
                >
                  <option value="Shiprocket">Shiprocket (Integrated)</option>
                  <option value="Blue Dart">Blue Dart Express</option>
                  <option value="Delhivery">Delhivery</option>
                  <option value="DTDC">DTDC</option>
                  <option value="India Post">India Post Speed Post</option>
                  <option value="Local Store Dispatch">Local Kolhapur Store Delivery</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  AWB / Tracking Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. SR109283748IN"
                  value={shipmentData.awbNumber}
                  onChange={(e) => setShipmentData({ ...shipmentData, awbNumber: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-1.5 border border-neutral-200 rounded font-mono font-bold text-neutral-800"
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Estimated Delivery Date
                </label>
                <input
                  type="date"
                  value={shipmentData.estimatedDelivery}
                  onChange={(e) => setShipmentData({ ...shipmentData, estimatedDelivery: e.target.value })}
                  className="w-full px-3 py-1.5 border border-neutral-200 rounded"
                />
              </div>

              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={actionLoading}
                className="w-full border-[#641B32] text-[#641B32] hover:bg-[#641B32]/5"
              >
                {actionLoading ? 'Saving...' : 'Update Tracking & Notify'}
              </Button>
            </form>
          </div>
        </div>
      </div>

      {/* ─── Printable Shipping Label / Bill Modal ──────────────── */}
      {printSlip && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-lg max-w-2xl w-full p-5 space-y-4 shadow-2xl relative my-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3 print:hidden">
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setPrintMode('label')}
                  className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                    printMode === 'label'
                      ? 'bg-[#641B32] text-white'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  <Truck className="w-4 h-4" />
                  <span>Shipping Label</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintMode('bill')}
                  className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                    printMode === 'bill'
                      ? 'bg-[#641B32] text-white'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  <span>Bill / Receipt</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => shareBillOnWhatsApp(order)}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-[#25D366] hover:bg-[#1EB956] text-white rounded text-xs font-bold cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share Bill</span>
                </button>
                <button
                  type="button"
                  onClick={() => shareBillImageOrDownload(order)}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 rounded text-xs font-semibold cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 text-[#641B32]" />
                  <span>Bill PNG</span>
                </button>
                <button
                  onClick={handlePrintLabel}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-[#641B32] text-white hover:bg-[#7B1E35] rounded text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{printMode === 'bill' ? 'Print Bill' : 'Print Label'}</span>
                </button>
                <button
                  onClick={() => setPrintSlip(false)}
                  className="px-3 py-1.5 border border-neutral-300 rounded text-xs font-medium text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            {printMode === 'bill' ? (
              <SwaradaBillReceipt order={order} id="order-bill-printable" />
            ) : (
              <SwaradaShippingLabel order={order} id="shipping-label-printable" />
            )}
          </div>
        </div>
      )}

      <LiveUpiPaymentsModal
        isOpen={upiLinkerOpen}
        onClose={() => setUpiLinkerOpen(false)}
        targetOrder={order}
        onLinkedSuccess={() => fetchOrder()}
      />
    </div>
  );
};

export default OrderDetail;
