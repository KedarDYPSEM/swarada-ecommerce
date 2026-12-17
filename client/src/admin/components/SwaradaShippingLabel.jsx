import React, { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { getProductCoverImage, DEFAULT_PRODUCT_IMAGE } from '../../lib/utils';
import { parseWhatsAppMeta } from '../billing/billingUtils';

const OrderBarcodeSvg = ({ value }) => {
  const svgRef = useRef(null);
  const cleanCode = String(value || '').replace(/^#/, '').trim();

  useEffect(() => {
    if (!svgRef.current || !cleanCode) return;
    try {
      JsBarcode(svgRef.current, cleanCode, {
        format: 'CODE128',
        displayValue: false,
        lineColor: '#000000',
        background: '#FFFFFF',
        width: 2,
        height: 58,
        margin: 6,
      });
      svgRef.current.removeAttribute('width');
      svgRef.current.removeAttribute('height');
      svgRef.current.setAttribute('preserveAspectRatio', 'none');
      svgRef.current.setAttribute('shape-rendering', 'crispEdges');
    } catch (e) {
      // Fallback safely if code has unsupported chars
    }
  }, [cleanCode]);

  if (!cleanCode) return null;
  return (
    <div className="w-full h-full flex flex-col items-center justify-center bg-white">
      <svg ref={svgRef} className="w-full flex-1 min-h-0 block" />
      <span
        className="font-mono font-bold text-black leading-none tracking-tight block truncate max-w-full"
        style={{ fontSize: '1.25cqw', marginTop: '0.25cqw' }}
      >
        {cleanCode}
      </span>
    </div>
  );
};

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

const buildFullWidthStreetText = (order) => {
  const parts = [
    order.shippingAddressLine1 || order.shippingAddress1 || '',
    order.shippingAddressLine2 || order.shippingAddress2 || '',
    order.shippingLandmark ? `Landmark: ${order.shippingLandmark}` : '',
  ]
    .map((p) => String(p || '').trim())
    .filter(Boolean);
  if (parts.length === 0) return '';
  // Flatten soft line breaks into clean comma-separated text so the To address spans full width edge-to-edge
  return parts
    .join(', ')
    .replace(/\s*\n+\s*/g, ', ')
    .replace(/,\s*,+/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

const getDynamicLabelTypography = (order, streetText, itemCount) => {
  const nameText = String(order.shippingName || '').trim();
  const cityLine = `${order.shippingCity || ''}, ${order.shippingState || ''} ${order.shippingPincode || ''}`.trim();
  const phoneLine = `Mobile: ${order.shippingPhone || ''}`;

  const totalChars = nameText.length + streetText.length + cityLine.length + phoneLine.length;

  // Estimate visual lines across full 93.6cqw width at larger font (~32-44 chars per line)
  const charsPerLine = totalChars <= 145 ? 32 : totalChars <= 220 ? 38 : 44;
  const estLines =
    1 + // To,
    Math.max(1, Math.ceil(nameText.length / 28)) +
    Math.max(1, Math.ceil(streetText.length / charsPerLine)) +
    Math.max(1, Math.ceil(cityLine.length / charsPerLine)) +
    1; // Mobile

  const itemRows = itemCount === 0 ? 0 : itemCount > 5 ? 2 : 1;

  // Base thumbnail sizing sized to generously fill the ~93.6cqw row width
  let thumbWidth = '20.5cqw';
  let thumbHeight = '22.5cqw';
  let captionSize = '2.05cqw';

  if (itemCount === 1) {
    thumbWidth = '24cqw';
    thumbHeight = '26cqw';
    captionSize = '2.3cqw';
  } else if (itemCount === 2) {
    thumbWidth = '23cqw';
    thumbHeight = '25cqw';
    captionSize = '2.2cqw';
  } else if (itemCount === 3) {
    thumbWidth = '22cqw';
    thumbHeight = '24cqw';
    captionSize = '2.15cqw';
  } else if (itemCount === 4) {
    thumbWidth = '20.5cqw';
    thumbHeight = '22.5cqw';
    captionSize = '2.05cqw';
  } else if (itemCount === 5) {
    thumbWidth = '17cqw';
    thumbHeight = '19cqw';
    captionSize = '1.8cqw';
  } else if (itemCount >= 6) {
    thumbWidth = itemCount > 8 ? '16cqw' : '19.5cqw';
    thumbHeight = itemCount > 8 ? '10.5cqw' : '12.5cqw';
    captionSize = '1.55cqw';
  }

  // No photos -> huge address filling the whole box
  if (itemRows === 0) {
    if (estLines <= 7 && totalChars <= 160) {
      return {
        toSize: '4.3cqw',
        nameSize: '5.2cqw',
        bodySize: '4.5cqw',
        metaSize: '4.5cqw',
        lineHeight: '1.2',
        thumbWidth,
        thumbHeight,
        captionSize,
      };
    }
    return {
      toSize: '3.5cqw',
      nameSize: '4.1cqw',
      bodySize: '3.6cqw',
      metaSize: '3.65cqw',
      lineHeight: '1.16',
      thumbWidth,
      thumbHeight,
      captionSize,
    };
  }

  // Short/medium address flowing edge-to-edge (<= 7 visual lines) -> huge readable typography
  if (estLines <= 7 && totalChars <= 175 && itemRows === 1) {
    return {
      toSize: '3.8cqw',
      nameSize: '4.65cqw',
      bodySize: '4.05cqw',
      metaSize: '4.1cqw',
      lineHeight: '1.16',
      thumbWidth,
      thumbHeight: itemCount <= 4 ? '21.5cqw' : '18.5cqw',
      captionSize,
    };
  }

  // Longer address (8-9 lines) -> still large & bold across full horizontal width
  if (estLines <= 9 && totalChars <= 245 && itemRows === 1) {
    return {
      toSize: '3.3cqw',
      nameSize: '3.95cqw',
      bodySize: '3.5cqw',
      metaSize: '3.55cqw',
      lineHeight: '1.14',
      thumbWidth,
      thumbHeight: itemCount <= 4 ? '19cqw' : '16.5cqw',
      captionSize,
    };
  }

  // Extra long address or 2 rows of product photos
  if (estLines <= 11 && totalChars <= 310) {
    return {
      toSize: '2.8cqw',
      nameSize: '3.3cqw',
      bodySize: '2.95cqw',
      metaSize: '3.0cqw',
      lineHeight: '1.13',
      thumbWidth,
      thumbHeight: itemRows === 2 ? '11cqw' : '15.5cqw',
      captionSize: itemRows === 2 ? '1.45cqw' : '1.75cqw',
    };
  }

  return {
    toSize: '2.4cqw',
    nameSize: '2.8cqw',
    bodySize: '2.45cqw',
    metaSize: '2.5cqw',
    lineHeight: '1.11',
    thumbWidth,
    thumbHeight: itemRows === 2 ? '9.8cqw' : '13.5cqw',
    captionSize: '1.45cqw',
  };
};

export const SwaradaShippingLabel = ({ order, id = 'shipping-label-printable' }) => {
  if (!order) return null;
  const { meta: waMeta } = parseWhatsAppMeta(order.adminNotes);
  const itemCount = order.items?.length || 0;
  const fullStreetText = buildFullWidthStreetText(order);
  const typo = getDynamicLabelTypography(order, fullStreetText, itemCount);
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

      {/* Code 128 Parcel Barcode replacing Order Number box */}
      <div
        className="absolute bg-white flex items-center justify-center overflow-hidden"
        style={{ top: '1.0%', left: '51.0%', width: '21.6%', height: '6.8%', padding: '0.35cqw 0.5cqw' }}
      >
        <OrderBarcodeSvg value={order.orderNumber} />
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

      {/* Middle Blank Space: Full-Width Enlarged To Address + Ordered Product Photos */}
      <div
        className="absolute flex flex-col justify-between overflow-hidden"
        style={{
          top: '15.1%',
          bottom: '38.9%',
          left: '1.8%',
          right: '1.8%',
          padding: '1.3cqw 1.6cqw',
          gap: '0.9cqw',
        }}
      >
        <div
          className="w-full min-w-0 break-words text-black font-bold"
          style={{ fontSize: typo.bodySize, lineHeight: typo.lineHeight }}
        >
          <div className="font-bold" style={{ fontSize: typo.toSize }}>To,</div>
          <div className="font-black uppercase" style={{ fontSize: typo.nameSize }}>
            {order.shippingName}
          </div>
          {fullStreetText && <div>{fullStreetText}</div>}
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
