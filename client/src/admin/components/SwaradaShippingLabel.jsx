import React from 'react';
import { getProductCoverImage, DEFAULT_PRODUCT_IMAGE } from '../../lib/utils';
import { parseWhatsAppMeta } from '../billing/billingUtils';

export const printPrintableElement = (elementId) => {
  const labelEl = document.getElementById(elementId);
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

export const resolveOrderItemImage = (item, idx, waMeta) => {
  const customMetaImg = waMeta?.itemImages?.[idx]?.imageUrl;
  if (customMetaImg) return customMetaImg;
  if (item?.variant?.imageUrl) return item.variant.imageUrl;
  if (item?.product) {
    return getProductCoverImage(item.product, item.productImage || DEFAULT_PRODUCT_IMAGE);
  }
  return item?.productImage || DEFAULT_PRODUCT_IMAGE;
};

export const SwaradaShippingLabel = ({ order, id = 'shipping-label-printable' }) => {
  if (!order) return null;
  const { meta: waMeta } = parseWhatsAppMeta(order.adminNotes);
  const itemCount = order.items?.length || 0;
  const thumbBoxClass = itemCount > 4 ? 'w-[52px]' : 'w-[68px]';
  const thumbImgClass = itemCount > 4 ? 'w-[52px] h-[62px]' : 'w-[68px] h-[80px]';

  return (
    <div
      id={id}
      className="relative bg-white text-black font-sans mx-auto w-full max-w-[540px] select-none overflow-hidden"
    >
      {/* Exact User Shipping Label Template Image */}
      <img
        src="/shipping-label-template-v2.jpg"
        alt="Swarada Shipping Label Template"
        className="w-full h-auto block"
      />

      {/* Order Number printed directly below "Order No:" */}
      <div
        className="absolute flex items-center justify-center text-center px-1 overflow-hidden"
        style={{ top: '3.4%', left: '51.2%', width: '21.4%', height: '4.4%' }}
      >
        <span className="font-mono text-[9.5px] sm:text-[11px] font-extrabold text-black leading-tight break-all">
          #{order.orderNumber}
        </span>
      </div>

      {/* Top-Right Box: COD Amount Badge if COD */}
      {order.paymentMethod === 'COD' && (
        <div
          className="absolute flex items-center justify-center text-center p-1"
          style={{ top: '0.8%', left: '73.4%', width: '25.6%', height: '13.4%' }}
        >
          <div className="border-2 border-[#DC2626] rounded px-2 py-1 text-[#DC2626] font-extrabold text-xs leading-tight bg-white">
            <div>COD</div>
            <div className="text-sm">₹{order.totalAmount}</div>
          </div>
        </div>
      )}

      {/* Middle Blank Space: To Address + All Ordered Product Photos */}
      <div
        className="absolute flex flex-col justify-between gap-2 overflow-hidden p-2 sm:p-3"
        style={{ top: '15.2%', bottom: '39.0%', left: '2.4%', right: '2.4%' }}
      >
        <div className="min-w-0 break-words space-y-0.5 text-[12px] sm:text-[13.5px] leading-snug text-black font-semibold">
          <div className="font-bold text-[13px] sm:text-[14px]">To,</div>
          <div className="font-extrabold text-[13px] sm:text-[14.5px] uppercase">{order.shippingName}</div>
          <div>{order.shippingAddressLine1 || order.shippingAddress1}</div>
          {(order.shippingAddressLine2 || order.shippingAddress2) && (
            <div>{order.shippingAddressLine2 || order.shippingAddress2}</div>
          )}
          {order.shippingLandmark && (
            <div className="text-[11px] sm:text-[12px] font-normal">Landmark: {order.shippingLandmark}</div>
          )}
          <div className="font-extrabold">
            {order.shippingCity}, {order.shippingState} {order.shippingPincode}
          </div>
          <div className="font-extrabold">Mobile: {order.shippingPhone}</div>
        </div>

        {order.items && order.items.length > 0 && (
          <div className="pt-1.5 border-t border-dashed border-neutral-300">
            <div className="flex flex-wrap gap-2">
              {order.items.map((item, idx) => {
                const itemImg = resolveOrderItemImage(item, idx, waMeta);
                return (
                  <div key={item.id || idx} className={`${thumbBoxClass} text-center`}>
                    <div className={`${thumbImgClass} border border-black rounded-[2px] overflow-hidden bg-neutral-100`}>
                      <img src={itemImg} alt={item.productName} className="w-full h-full object-cover" />
                    </div>
                    <div className="mt-0.5 text-[8.5px] sm:text-[9px] font-bold leading-tight text-black line-clamp-2">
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
    </div>
  );
};

export default SwaradaShippingLabel;
