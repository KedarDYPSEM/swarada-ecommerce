import React from 'react';
import { getProductCoverImage, DEFAULT_PRODUCT_IMAGE } from '../../lib/utils';
import { parseWhatsAppMeta, combineAddressLines } from '../billing/billingUtils';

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

const getDynamicLabelTypography = (order, addrLines, itemCount) => {
  const nameLen = String(order.shippingName || '').length;
  const streetChars = addrLines.reduce((sum, l) => sum + l.length, 0);
  const fullTextLen =
    nameLen +
    streetChars +
    String(order.shippingCity || '').length +
    String(order.shippingState || '').length +
    String(order.shippingPincode || '').length +
    String(order.shippingPhone || '').length;

  // Estimate extra wrapped lines if any field itself exceeds ~34 chars
  const extraWrapLines =
    (nameLen > 24 ? 1 : 0) +
    addrLines.reduce((acc, l) => acc + Math.max(0, Math.ceil(l.length / 36) - 1), 0);
  const lineCount = addrLines.length + 4 + extraWrapLines; // To, Name, street lines, City/State/Pin, Mobile
  const itemRows = itemCount === 0 ? 0 : itemCount > 5 ? 2 : 1;

  // Base thumbnail sizing sized to generously fill the ~91.6cqw row width
  let thumbWidth = '20cqw';
  let thumbHeight = '22.5cqw';
  let captionSize = '2.05cqw';

  if (itemCount === 1) {
    thumbWidth = '24cqw';
    thumbHeight = '26.5cqw';
    captionSize = '2.3cqw';
  } else if (itemCount === 2) {
    thumbWidth = '23cqw';
    thumbHeight = '25.5cqw';
    captionSize = '2.2cqw';
  } else if (itemCount === 3) {
    thumbWidth = '21.5cqw';
    thumbHeight = '24cqw';
    captionSize = '2.15cqw';
  } else if (itemCount === 4) {
    thumbWidth = '20cqw';
    thumbHeight = '22.5cqw';
    captionSize = '2.05cqw';
  } else if (itemCount === 5) {
    thumbWidth = '16.6cqw';
    thumbHeight = '19cqw';
    captionSize = '1.8cqw';
  } else if (itemCount >= 6) {
    thumbWidth = itemCount > 8 ? '16cqw' : '19.5cqw';
    thumbHeight = itemCount > 8 ? '10.5cqw' : '12.5cqw';
    captionSize = '1.55cqw';
  }

  // Scale text cleanly against remaining height (~65.5cqw total box height)
  if (itemRows === 0) {
    if (lineCount <= 7 && fullTextLen <= 140) {
      return {
        toSize: '4.0cqw',
        nameSize: '4.6cqw',
        bodySize: '4.1cqw',
        metaSize: '4.15cqw',
        lineHeight: '1.22',
        thumbWidth,
        thumbHeight,
        captionSize,
      };
    }
    return {
      toSize: '3.2cqw',
      nameSize: '3.65cqw',
      bodySize: '3.25cqw',
      metaSize: '3.35cqw',
      lineHeight: '1.18',
      thumbWidth,
      thumbHeight,
      captionSize,
    };
  }

  // Short address (up to 6 total lines) -> very bold & large address + big photos
  if (lineCount <= 6 && fullTextLen <= 130 && itemRows === 1) {
    return {
      toSize: '3.65cqw',
      nameSize: '4.2cqw',
      bodySize: '3.75cqw',
      metaSize: '3.8cqw',
      lineHeight: '1.2',
      thumbWidth,
      thumbHeight,
      captionSize,
    };
  }

  // Standard 7-9 line address (e.g. 3-5 street lines + up to 5 photos side by side)
  if (lineCount <= 9 && fullTextLen <= 190 && itemRows === 1) {
    return {
      toSize: '3.3cqw',
      nameSize: '3.8cqw',
      bodySize: '3.4cqw',
      metaSize: '3.45cqw',
      lineHeight: '1.17',
      thumbWidth,
      thumbHeight: itemCount <= 4 ? '22.5cqw' : '19cqw',
      captionSize,
    };
  }

  // Long address (10-11 lines) or 2 rows of photos
  if (lineCount <= 11 && fullTextLen <= 250) {
    return {
      toSize: '2.8cqw',
      nameSize: '3.2cqw',
      bodySize: '2.85cqw',
      metaSize: '2.95cqw',
      lineHeight: '1.15',
      thumbWidth,
      thumbHeight: itemRows === 2 ? '11.2cqw' : '17.5cqw',
      captionSize: itemRows === 2 ? '1.45cqw' : '1.8cqw',
    };
  }

  // Very long multi-line address -> keep readable while fitting everything cleanly
  return {
    toSize: '2.35cqw',
    nameSize: '2.65cqw',
    bodySize: '2.35cqw',
    metaSize: '2.45cqw',
    lineHeight: '1.13',
    thumbWidth,
    thumbHeight: itemRows === 2 ? '9.8cqw' : '14.5cqw',
    captionSize: '1.45cqw',
  };
};

export const SwaradaShippingLabel = ({ order, id = 'shipping-label-printable' }) => {
  if (!order) return null;
  const { meta: waMeta } = parseWhatsAppMeta(order.adminNotes);
  const itemCount = order.items?.length || 0;
  const addressLines = combineAddressLines(order, 40);
  const typo = getDynamicLabelTypography(order, addressLines, itemCount);
  const thumbWidth = typo.thumbWidth;
  const thumbHeight = typo.thumbHeight;
  const captionSize = typo.captionSize;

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
        style={{ top: '3.4%', left: '51.2%', width: '21.4%', height: '4.4%', padding: '0 0.5cqw' }}
      >
        <span
          className="font-mono font-extrabold text-black leading-tight tracking-tight break-words"
          style={{ fontSize: '1.85cqw' }}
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
          padding: '1.8cqw 2.4cqw',
          gap: '1.1cqw',
        }}
      >
        <div
          className="min-w-0 break-words text-black font-semibold"
          style={{ fontSize: typo.bodySize, lineHeight: typo.lineHeight }}
        >
          <div className="font-bold" style={{ fontSize: typo.toSize }}>To,</div>
          <div className="font-extrabold uppercase" style={{ fontSize: typo.nameSize }}>
            {order.shippingName}
          </div>
          {addressLines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
          <div className="font-extrabold" style={{ fontSize: typo.metaSize }}>
            {order.shippingCity}, {order.shippingState} {order.shippingPincode}
          </div>
          <div className="font-extrabold" style={{ fontSize: typo.metaSize }}>
            Mobile: {order.shippingPhone}
          </div>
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
