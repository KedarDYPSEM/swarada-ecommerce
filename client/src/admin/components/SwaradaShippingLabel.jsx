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
    if (window.__onSwaradaPrintDone === cleanup) {
      delete window.__onSwaradaPrintDone;
    }
  };

  if (typeof window !== 'undefined' && window.SwaradaAndroid?.printCurrentPage) {
    window.__onSwaradaPrintDone = cleanup;
    window.SwaradaAndroid.printCurrentPage(elementId || 'Swarada_Label');
    return;
  }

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
  const thumbWidth = itemCount > 4 ? '9.8cqw' : '13cqw';
  const thumbHeight = itemCount > 4 ? '11.4cqw' : '15.2cqw';
  const captionSize = itemCount > 4 ? '1.5cqw' : '1.7cqw';

  return (
    <div
      id={id}
      className="swarada-label-sheet relative bg-white text-black font-sans mx-auto w-full max-w-[540px] select-none overflow-hidden"
      style={{ containerType: 'inline-size', aspectRatio: '682 / 1024' }}
    >
      {/* Exact User Shipping Label Template Image */}
      <img
        src="/shipping-label-template-v2.jpg"
        alt="Swarada Shipping Label Template"
        className="w-full h-full object-fill block"
      />

      {/* Order Number printed directly below "Order No:" */}
      <div
        className="absolute flex items-center justify-center text-center overflow-hidden"
        style={{ top: '3.4%', left: '51.2%', width: '21.4%', height: '4.4%', padding: '0 0.6cqw' }}
      >
        <span
          className="font-mono font-extrabold text-black leading-tight break-all"
          style={{ fontSize: '2.05cqw' }}
        >
          #{order.orderNumber}
        </span>
      </div>

      {/* Top-Right Box: COD Amount Badge if COD */}
      {order.paymentMethod === 'COD' && (
        <div
          className="absolute flex items-center justify-center text-center"
          style={{ top: '0.8%', left: '73.4%', width: '25.6%', height: '13.4%', padding: '0.8cqw' }}
        >
          <div
            className="border-2 border-[#DC2626] rounded text-[#DC2626] font-extrabold leading-tight bg-white"
            style={{ padding: '1cqw 1.8cqw', fontSize: '2.2cqw' }}
          >
            <div>COD</div>
            <div style={{ fontSize: '2.6cqw' }}>₹{order.totalAmount}</div>
          </div>
        </div>
      )}

      {/* Middle Blank Space: To Address + All Ordered Product Photos */}
      <div
        className="absolute flex flex-col justify-between overflow-hidden"
        style={{
          top: '15.2%',
          bottom: '39.0%',
          left: '2.4%',
          right: '2.4%',
          padding: '2cqw 2.4cqw',
          gap: '1.4cqw',
        }}
      >
        <div
          className="min-w-0 break-words text-black font-semibold leading-snug"
          style={{ fontSize: '2.45cqw' }}
        >
          <div className="font-bold" style={{ fontSize: '2.65cqw' }}>To,</div>
          <div className="font-extrabold uppercase" style={{ fontSize: '2.75cqw' }}>
            {order.shippingName}
          </div>
          <div>{order.shippingAddressLine1 || order.shippingAddress1}</div>
          {(order.shippingAddressLine2 || order.shippingAddress2) && (
            <div>{order.shippingAddressLine2 || order.shippingAddress2}</div>
          )}
          {order.shippingLandmark && (
            <div className="font-normal" style={{ fontSize: '2.15cqw' }}>
              Landmark: {order.shippingLandmark}
            </div>
          )}
          <div className="font-extrabold">
            {order.shippingCity}, {order.shippingState} {order.shippingPincode}
          </div>
          <div className="font-extrabold">Mobile: {order.shippingPhone}</div>
        </div>

        {order.items && order.items.length > 0 && (
          <div
            className="border-t border-dashed border-neutral-300"
            style={{ paddingTop: '1.4cqw' }}
          >
            <div className="flex flex-wrap" style={{ gap: '1.6cqw' }}>
              {order.items.map((item, idx) => {
                const itemImg = resolveOrderItemImage(item, idx, waMeta);
                return (
                  <div
                    key={item.id || idx}
                    className="text-center"
                    style={{ width: thumbWidth }}
                  >
                    <div
                      className="border border-black rounded-[2px] overflow-hidden bg-neutral-100"
                      style={{ width: thumbWidth, height: thumbHeight }}
                    >
                      <img src={itemImg} alt={item.productName} className="w-full h-full object-cover" />
                    </div>
                    <div
                      className="font-bold leading-tight text-black line-clamp-2"
                      style={{ marginTop: '0.5cqw', fontSize: captionSize }}
                    >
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
