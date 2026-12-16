import React from 'react';
import { formatPrice } from '../../lib/utils';
import { parseWhatsAppMeta } from '../billing/billingUtils';
import { resolveOrderItemImage } from './SwaradaShippingLabel';

export const SwaradaBillReceipt = ({ order, id = 'bill-receipt-printable' }) => {
  if (!order) return null;
  const { meta: waMeta } = parseWhatsAppMeta(order.adminNotes);
  const paymentChannel = waMeta?.paymentChannel || order.paymentMethod || 'Prepaid';
  const utrNumber = waMeta?.utrNumber;
  const paymentScreenshotUrl = waMeta?.paymentScreenshotUrl;

  return (
    <div
      id={id}
      className="border-2 border-neutral-900 bg-white text-black font-sans mx-auto w-full max-w-[640px] p-3 sm:p-5 space-y-3.5 sm:space-y-4 overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between border-b-2 border-black pb-3 gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="bg-[#C40B14] px-1.5 py-1 rounded overflow-hidden shrink-0">
            <img
              src="/shipping-label-logo-v2.png"
              alt="Swarada Saree Center"
              className="h-11 sm:h-14 w-auto object-contain"
            />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black tracking-tight uppercase">Swarada Saree Center</h2>
            <p className="text-[10.5px] sm:text-[11px] text-neutral-700 leading-snug">
              6B, Durugade Complex, Postal Colony, Jarag nagar - R.K. nagar road, Kolhapur 416013
            </p>
            <p className="text-[10.5px] sm:text-[11px] font-bold text-neutral-800">Mobile: 9325585754, 9209509810</p>
          </div>
        </div>

        <div className="sm:text-right shrink-0 flex sm:block items-center justify-between gap-2 pt-1 sm:pt-0 border-t sm:border-t-0 border-neutral-200">
          <div className="inline-block bg-black text-white text-[10px] font-bold uppercase tracking-widest px-2.5 py-1">
            Order Bill
          </div>
          <div className="font-mono text-xs sm:text-sm font-extrabold sm:mt-1">#{order.orderNumber}</div>
          <div className="text-[10.5px] sm:text-[11px] text-neutral-600">
            Date: {new Date(order.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
          </div>
        </div>
      </div>

      {/* Customer & Payment Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border border-neutral-300 rounded p-3 bg-neutral-50 text-xs">
        <div className="min-w-0 break-words space-y-0.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Billed To</div>
          <div className="font-extrabold text-sm uppercase">{order.shippingName}</div>
          <div className="whitespace-pre-line">{order.shippingAddressLine1 || order.shippingAddress1}</div>
          {(order.shippingAddressLine2 || order.shippingAddress2) && (
            <div className="whitespace-pre-line">{order.shippingAddressLine2 || order.shippingAddress2}</div>
          )}
          {order.shippingLandmark && <div className="text-neutral-600">Landmark: {order.shippingLandmark}</div>}
          <div className="font-bold">
            {order.shippingCity}, {order.shippingState} - {order.shippingPincode}
          </div>
          <div className="font-bold">Phone: {order.shippingPhone}</div>
        </div>

        <div className="space-y-1 sm:text-right">
          <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Payment Details</div>
          <div className="font-bold">Method: {paymentChannel}</div>
          <div>
            Status:{' '}
            <span
              className={`font-extrabold ${
                order.paymentStatus === 'PAID' ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {order.paymentStatus}
            </span>
          </div>
          {utrNumber && <div className="font-mono text-[11px]">Ref / UTR: {utrNumber}</div>}
          {paymentScreenshotUrl && (
            <div className="text-[10px] text-emerald-700 font-semibold">Transaction Proof Attached</div>
          )}
        </div>
      </div>

      {/* Items Table */}
      <div className="border border-neutral-800 rounded overflow-x-auto">
        <table className="w-full text-[11px] sm:text-xs text-left">
          <thead className="bg-neutral-900 text-white uppercase text-[9.5px] sm:text-[10px] tracking-wider">
            <tr>
              <th className="px-2 sm:px-3 py-2">#</th>
              <th className="px-2 sm:px-3 py-2">Item & Photo</th>
              <th className="px-2 sm:px-3 py-2 text-center">Qty</th>
              <th className="px-2 sm:px-3 py-2 text-right">Rate</th>
              <th className="px-2 sm:px-3 py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {order.items?.map((item, idx) => {
              const imgUrl = resolveOrderItemImage(item, idx, waMeta);
              return (
                <tr key={item.id || idx}>
                  <td className="px-2 sm:px-3 py-2 font-mono text-neutral-500">{idx + 1}</td>
                  <td className="px-2 sm:px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={imgUrl}
                        alt={item.productName}
                        className="w-9 h-11 sm:w-10 sm:h-12 object-cover rounded border border-neutral-300 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-neutral-900 break-words">{item.productName}</div>
                        <div className="text-[10px] text-neutral-500 font-mono truncate">
                          SKU: {item.sku || item.productSku}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 sm:px-3 py-2 text-center font-semibold">{item.quantity}</td>
                  <td className="px-2 sm:px-3 py-2 text-right whitespace-nowrap">{formatPrice(item.unitPrice)}</td>
                  <td className="px-2 sm:px-3 py-2 text-right font-bold whitespace-nowrap">{formatPrice(item.total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="flex justify-end">
        <div className="w-full sm:w-64 space-y-1.5 text-xs border-t border-neutral-300 pt-2">
          <div className="flex justify-between text-neutral-700">
            <span>Subtotal</span>
            <span>{formatPrice(order.subtotal)}</span>
          </div>
          {parseFloat(order.discountAmount) > 0 && (
            <div className="flex justify-between text-emerald-700 font-medium">
              <span>Discount</span>
              <span>- {formatPrice(order.discountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between text-neutral-700">
            <span>Shipping Charges</span>
            <span>{parseFloat(order.shippingAmount) === 0 ? 'FREE' : formatPrice(order.shippingAmount)}</span>
          </div>
          <div className="flex justify-between text-base font-black border-t-2 border-black pt-1.5">
            <span>Grand Total</span>
            <span>{formatPrice(order.totalAmount)}</span>
          </div>
        </div>
      </div>

      {/* Footer Note */}
      <div className="border-t border-dashed border-neutral-400 pt-2.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-neutral-600">
        <div>Thank you for shopping with Swarada Saree Center!</div>
        <div className="font-bold text-black">Please make a video while opening the parcel.</div>
      </div>
    </div>
  );
};

export default SwaradaBillReceipt;
