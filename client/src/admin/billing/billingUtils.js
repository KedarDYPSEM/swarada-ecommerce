const WA_META_START = '[WA_BILL_META]';
const WA_META_END = '[/WA_BILL_META]';

export const parseWhatsAppMeta = (adminNotes = '') => {
  if (!adminNotes || typeof adminNotes !== 'string') {
    return { meta: null, cleanNotes: '' };
  }
  const startIdx = adminNotes.indexOf(WA_META_START);
  const endIdx = adminNotes.indexOf(WA_META_END);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return { meta: null, cleanNotes: adminNotes.trim() };
  }

  const jsonStr = adminNotes.slice(startIdx + WA_META_START.length, endIdx).trim();
  const cleanNotes = (
    adminNotes.slice(0, startIdx) + adminNotes.slice(endIdx + WA_META_END.length)
  ).trim();

  try {
    return { meta: JSON.parse(jsonStr), cleanNotes };
  } catch {
    return { meta: null, cleanNotes };
  }
};

export const serializeWhatsAppMeta = (meta, humanNote = '') => {
  const payload = `${WA_META_START}${JSON.stringify(meta)}${WA_META_END}`;
  return humanNote ? `${humanNote.trim()}\n${payload}` : payload;
};

export const normalizeIndianPhone = (raw = '') => {
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length > 10) return digits.slice(-10);
  return digits;
};

export const buildWhatsAppAppUrl = (phone = '') => {
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return 'whatsapp://send';
  if (digits.length === 10) return `whatsapp://send?phone=91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `whatsapp://send?phone=91${digits.slice(1)}`;
  return `whatsapp://send?phone=${digits}`;
};

export const buildWhatsAppWebUrl = (phone = '') => {
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return 'https://web.whatsapp.com';
  if (digits.length === 10) return `https://wa.me/91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `https://wa.me/91${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
};

export const buildWhatsAppChatUrl = buildWhatsAppAppUrl;

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Delhi',
  'New Delhi',
  'Chandigarh',
  'Puducherry',
  'Jammu and Kashmir',
  'Ladakh',
  'Dadra and Nagar Haveli',
  'Daman and Diu',
];

const STATE_ABBR = {
  MH: 'Maharashtra',
  KA: 'Karnataka',
  GJ: 'Gujarat',
  GA: 'Goa',
  DL: 'Delhi',
  TN: 'Tamil Nadu',
  TS: 'Telangana',
  AP: 'Andhra Pradesh',
  KL: 'Kerala',
  MP: 'Madhya Pradesh',
  UP: 'Uttar Pradesh',
  RJ: 'Rajasthan',
  WB: 'West Bengal',
  PB: 'Punjab',
  HR: 'Haryana',
  BR: 'Bihar',
  OR: 'Odisha',
  OD: 'Odisha',
  CG: 'Chhattisgarh',
  JH: 'Jharkhand',
  UK: 'Uttarakhand',
  HP: 'Himachal Pradesh',
  AS: 'Assam',
};

/**
 * Extract Name, Phone, Pincode, City, State, and Address Lines from pasted WhatsApp text
 */
export const parseIndianAddressBlock = (rawText = '') => {
  const result = {
    shippingName: '',
    shippingPhone: '',
    shippingPincode: '',
    shippingCity: '',
    shippingState: 'Maharashtra',
    shippingAddressLine1: '',
    shippingAddressLine2: '',
    shippingLandmark: '',
  };

  if (!rawText || !rawText.trim()) return result;

  let working = rawText
    .replace(/\r/g, '')
    .replace(/\u200e|\u200f|\ufeff/g, '')
    .trim();

  // 1. Extract phone numbers (prefer 10-digit Indian mobile numbers starting 6-9)
  const phoneRegex = /(?:\+?\s*91[\s.-]*)?0?([6-9]\d{4}[\s.-]*\d{5}|[6-9]\d{9})\b/g;
  const phoneMatches = [];
  let pm;
  while ((pm = phoneRegex.exec(working)) !== null) {
    const clean = pm[1].replace(/\D/g, '');
    if (clean.length === 10) {
      phoneMatches.push({ full: pm[0], clean });
    }
  }
  if (phoneMatches.length > 0) {
    result.shippingPhone = phoneMatches[0].clean;
  }

  // 2. Extract 6-digit pincode (mask phone first so last 6 digits of phone are never treated as pincode)
  let withoutPhones = working;
  for (const m of phoneMatches) {
    withoutPhones = withoutPhones.replace(m.full, ' ');
  }
  const pinMatch = withoutPhones.match(/(?:pin\s*(?:code)?\s*[:\-]?\s*)?\b([1-9]\d{5})\b/i);
  if (pinMatch) {
    result.shippingPincode = pinMatch[1];
  }

  // 3. Extract state (explicit state name -> pincode prefix -> safe abbreviation fallback)
  let explicitStateFound = false;
  for (const st of INDIAN_STATES) {
    const stReg = new RegExp(`\\b${st.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (stReg.test(withoutPhones)) {
      result.shippingState = st === 'New Delhi' ? 'Delhi' : st;
      explicitStateFound = true;
      break;
    }
  }
  if (!explicitStateFound && result.shippingPincode) {
    const pin2 = parseInt(result.shippingPincode.slice(0, 2), 10);
    if (pin2 === 11) { result.shippingState = 'Delhi'; explicitStateFound = true; }
    else if (pin2 >= 12 && pin2 <= 13) { result.shippingState = 'Haryana'; explicitStateFound = true; }
    else if (pin2 >= 14 && pin2 <= 16) { result.shippingState = 'Punjab'; explicitStateFound = true; }
    else if (pin2 === 17) { result.shippingState = 'Himachal Pradesh'; explicitStateFound = true; }
    else if (pin2 >= 18 && pin2 <= 19) { result.shippingState = 'Jammu and Kashmir'; explicitStateFound = true; }
    else if (pin2 >= 20 && pin2 <= 28) { result.shippingState = 'Uttar Pradesh'; explicitStateFound = true; }
    else if (pin2 >= 30 && pin2 <= 34) { result.shippingState = 'Rajasthan'; explicitStateFound = true; }
    else if (pin2 >= 36 && pin2 <= 39) { result.shippingState = 'Gujarat'; explicitStateFound = true; }
    else if (pin2 >= 40 && pin2 <= 44) { result.shippingState = 'Maharashtra'; explicitStateFound = true; }
    else if (pin2 >= 45 && pin2 <= 48) { result.shippingState = 'Madhya Pradesh'; explicitStateFound = true; }
    else if (pin2 === 49) { result.shippingState = 'Chhattisgarh'; explicitStateFound = true; }
    else if (pin2 >= 50 && pin2 <= 53) { result.shippingState = 'Telangana'; explicitStateFound = true; }
    else if (pin2 >= 56 && pin2 <= 59) { result.shippingState = 'Karnataka'; explicitStateFound = true; }
    else if (pin2 >= 60 && pin2 <= 64) { result.shippingState = 'Tamil Nadu'; explicitStateFound = true; }
    else if (pin2 >= 67 && pin2 <= 69) { result.shippingState = 'Kerala'; explicitStateFound = true; }
    else if (pin2 >= 70 && pin2 <= 74) { result.shippingState = 'West Bengal'; explicitStateFound = true; }
    else if (pin2 >= 75 && pin2 <= 77) { result.shippingState = 'Odisha'; explicitStateFound = true; }
    else if (pin2 === 78) { result.shippingState = 'Assam'; explicitStateFound = true; }
    else if (pin2 >= 80 && pin2 <= 85) { result.shippingState = 'Bihar'; explicitStateFound = true; }
  }
  if (!explicitStateFound) {
    const cleanedForAbbr = withoutPhones.replace(/\b(?:near|opp|beside)?\s*HP\s*(?:petrol|pump|gas|agency|oil)\b/gi, ' ');
    for (const [abbr, full] of Object.entries(STATE_ABBR)) {
      if (new RegExp(`\\b${abbr}\\b`).test(cleanedForAbbr)) {
        result.shippingState = full;
        break;
      }
    }
  }

  // 4. Break into clean lines for Name / Address / Landmark / City
  const rawLines = working
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const labelClean = (line) =>
    line
      .replace(/^(to|name|customer\s*name|receiver|add(?:ress)?|delivery\s*address|landmark|near|city|dist(?:rict)?|state|pin(?:\s*code)?|mob(?:ile)?|ph(?:one)?|contact|no\.?)\s*[:\-]\s*/i, '')
      .trim();

  const bodyLines = [];
  for (const line of rawLines) {
    const lower = line.toLowerCase();

    // Standalone "To," line
    if (/^to[,:\s]*$/i.test(line)) continue;

    // Extract landmark line explicitly if tagged
    if (/^(landmark|near)\s*[:\-]/i.test(line) && !result.shippingLandmark) {
      result.shippingLandmark = labelClean(line);
      continue;
    }

    // Explicit City/District line
    if (/^(city|dist|district|taluka|tal)\s*[:\-]/i.test(line) && !result.shippingCity) {
      const c = labelClean(line).replace(/\d{6}/g, '').replace(/[,-]+$/g, '').trim();
      if (c) result.shippingCity = c;
      continue;
    }

    // Explicit Name line
    if (/^(name|customer\s*name|receiver)\s*[:\-]/i.test(line) && !result.shippingName) {
      const n = labelClean(line);
      if (n) {
        result.shippingName = n;
        continue;
      }
    }

    // Strip phone numbers and pin label fragments from address line
    let cleaned = line;
    for (const m of phoneMatches) {
      cleaned = cleaned.replace(m.full, ' ');
    }
    cleaned = cleaned
      .replace(/(?:mob(?:ile)?|ph(?:one)?|contact|whatsapp|tel|call)\s*(?:no\.?|number)?\s*[:\-]?\s*/gi, ' ')
      .replace(/(?:pin\s*(?:code)?)\s*[:\-]?\s*\d{6}/gi, ' ')
      .replace(result.shippingPincode ? new RegExp(`\\b${result.shippingPincode}\\b`, 'g') : /$^/, ' ')
      .replace(/^(to|address|add)\s*[:\-,]\s*/i, '')
      .replace(/^[,.\-\s]+|[,.\-\s]+$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!cleaned) continue;

    // If line is purely the state name, skip pushing to street lines
    if (
      INDIAN_STATES.some((s) => s.toLowerCase() === cleaned.toLowerCase()) ||
      Object.keys(STATE_ABBR).some((k) => k === cleaned.toUpperCase())
    ) {
      continue;
    }

    // Skip lines that only had phone/pin labels
    if (/^(pin|pincode|mobile|phone|ph|no)$/i.test(lower)) continue;

    bodyLines.push(cleaned);
  }

  // First non-empty line is Name if not explicitly labeled and looks like a person's name
  if (!result.shippingName && bodyLines.length > 0) {
    result.shippingName = bodyLines.shift();
  }

  // Try to detect city from the last address line (often "City, State" or "Taluka, Dist Kolhapur")
  if (!result.shippingCity && bodyLines.length > 0) {
    const lastLine = bodyLines[bodyLines.length - 1];
    const parts = lastLine
      .split(',')
      .map((p) => p.trim())
      .filter((p) => p && p.toLowerCase() !== result.shippingState.toLowerCase());
    if (parts.length > 0) {
      const candidate = parts[parts.length - 1]
        .replace(new RegExp(`\\b${result.shippingState}\\b`, 'i'), '')
        .replace(/^(dist|district|city)\s+/i, '')
        .trim();
      if (candidate && candidate.length <= 35 && !/\d{3,}/.test(candidate)) {
        result.shippingCity = candidate;
        if (parts.length === 1 && bodyLines.length > 1) {
          bodyLines.pop();
        } else if (parts.length > 1) {
          parts.pop();
          bodyLines[bodyLines.length - 1] = parts.join(', ');
        }
      }
    }
  }

  if (bodyLines.length === 1) {
    result.shippingAddressLine1 = bodyLines[0];
  } else if (bodyLines.length >= 2) {
    result.shippingAddressLine1 = bodyLines[0];
    result.shippingAddressLine2 = bodyLines.slice(1).join(', ');
  }

  return result;
};

/**
 * Parse .vcf (vCard) or Google Contacts .csv text into [{ name, phone }]
 */
export const parseContactsFile = (text = '', fileName = '') => {
  const lower = (fileName || '').toLowerCase();
  const contacts = [];

  if (lower.endsWith('.vcf') || /BEGIN:VCARD/i.test(text)) {
    const cards = text.split(/END:VCARD/i);
    for (const card of cards) {
      if (!/BEGIN:VCARD/i.test(card)) continue;
      // Unfold folded lines per RFC 2426 / iOS vCard (CRLF + space/tab)
      const unfolded = card.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
      const fnMatch = unfolded.match(/^(?:item\d+\.)?FN(?:;[^:]*)?:(.*)$/im);
      const nMatch = unfolded.match(/^(?:item\d+\.)?N(?:;[^:]*)?:(.*)$/im);
      const orgMatch = unfolded.match(/^(?:item\d+\.)?ORG(?:;[^:]*)?:(.*)$/im);
      let name = fnMatch ? fnMatch[1].trim() : '';
      if (!name && nMatch) {
        const parts = nMatch[1].split(';').map((s) => s.trim()).filter(Boolean);
        name = parts.slice(0, 2).reverse().join(' ').trim();
      }
      if (!name && orgMatch) {
        name = orgMatch[1].replace(/;/g, ' ').trim();
      }
      const telMatches = [...unfolded.matchAll(/^(?:item\d+\.)?TEL(?:;[^:]*)?:(.*)$/gim)];
      for (const tm of telMatches) {
        const phone = normalizeIndianPhone(tm[1]);
        if (phone.length >= 10) {
          contacts.push({ name: name || phone, phone });
        }
      }
    }
    return contacts;
  }

  // CSV parser (handles quoted cells)
  const parseCsvRow = (row) => {
    const cells = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        if (inQuotes && row[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };

  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (lines.length < 2) return contacts;

  const headers = parseCsvRow(lines[0]).map((h) => h.toLowerCase());
  const nameIdx = headers.findIndex((h) => h === 'name' || h === 'full name' || h === 'display name');
  const firstIdx = headers.findIndex((h) => h.includes('first') || h === 'given name');
  const lastIdx = headers.findIndex((h) => h.includes('last') || h === 'family name');
  const phoneIndices = headers
    .map((h, idx) => (h.includes('phone') || h.includes('mobile') || h.includes('tel') || h.includes('whatsapp') ? idx : -1))
    .filter((idx) => idx !== -1);

  for (let i = 1; i < lines.length; i++) {
    const row = parseCsvRow(lines[i]);
    let name = nameIdx >= 0 ? row[nameIdx] || '' : '';
    if (!name && (firstIdx >= 0 || lastIdx >= 0)) {
      name = `${firstIdx >= 0 ? row[firstIdx] || '' : ''} ${lastIdx >= 0 ? row[lastIdx] || '' : ''}`.trim();
    }
    for (const pIdx of phoneIndices) {
      const rawCell = row[pIdx] || '';
      for (const piece of rawCell.split(/[:;|/]/)) {
        const phone = normalizeIndianPhone(piece);
        if (phone.length >= 10) {
          contacts.push({ name: name || phone, phone });
        }
      }
    }
  }

  return contacts;
};

/**
 * Format WhatsApp bill text message for direct sharing to customer chat
 */
export const buildWhatsAppBillText = (order) => {
  if (!order) return '';
  const { meta: waMeta } = parseWhatsAppMeta(order.adminNotes);
  const paymentChannel = waMeta?.paymentChannel || order.paymentMethod || 'Prepaid';
  const dateStr = new Date(order.createdAt).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const itemLines = (order.items || [])
    .map(
      (it, idx) =>
        `${idx + 1}. ${it.productName} x${it.quantity} - ₹${Number(it.total || 0).toLocaleString('en-IN')}`
    )
    .join('\n');

  const lines = [
    `*SWARADA SAREE CENTER - ORDER BILL*`,
    `Order No: *#${order.orderNumber}*`,
    `Date: ${dateStr}`,
    ``,
    `*Customer:* ${order.shippingName}`,
    `*Mobile:* ${order.shippingPhone}`,
    `*Address:* ${[
      order.shippingAddressLine1 || order.shippingAddress1,
      order.shippingAddressLine2 || order.shippingAddress2,
      order.shippingLandmark ? `Near ${order.shippingLandmark}` : '',
      `${order.shippingCity}, ${order.shippingState} - ${order.shippingPincode}`,
    ]
      .filter(Boolean)
      .join(', ')}`,
    ``,
    `*Items Ordered:*`,
    itemLines,
    ``,
    `Subtotal: ₹${Number(order.subtotal || 0).toLocaleString('en-IN')}`,
    ...(Number(order.discountAmount) > 0
      ? [`Discount: -₹${Number(order.discountAmount).toLocaleString('en-IN')}`]
      : []),
    `Shipping: ${Number(order.shippingAmount) === 0 ? 'FREE' : `₹${Number(order.shippingAmount).toLocaleString('en-IN')}`}`,
    `*Grand Total: ₹${Number(order.totalAmount || 0).toLocaleString('en-IN')}*`,
    `Payment: ${paymentChannel} (${order.paymentStatus})`,
    ...(waMeta?.utrNumber ? [`Txn Ref: ${waMeta.utrNumber}`] : []),
    ``,
    `Thank you for shopping with Swarada Saree Center!`,
    `Please make a video while opening the parcel.`,
  ];

  return lines.join('\n');
};

/**
 * Open customer's WhatsApp app directly with formatted Bill text
 */
export const shareBillOnWhatsApp = (order) => {
  if (!order) return;
  const text = buildWhatsAppBillText(order);
  const digits = normalizeIndianPhone(order.shippingPhone || '');
  if (typeof window !== 'undefined' && window.SwaradaAndroid?.openWhatsApp) {
    window.SwaradaAndroid.openWhatsApp(digits, text);
    return;
  }
  const base = digits.length >= 10 ? `whatsapp://send?phone=91${digits}&` : 'whatsapp://send?';
  window.location.href = `${base}text=${encodeURIComponent(text)}`;
};

/**
 * Render visual Bill PNG and invoke native Share Sheet (WhatsApp on iOS/Android) or download
 */
export const shareBillImageOrDownload = async (order) => {
  if (!order) return { mode: 'none' };
  const { meta: waMeta } = parseWhatsAppMeta(order.adminNotes);
  const paymentChannel = waMeta?.paymentChannel || order.paymentMethod || 'Prepaid';
  const items = order.items || [];

  const width = 900;
  const rowH = 54;
  const height = Math.max(760, 480 + items.length * rowH);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // White background & outer border
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, width - 24, height - 24);

  // Load new red Swarada logo
  const loadLogo = () =>
    new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = '/shipping-label-logo-v2.png';
    });

  const logoImg = await loadLogo();
  if (logoImg) {
    ctx.fillStyle = '#C40B14';
    ctx.fillRect(28, 28, 230, 92);
    ctx.drawImage(logoImg, 32, 32, 222, 84);
  }

  // Store Header text
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('SWARADA SAREE CENTER', 276, 58);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = '#444444';
  ctx.fillText('6B, Durugade Complex, Postal Colony, Kolhapur 416013', 276, 84);
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('Mobile: 9325585754, 9209509810', 276, 108);

  // Order Bill Badge on Right
  ctx.fillStyle = '#111111';
  ctx.fillRect(width - 205, 28, 175, 32);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('ORDER BILL', width - 165, 50);

  ctx.fillStyle = '#111111';
  ctx.font = 'bold 19px monospace';
  ctx.fillText(`#${order.orderNumber}`, width - 205, 84);
  ctx.font = '14px sans-serif';
  ctx.fillStyle = '#444444';
  ctx.fillText(
    `Date: ${new Date(order.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`,
    width - 205,
    108
  );

  // Divider
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(28, 138);
  ctx.lineTo(width - 28, 138);
  ctx.stroke();

  // Customer & Payment box
  ctx.fillStyle = '#FAF7F2';
  ctx.fillRect(28, 154, width - 56, 128);
  ctx.strokeStyle = '#DDDDDD';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(28, 154, width - 56, 128);

  ctx.fillStyle = '#666666';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('BILLED TO:', 44, 178);
  ctx.fillText('PAYMENT:', width - 310, 178);

  ctx.fillStyle = '#111111';
  ctx.font = 'bold 19px sans-serif';
  ctx.fillText(String(order.shippingName || '').toUpperCase().slice(0, 34), 44, 204);
  ctx.font = '15px sans-serif';
  const addr1 = `${order.shippingAddressLine1 || ''} ${order.shippingAddressLine2 || ''}`.trim();
  ctx.fillText(addr1.slice(0, 52), 44, 228);
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(`${order.shippingCity}, ${order.shippingState} - ${order.shippingPincode}`, 44, 250);
  ctx.fillText(`Phone: ${order.shippingPhone}`, 44, 272);

  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(`${paymentChannel}`, width - 310, 204);
  ctx.fillStyle = order.paymentStatus === 'PAID' ? '#047857' : '#B45309';
  ctx.fillText(`Status: ${order.paymentStatus}`, width - 310, 228);
  if (waMeta?.utrNumber) {
    ctx.fillStyle = '#333333';
    ctx.font = '14px monospace';
    ctx.fillText(`Ref: ${waMeta.utrNumber}`, width - 310, 250);
  }

  // Table Header
  let y = 304;
  ctx.fillStyle = '#111111';
  ctx.fillRect(28, y, width - 56, 36);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('#', 42, y + 23);
  ctx.fillText('ITEM DESCRIPTION', 80, y + 23);
  ctx.fillText('QTY', 580, y + 23);
  ctx.fillText('RATE', 665, y + 23);
  ctx.fillText('AMOUNT', 775, y + 23);

  y += 36;
  items.forEach((it, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F9FAFB';
    ctx.fillRect(28, y, width - 56, rowH);
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(28, y + rowH);
    ctx.lineTo(width - 28, y + rowH);
    ctx.stroke();

    ctx.fillStyle = '#555555';
    ctx.font = '15px monospace';
    ctx.fillText(String(idx + 1), 42, y + 32);

    ctx.fillStyle = '#111111';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(String(it.productName || '').slice(0, 42), 80, y + 26);
    ctx.fillStyle = '#666666';
    ctx.font = '12px monospace';
    ctx.fillText(`SKU: ${it.sku || it.productSku || ''}`, 80, y + 44);

    ctx.fillStyle = '#111111';
    ctx.font = '16px sans-serif';
    ctx.fillText(String(it.quantity), 588, y + 32);
    ctx.fillText(`₹${Number(it.unitPrice || 0).toLocaleString('en-IN')}`, 665, y + 32);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(`₹${Number(it.total || 0).toLocaleString('en-IN')}`, 775, y + 32);

    y += rowH;
  });

  // Totals Box
  y += 24;
  ctx.fillStyle = '#444444';
  ctx.font = '16px sans-serif';
  ctx.fillText('Subtotal:', 590, y);
  ctx.fillText(`₹${Number(order.subtotal || 0).toLocaleString('en-IN')}`, 775, y);

  if (Number(order.discountAmount) > 0) {
    y += 26;
    ctx.fillStyle = '#047857';
    ctx.fillText('Discount:', 590, y);
    ctx.fillText(`-₹${Number(order.discountAmount).toLocaleString('en-IN')}`, 775, y);
  }

  y += 26;
  ctx.fillStyle = '#444444';
  ctx.fillText('Shipping:', 590, y);
  ctx.fillText(
    Number(order.shippingAmount) === 0 ? 'FREE' : `₹${Number(order.shippingAmount).toLocaleString('en-IN')}`,
    775,
    y
  );

  y += 16;
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(580, y);
  ctx.lineTo(width - 28, y);
  ctx.stroke();

  y += 32;
  ctx.fillStyle = '#C40B14';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('Grand Total:', 580, y);
  ctx.fillText(`₹${Number(order.totalAmount || 0).toLocaleString('en-IN')}`, 765, y);

  // Footer
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('Please make a video while opening the parcel.', 28, height - 38);
  ctx.fillStyle = '#666666';
  ctx.font = '14px sans-serif';
  ctx.fillText('Thank you for shopping with Swarada Saree Center!', width - 365, height - 38);

  const fileName = `Swarada-Bill-${order.orderNumber}.png`;
  if (typeof window !== 'undefined' && window.SwaradaAndroid?.shareBillImage) {
    const digits = normalizeIndianPhone(order.shippingPhone || '');
    const caption = `Order Bill #${order.orderNumber} from Swarada Saree Center`;
    window.SwaradaAndroid.shareBillImage(canvas.toDataURL('image/png'), fileName, digits, caption);
    return { mode: 'shared' };
  }

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return { mode: 'failed' };

  const file = new File([blob], fileName, { type: 'image/png' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] }) &&
    typeof navigator.share === 'function'
  ) {
    try {
      await navigator.share({
        files: [file],
        title: `Swarada Bill #${order.orderNumber}`,
        text: `Order Bill #${order.orderNumber} from Swarada Saree Center`,
      });
      return { mode: 'shared' };
    } catch (err) {
      if (err?.name === 'AbortError') return { mode: 'cancelled' };
    }
  }

  // Fallback: Download PNG cleanly
  const dlUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = dlUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);
  return { mode: 'downloaded' };
};
