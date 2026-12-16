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

  return (
    <div
      id={id}
      className="border-[3px] border-black bg-white text-black font-sans mx-auto max-w-[540px]"
    >
      {/* Row 1: Red Swarada Logo (Left) | Order No + Fragile (Middle) | Courier/COD Box (Right) */}
      <div className="grid grid-cols-12 border-b-[3px] border-black">
        <div className="col-span-6 bg-[#C40B14] flex items-center justify-center p-1 border-r-[2.5px] border-black">
          <img
            src="/shipping-label-logo.png"
            alt="Swarada Saree Center"
            className="w-full max-h-[104px] object-contain"
          />
        </div>

        <div className="col-span-3 border-r-[2.5px] border-black flex flex-col bg-white">
          <div className="flex-1 border-b-[2.5px] border-black px-1.5 py-1.5 flex flex-col items-center justify-center text-center">
            <div className="text-[12px] font-semibold text-black leading-tight">Order No:</div>
            <div className="font-mono text-[11px] font-extrabold text-black break-all mt-0.5 leading-tight">
              #{order.orderNumber}
            </div>
          </div>

          <div className="px-1.5 py-1.5 flex items-center justify-center bg-white">
            <div className="border-[2px] border-[#DC2626] rounded px-1.5 py-1 flex items-center gap-1.5 w-full justify-center">
              <svg viewBox="0 0 36 44" className="w-5 h-6 shrink-0 fill-[#DC2626]" aria-hidden="true">
                <path d="M8 2h20c0 10-3 18-8.5 20.5V39h6.5v3H10v-3h6.5V22.5C11 20 8 12 8 2z" />
                <path
                  d="M18.5 5l-3 7 4 2-2.5 7.5"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div className="text-left leading-none">
                <div className="text-[14px] font-black tracking-tight text-[#DC2626]">FRAGILE</div>
                <div className="text-[6.5px] font-extrabold text-[#DC2626] tracking-[0.03em] mt-0.5">
                  HANDLE WITH CARE
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-span-3 bg-white p-2 flex flex-col items-center justify-center text-center">
          {order.paymentMethod === 'COD' ? (
            <div className="border-2 border-[#DC2626] rounded px-2 py-1 text-[#DC2626] font-extrabold text-xs leading-tight">
              <div>COD</div>
              <div className="text-sm">₹{order.totalAmount}</div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Row 2: Blank Space -> To Address + All Ordered Product Photos */}
      <div className="border-b-[3px] border-black p-4 min-h-[260px] flex flex-col justify-between gap-4">
        <div className="min-w-0 break-words space-y-0.5 text-[14px] leading-snug text-black font-semibold">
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

        {/* Ordered Product Photos (All items) */}
        {order.items && order.items.length > 0 && (
          <div className="pt-2.5 border-t border-dashed border-neutral-400">
            <div className="flex flex-wrap gap-2.5">
              {order.items.map((item, idx) => {
                const itemImg = resolveOrderItemImage(item, idx, waMeta);
                return (
                  <div key={item.id || idx} className="w-[74px] text-center">
                    <div className="w-[74px] h-[88px] border border-black rounded-[2px] overflow-hidden bg-neutral-100">
                      <img src={itemImg} alt={item.productName} className="w-full h-full object-cover" />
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
            <path
              d="M16 12.5h-2.5V21h-3.4v-8.5H8.5V9.6h1.6V7.7c0-1.6.8-4.1 4.1-4.1h3v2.8h-2.2c-.4 0-.9.2-.9 1v2.2h3.1l-.4 2.9z"
              fill="#FFFFFF"
            />
          </svg>
          <span>Swarada Saree Center</span>
        </div>

        <div className="flex items-center gap-2.5">
          <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" aria-hidden="true">
            <defs>
              <linearGradient id={`ig-grad-${id}`} x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#FD5949" />
                <stop offset="50%" stopColor="#D6249F" />
                <stop offset="100%" stopColor="#285AEB" />
              </linearGradient>
            </defs>
            <rect width="24" height="24" rx="6" fill={`url(#ig-grad-${id})`} />
            <rect x="5" y="5" width="14" height="14" rx="4" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
            <circle cx="12" cy="12" r="3.4" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
            <circle cx="16.5" cy="7.5" r="1" fill="#FFFFFF" />
          </svg>
          <span>swarada_saree_center</span>
        </div>

        <div className="flex items-center gap-2.5">
          <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" aria-hidden="true">
            <circle cx="12" cy="12" r="11" fill="#25D366" />
            <path
              d="M16.6 14.3c-.3-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1-.2.3-.7.8-.8 1-.2.2-.3.2-.6.1-.3-.1-1.1-.4-2.1-1.3-.8-.7-1.3-1.6-1.5-1.8-.1-.3 0-.4.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.3 0-.5-.1-.1-.6-1.4-.8-1.9-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.3.3-1 1-1 2.3s1 2.7 1.1 2.9c.1.2 1.9 3 4.7 4.2.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.6-.3z"
              fill="#FFFFFF"
            />
          </svg>
          <span>9325585754</span>
        </div>
      </div>

      {/* Row 5: Bottom Notice */}
      <div className="px-3 py-2 text-center text-[15px] font-bold text-black">
        Please make a video while opening the parcel.
      </div>
    </div>
  );
};

export default SwaradaShippingLabel;
