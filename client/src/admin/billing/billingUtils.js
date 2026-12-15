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

  // 3. Extract state
  for (const st of INDIAN_STATES) {
    const stReg = new RegExp(`\\b${st.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (stReg.test(withoutPhones)) {
      result.shippingState = st === 'New Delhi' ? 'Delhi' : st;
      break;
    }
  }
  if (result.shippingState === 'Maharashtra') {
    for (const [abbr, full] of Object.entries(STATE_ABBR)) {
      if (new RegExp(`\\b${abbr}\\b`).test(withoutPhones)) {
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
