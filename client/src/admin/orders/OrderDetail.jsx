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
} from 'lucide-react';
import { formatPrice, getProductCoverImage, DEFAULT_PRODUCT_IMAGE } from '../../lib/utils';
import { Button } from '../../components/ui/Button';
import adminService from '../../services/adminService';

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

  // Packing Slip Printable View
  const [printSlip, setPrintSlip] = useState(false);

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

  const handlePrintLabel = () => {
    const labelEl = document.getElementById('shipping-label-printable');
    if (!labelEl) {
      window.print();
      return;
    }

    const existingPrintRoot = document.getElementById('swarada-print-root');
    if (existingPrintRoot) existingPrintRoot.remove();

    const printRoot = document.createElement('div');
    printRoot.id = 'swarada-print-root';
    const clone = labelEl.cloneNode(true);
    printRoot.appendChild(clone);
    document.body.appendChild(printRoot);
    document.body.classList.add('print-label-mode');

    const cleanup = () => {
      document.body.classList.remove('print-label-mode');
      printRoot.remove();
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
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
              className="px-3 py-2 border border-rose-200 rounded text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              Cancel Order
            </button>
          )}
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
              {order.items?.map((item) => (
                <div key={item.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                  <div className="flex items-center space-x-3">
                    <img
                      src={item.variant?.imageUrl || (item.product ? getProductCoverImage(item.product, item.productImage || DEFAULT_PRODUCT_IMAGE) : item.productImage || DEFAULT_PRODUCT_IMAGE)}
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
              ))}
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
                  <div className="font-semibold text-[#292323] mt-0.5">
                    {order.paymentMethod} •{' '}
                    <span className={order.paymentMethod === 'COD' ? 'text-amber-700 font-bold' : 'text-emerald-700 font-bold'}>
                      {order.paymentStatus}
                    </span>
                  </div>
                  {order.paymentId && (
                    <div className="text-[10px] font-mono text-neutral-400">Ref: {order.paymentId}</div>
                  )}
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

      {/* ─── Printable Shipping Label Modal ──────────────────────── */}
      {printSlip && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-lg max-w-xl w-full p-5 space-y-4 shadow-2xl relative my-8">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-3 print:hidden">
              <div className="flex items-center space-x-2">
                <Truck className="w-5 h-5 text-[#641B32]" />
                <h3 className="text-base font-bold text-[#292323]">
                  Swarada Shipping Label
                </h3>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={handlePrintLabel}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-[#641B32] text-white hover:bg-[#7B1E35] rounded text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Label</span>
                </button>
                <button
                  onClick={() => setPrintSlip(false)}
                  className="px-3 py-1.5 border border-neutral-300 rounded text-xs font-medium text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            {/* Printable Swarada Label Template */}
            <div
              id="shipping-label-printable"
              className="border-[3px] border-black bg-white text-black font-sans mx-auto max-w-[540px]"
            >
              {/* Row 1: Black Swarada Logo + Red Fragile Handle With Care */}
              <div className="grid grid-cols-12 border-b-[3px] border-black">
                <div className="col-span-7 bg-black flex items-center justify-center p-1.5 border-r-[2px] border-black">
                  <img
                    src="/shipping-label-logo.png"
                    alt="Swarada Saree Center"
                    className="w-full max-h-[86px] object-contain"
                  />
                </div>
                <div className="col-span-5 bg-white flex items-center justify-center p-2.5">
                  <div className="border-[2.5px] border-[#DC2626] rounded-md px-2.5 py-1.5 flex items-center gap-2 w-full justify-center">
                    <svg viewBox="0 0 36 44" className="w-7 h-8 shrink-0 fill-[#DC2626]" aria-hidden="true">
                      <path d="M8 2h20c0 10-3 18-8.5 20.5V39h6.5v3H10v-3h6.5V22.5C11 20 8 12 8 2z" />
                      <path d="M18.5 5l-3 7 4 2-2.5 7.5" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <div className="text-left leading-none">
                      <div className="text-[22px] font-black tracking-tight text-[#DC2626]">FRAGILE</div>
                      <div className="text-[8.5px] font-extrabold text-[#DC2626] tracking-[0.04em] mt-0.5">HANDLE WITH CARE</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 2: Blank Space -> To Address + All Ordered Product Photos */}
              <div className="border-b-[3px] border-black p-4 min-h-[260px] flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 break-words space-y-0.5 text-[14px] leading-snug text-black font-semibold">
                    <div className="font-bold text-[15px]">To,</div>
                    <div className="font-extrabold text-[15px] uppercase">{order.shippingName}</div>
                    <div>{order.shippingAddressLine1 || order.shippingAddress1}</div>
                    {(order.shippingAddressLine2 || order.shippingAddress2) && (
                      <div>{order.shippingAddressLine2 || order.shippingAddress2}</div>
                    )}
                    {order.shippingLandmark && (
                      <div className="text-[13px] font-normal">Landmark: {order.shippingLandmark}</div>
                    )}
                    <div className="font-extrabold">
                      {order.shippingCity}, {order.shippingState} {order.shippingPincode}
                    </div>
                    <div className="font-extrabold">Mobile: {order.shippingPhone}</div>
                  </div>

                  <div className="text-right text-[11px] font-bold shrink-0 space-y-1">
                    <div className="font-mono border border-black px-2 py-0.5 inline-block">
                      #{order.orderNumber}
                    </div>
                    {order.paymentMethod === 'COD' && (
                      <div className="text-[#DC2626] font-extrabold">
                        COD: ₹{order.totalAmount}
                      </div>
                    )}
                  </div>
                </div>

                {/* Ordered Product Photos (All items) */}
                {order.items && order.items.length > 0 && (
                  <div className="pt-2.5 border-t border-dashed border-neutral-400">
                    <div className="flex flex-wrap gap-2.5">
                      {order.items.map((item) => {
                        const itemImg =
                          item.variant?.imageUrl ||
                          (item.product
                            ? getProductCoverImage(item.product, item.productImage || DEFAULT_PRODUCT_IMAGE)
                            : item.productImage || DEFAULT_PRODUCT_IMAGE);
                        return (
                          <div key={item.id} className="w-[74px] text-center">
                            <div className="w-[74px] h-[88px] border border-black rounded-[2px] overflow-hidden bg-neutral-100">
                              <img
                                src={itemImg}
                                alt={item.productName}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="mt-1 text-[9.5px] font-bold leading-tight text-black line-clamp-2">
                              {item.productName}
                              {item.variant?.variantValue ? ` (${item.variant.variantValue})` : ''} ×{item.quantity}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Row 3: From Address */}
              <div className="border-b-[3px] border-black px-4 py-3 text-[15px] font-bold leading-snug text-black">
                <div>From,</div>
                <div>Swarada Saree Center</div>
                <div>6B, Durugade Complex, Postal Colony ,</div>
                <div>Jarag nagar- R.K. nagar road , Kolhapur 416013</div>
                <div>Mobile:9325585754,9209509810</div>
              </div>

              {/* Row 4: Social Media Handles */}
              <div className="border-b-[3px] border-black px-4 py-2.5 grid grid-cols-2 gap-x-4 gap-y-2 text-[14px] font-bold text-black">
                <div className="flex items-center gap-2.5">
                  <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" aria-hidden="true">
                    <rect width="28" height="20" rx="5" fill="#FF0000" />
                    <polygon points="11,5.5 11,14.5 19,10" fill="#FFFFFF" />
                  </svg>
                  <span>Swarada Saree Center</span>
                </div>

                <div className="flex items-center gap-2.5">
                  <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" aria-hidden="true">
                    <rect width="24" height="24" rx="4" fill="#3B5998" />
                    <path d="M16 12.5h-2.5V21h-3.4v-8.5H8.5V9.6h1.6V7.7c0-1.6.8-4.1 4.1-4.1h3v2.8h-2.2c-.4 0-.9.2-.9 1v2.2h3.1l-.4 2.9z" fill="#FFFFFF" />
                  </svg>
                  <span>Swarada Saree Center</span>
                </div>

                <div className="flex items-center gap-2.5">
                  <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" aria-hidden="true">
                    <defs>
                      <linearGradient id="ig-label-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#FD5949" />
                        <stop offset="50%" stopColor="#D6249F" />
                        <stop offset="100%" stopColor="#285AEB" />
                      </linearGradient>
                    </defs>
                    <rect width="24" height="24" rx="6" fill="url(#ig-label-grad)" />
                    <rect x="5" y="5" width="14" height="14" rx="4" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
                    <circle cx="12" cy="12" r="3.4" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
                    <circle cx="16.5" cy="7.5" r="1" fill="#FFFFFF" />
                  </svg>
                  <span>swarada_saree_center</span>
                </div>

                <div className="flex items-center gap-2.5">
                  <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" aria-hidden="true">
                    <circle cx="12" cy="12" r="11" fill="#25D366" />
                    <path d="M16.6 14.3c-.3-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1-.2.3-.7.8-.8 1-.2.2-.3.2-.6.1-.3-.1-1.1-.4-2.1-1.3-.8-.7-1.3-1.6-1.5-1.8-.1-.3 0-.4.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.3 0-.5-.1-.1-.6-1.4-.8-1.9-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.3.3-1 1-1 2.3s1 2.7 1.1 2.9c.1.2 1.9 3 4.7 4.2.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.6-.3z" fill="#FFFFFF" />
                  </svg>
                  <span>9325585754</span>
                </div>
              </div>

              {/* Row 5: Bottom Notice */}
              <div className="px-3 py-2 text-center text-[15px] font-bold text-black">
                Please make a video while opening the parcel.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OrderDetail;
