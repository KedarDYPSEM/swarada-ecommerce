import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageCircle,
  UserPlus,
  Upload,
  Smartphone,
  Search,
  ClipboardPaste,
  Plus,
  Trash2,
  Printer,
  FileText,
  Truck,
  CheckCircle2,
  Package,
  CreditCard,
  Image as ImageIcon,
  ExternalLink,
  X,
  Loader2,
  Sparkles,
  Camera,
  Share2,
  Calendar,
  Link2,
  Pencil,
  MapPin,
  ScanBarcode,
} from 'lucide-react';
import adminService from '../../services/adminService';
import { formatPrice, getProductCoverImage, DEFAULT_PRODUCT_IMAGE } from '../../lib/utils';
import { Button } from '../../components/ui/Button';
import {
  parseIndianAddressBlock,
  parseContactsFile,
  buildWhatsAppAppUrl,
  buildWhatsAppWebUrl,
  normalizeIndianPhone,
  parseWhatsAppMeta,
  serializeWhatsAppMeta,
  shareBillImageOrDownload,
  wrapAddressIntoLines,
  splitAddressForStorage,
  combineAddressLines,
  inferStateFromPincodePrefix,
} from './billingUtils';
import SwaradaShippingLabel, { printPrintableElement, resolveOrderItemImage } from '../components/SwaradaShippingLabel';
import SwaradaBillReceipt from '../components/SwaradaBillReceipt';
import BatchLabelPrintModal from '../components/BatchLabelPrintModal';
import LiveUpiPaymentsModal from '../components/LiveUpiPaymentsModal';

const PAYMENT_CHANNELS = [
  'UPI / GPay / PhonePe',
  'Bank Transfer (IMPS/NEFT)',
  'Cash',
  'Razorpay Link',
  'COD (Cash on Delivery)',
];

const createEmptyItem = (index = 1) => ({
  key: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  productId: null,
  variantId: null,
  erpProductId: null,
  erpVariantId: null,
  erpBarcode: '',
  erpSku: '',
  productName: '',
  productSku: `WA-${index}`,
  variantLabel: '',
  imageUrl: '',
  quantity: 1,
  unitPrice: '',
  uploading: false,
});

export const WhatsAppBilling = () => {
  // Contacts Directory State
  const [contacts, setContacts] = useState([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactQuery, setContactQuery] = useState('');
  const [showContactDropdown, setShowContactDropdown] = useState(false);
  const [contactNotice, setContactNotice] = useState(null);
  const [selectedContact, setSelectedContact] = useState(null);
  const vcfInputRef = useRef(null);
  const contactBoxRef = useRef(null);

  // Raw Address Paste Box
  const [rawAddressPaste, setRawAddressPaste] = useState('');
  const [parseFeedback, setParseFeedback] = useState('');

  // Customer & Shipping Address Form
  const [shippingName, setShippingName] = useState('');
  const [shippingPhone, setShippingPhone] = useState('');
  const [shippingPincode, setShippingPincode] = useState('');
  const [shippingCity, setShippingCity] = useState('');
  const [shippingState, setShippingState] = useState('Maharashtra');
  const [shippingAddress, setShippingAddress] = useState('');
  const [pincodeInfo, setPincodeInfo] = useState(null);
  const [saveContact, setSaveContact] = useState(true);
  const pincodeReqRef = useRef(0);
  const formTopRef = useRef(null);
  const contactsRef = useRef([]);
  const [editingOrder, setEditingOrder] = useState(null);
  const [savingCustomerOnly, setSavingCustomerOnly] = useState(false);

  useEffect(() => {
    contactsRef.current = contacts;
  }, [contacts]);

  // Catalog Search & Line Items (Storefront + Main POS ERP)
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [erpCatalogProducts, setErpCatalogProducts] = useState([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [showCatalogDropdown, setShowCatalogDropdown] = useState(false);
  const catalogBoxRef = useRef(null);
  const [items, setItems] = useState([createEmptyItem(1)]);
  const [deductStock, setDeductStock] = useState(true);

  // Pricing & Payment
  const [discountAmount, setDiscountAmount] = useState('0');
  const [shippingAmount, setShippingAmount] = useState('0');
  const [paymentChannel, setPaymentChannel] = useState(PAYMENT_CHANNELS[0]);
  const [paymentStatus, setPaymentStatus] = useState('PAID');
  const [utrNumber, setUtrNumber] = useState('');
  const [paymentScreenshotUrl, setPaymentScreenshotUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [notes, setNotes] = useState('');
  const proofInputRef = useRef(null);
  const proofCameraRef = useRef(null);

  // Submit & Created Order Preview / History / Batch Print
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [recentOrders, setRecentOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [dateFilter, setDateFilter] = useState(''); // '' | 'today' | 'yesterday' | 'custom'
  const [customDate, setCustomDate] = useState('');
  const [selectedOrderIds, setSelectedOrderIds] = useState([]);
  const [batchOrders, setBatchOrders] = useState([]);
  const [previewOrder, setPreviewOrder] = useState(null);
  const [previewTab, setPreviewTab] = useState('label'); // 'label' | 'bill'
  const [sharingImage, setSharingImage] = useState(false);

  const recordLabelPrint = async (orderIds = []) => {
    const cleanIds = (Array.isArray(orderIds) ? orderIds : [orderIds]).filter(Boolean);
    if (cleanIds.length === 0) return;
    try {
      const res = await adminService.markBillingLabelsPrinted(cleanIds);
      const stamped = res?.data || [];
      if (stamped.length === 0) return;
      const byId = new Map(stamped.map((x) => [x.id, x.labelPrintedAt]));
      const patchOrder = (o) => {
        if (!byId.has(o.id)) return o;
        const { meta, cleanNotes } = parseWhatsAppMeta(o.adminNotes);
        const nextMeta = { ...(meta || { source: 'WHATSAPP_BILLING' }), labelPrintedAt: byId.get(o.id) };
        return { ...o, adminNotes: serializeWhatsAppMeta(nextMeta, cleanNotes) };
      };
      setRecentOrders((prev) => prev.map(patchOrder));
      setPreviewOrder((prev) => (prev ? patchOrder(prev) : prev));
    } catch {}
  };

  const handleShareBillImage = async (ord) => {
    if (!ord) return;
    setSharingImage(true);
    try {
      await shareBillImageOrDownload(ord);
    } finally {
      setSharingImage(false);
    }
  };

  // Android Live UPI Listener Linking State
  const [upiModalOpen, setUpiModalOpen] = useState(false);
  const [upiTargetOrder, setUpiTargetOrder] = useState(null);
  const [linkedUpiEvent, setLinkedUpiEvent] = useState(null);
  const [unlinkedUpiCount, setUnlinkedUpiCount] = useState(0);

  const refreshUpiCount = async () => {
    try {
      const res = await adminService.getUpiEvents();
      const list = res?.data?.events || [];
      setUnlinkedUpiCount(list.filter((e) => e.status === 'UNLINKED').length);
    } catch {}
  };

  const fetchRecentOrders = async (filter = dateFilter, dateVal = customDate) => {
    setLoadingOrders(true);
    try {
      const params = { limit: 200 };
      if (filter === 'today' || filter === 'yesterday') params.dateFilter = filter;
      else if (filter === 'custom' && dateVal) params.date = dateVal;
      const ordersRes = await adminService.getWhatsAppOrders(params).catch(() => ({ data: [] }));
      setRecentOrders(ordersRes?.data || []);
      setSelectedOrderIds([]);
    } finally {
      setLoadingOrders(false);
    }
  };

  const loadInitialData = async () => {
    setContactsLoading(true);
    setLoadingOrders(true);
    try {
      const [contactsRes, productsRes, erpRes, ordersRes] = await Promise.all([
        adminService.getBillingContacts().catch(() => ({ data: [] })),
        adminService.getProducts({ limit: 100 }).catch(() => ({ data: [] })),
        adminService.getErpCatalog().catch(() => ({ data: [] })),
        adminService.getWhatsAppOrders({ limit: 200 }).catch(() => ({ data: [] })),
      ]);
      setContacts(contactsRes?.data || []);
      setCatalogProducts(productsRes?.data || []);
      setErpCatalogProducts(Array.isArray(erpRes?.data) ? erpRes.data : []);
      setRecentOrders(ordersRes?.data || []);
    } finally {
      setContactsLoading(false);
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    loadInitialData();
    refreshUpiCount();
    const timer = setInterval(refreshUpiCount, 15000);

    window.__onSwaradaAndroidContact = async (c) => {
      if (!c) return;
      const name = String(c.name || '').trim();
      const phone = normalizeIndianPhone(c.phone || '');
      if (phone.length >= 10) {
        const localMatch = contactsRef.current.find((x) => normalizeIndianPhone(x.phone) === phone);
        setShippingName(name || localMatch?.name || phone);
        setShippingPhone(phone);
        setContactQuery(`${name || localMatch?.name || phone} (${phone})`);
        setSelectedContact(localMatch || { name: name || phone, phone });

        if (localMatch?.lastAddress) {
          applySavedAddress(localMatch.lastAddress);
          setContactNotice({
            type: 'success',
            text: `Picked "${name || localMatch.name}" (${phone}) and loaded saved address.`,
            hasSavedAddress: true,
          });
        } else {
          setContactNotice({
            type: 'success',
            text: `Picked "${name || phone}" (${phone}) from phone contacts.`,
          });
        }

        try {
          const savedRes = await adminService.saveBillingContact({ name: name || phone, phone });
          const savedEntry = savedRes?.data;
          if (savedEntry?.lastAddress && !localMatch?.lastAddress) {
            applySavedAddress(savedEntry.lastAddress);
            setContactNotice({
              type: 'success',
              text: `Picked "${savedEntry.name || name || phone}" (${phone}) and fetched saved address.`,
              hasSavedAddress: true,
            });
          }
          adminService.getBillingContacts().then((r) => setContacts(r?.data || [])).catch(() => {});
        } catch {}
      }
    };

    window.__onSwaradaAndroidContactsBatch = async (jsonStr) => {
      try {
        const list = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
        if (!Array.isArray(list) || list.length === 0) {
          setContactNotice({ type: 'warn', text: 'No contacts found on phone.' });
          return;
        }
        const res = await adminService.importBillingContacts(list);
        const refreshed = await adminService.getBillingContacts();
        setContacts(refreshed?.data || []);
        setContactNotice({
          type: 'success',
          text: `Synced ${res?.data?.added ?? list.length} new contacts (${res?.data?.total ?? list.length} total searchable by name)!`,
        });
      } catch (err) {
        setContactNotice({
          type: 'warn',
          text: 'Failed to sync phone contacts: ' + (err?.message || 'Error'),
        });
      }
    };

    return () => {
      clearInterval(timer);
      delete window.__onSwaradaAndroidContact;
      delete window.__onSwaradaAndroidContactsBatch;
    };
  }, []);

  useEffect(() => {
    const handleOutside = (e) => {
      if (contactBoxRef.current && !contactBoxRef.current.contains(e.target)) {
        setShowContactDropdown(false);
      }
      if (catalogBoxRef.current && !catalogBoxRef.current.contains(e.target)) {
        setShowCatalogDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Filtered Contacts by Name, Phone, City, or Pincode
  const filteredContacts = useMemo(() => {
    const q = contactQuery.trim().toLowerCase();
    if (!q) return contacts.slice(0, 40);
    return contacts
      .filter(
        (c) =>
          (c.name || '').toLowerCase().includes(q) ||
          (c.phone || '').includes(q.replace(/\D/g, '') || q) ||
          (c.lastAddress?.shippingCity || '').toLowerCase().includes(q) ||
          (c.lastAddress?.shippingPincode || '').includes(q)
      )
      .slice(0, 40);
  }, [contacts, contactQuery]);

  // Filtered Storefront Products
  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return catalogProducts.filter((p) => p.isActive !== false).slice(0, 15);
    return catalogProducts
      .filter((p) => {
        if (p.isActive === false) return false;
        const matchProduct =
          (p.name || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q);
        const matchVariant = (p.variants || []).some(
          (v) =>
            (v.variantValue || '').toLowerCase().includes(q) ||
            (v.sku || '').toLowerCase().includes(q) ||
            (v.barcode || '').toLowerCase().includes(q)
        );
        return matchProduct || matchVariant;
      })
      .slice(0, 15);
  }, [catalogProducts, catalogSearch]);

  // Filtered POS ERP Products
  const filteredErpCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const list = !q
      ? erpCatalogProducts
      : erpCatalogProducts.filter(
          (it) =>
            (it.name || '').toLowerCase().includes(q) ||
            (it.variantName || '').toLowerCase().includes(q) ||
            (it.productCode || '').toLowerCase().includes(q) ||
            (it.sku || '').toLowerCase().includes(q) ||
            (it.barcode || '').toLowerCase().includes(q) ||
            (it.categoryName || '').toLowerCase().includes(q)
        );
    return list.slice(0, 20);
  }, [erpCatalogProducts, catalogSearch]);

  const handleSelectContact = (c) => {
    setSelectedContact(c);
    setContactQuery(`${c.name} (${c.phone})`);
    setShippingName(c.lastAddress?.shippingName || c.name || '');
    setShippingPhone(c.phone || '');
    setShowContactDropdown(false);
    if (c.lastAddress) {
      applySavedAddress(c.lastAddress);
      setContactNotice({
        type: 'success',
        text: `Loaded saved details & address for ${c.name} (${c.phone}).`,
        hasSavedAddress: true,
      });
    } else {
      setContactNotice({
        type: 'info',
        text: `Selected ${c.name} (${c.phone}). Enter or paste address below — it will be saved for next time.`,
      });
    }
  };

  const applySavedAddress = (addr) => {
    if (!addr) return;
    setShippingName(addr.shippingName || shippingName);
    setShippingPhone(addr.shippingPhone || shippingPhone);
    setShippingAddress(combineAddressLines(addr, 42).join('\n'));
    setShippingCity(addr.shippingCity || '');
    setShippingState(addr.shippingState || 'Maharashtra');
    setShippingPincode(addr.shippingPincode || '');
    if (addr.shippingPincode) {
      resolveDistrictAndStateByPincode(addr.shippingPincode, !addr.shippingCity);
    }
  };

  const handleSaveCustomerOnly = async () => {
    const cleanPhone = normalizeIndianPhone(shippingPhone);
    if (!shippingName.trim() || cleanPhone.length < 10) {
      setContactNotice({
        type: 'warn',
        text: 'Enter Customer Name and 10-digit Phone Number first to save.',
      });
      return;
    }
    setSavingCustomerOnly(true);
    try {
      const formatted = wrapAddressIntoLines(shippingAddress, 42).join('\n');
      const { shippingAddressLine1, shippingAddressLine2 } = splitAddressForStorage(formatted);
      const hasAddr = Boolean(shippingAddressLine1 || shippingCity.trim() || shippingPincode.trim());
      await adminService.saveBillingContact({
        name: shippingName.trim(),
        phone: cleanPhone,
        lastAddress: hasAddr
          ? {
              shippingName: shippingName.trim(),
              shippingPhone: cleanPhone,
              shippingAddressLine1,
              shippingAddressLine2,
              shippingLandmark: '',
              shippingCity: shippingCity.trim(),
              shippingState: shippingState.trim() || 'Maharashtra',
              shippingPincode: String(shippingPincode || '').replace(/\D/g, '').slice(0, 6),
            }
          : null,
      });
      const refreshed = await adminService.getBillingContacts();
      setContacts(refreshed?.data || []);
      setContactNotice({
        type: 'success',
        text: `Saved "${shippingName.trim()}" (${cleanPhone})${hasAddr ? ' with address' : ''} for next time!`,
      });
    } catch (err) {
      setContactNotice({
        type: 'warn',
        text: err.response?.data?.message || 'Failed to save customer details.',
      });
    } finally {
      setSavingCustomerOnly(false);
    }
  };

  // Native Android App Bridge OR Browser Contact Picker API
  const isAndroidBridge =
    typeof window !== 'undefined' && Boolean(window.SwaradaAndroid?.isAndroidApp?.());

  const hasNativeContactPicker =
    isAndroidBridge ||
    (typeof navigator !== 'undefined' &&
      'contacts' in navigator &&
      typeof navigator.contacts?.select === 'function');

  const handlePickNativePhoneContact = async () => {
    if (isAndroidBridge && window.SwaradaAndroid?.pickPhoneContact) {
      window.SwaradaAndroid.pickPhoneContact();
      return;
    }

    if (!hasNativeContactPicker) {
      const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
      setContactNotice({
        type: 'warn',
        text: isIOS
          ? 'On iPhone, Apple disables Contact Picker by default. You can either: (1) Export contacts in iPhone Contacts app (Lists -> Hold "All Contacts" -> Export -> Save to Files) and tap "Import Contacts (.vcf / .csv)" once, OR (2) Enable it in iPhone Settings -> Safari -> Advanced -> Feature Flags -> Contact Picker API.'
          : 'This browser / Home-Screen shortcut does not allow live contact reading directly (supported only on Android Google Chrome). Export a .vcf file from your Phone Contacts once and click "Import Contacts (.vcf / .csv)" to load all contacts!',
      });
      return;
    }

    try {
      const supportedProps =
        typeof navigator.contacts.getProperties === 'function'
          ? await navigator.contacts.getProperties()
          : ['name', 'tel'];
      const propsToAsk = ['name', 'tel'].filter((p) => supportedProps.includes(p));
      if (!propsToAsk.includes('tel')) propsToAsk.push('tel');

      const selected = await navigator.contacts.select(propsToAsk, { multiple: true });
      if (!selected || selected.length === 0) return;

      const normalizedList = [];
      for (const item of selected) {
        const name = item.name?.[0] || '';
        const tels = Array.isArray(item.tel) ? item.tel : [];
        for (const t of tels) {
          const phone = normalizeIndianPhone(t);
          if (phone.length >= 10) {
            normalizedList.push({ name: name || phone, phone });
          }
        }
      }

      if (normalizedList.length === 0) {
        setContactNotice({
          type: 'warn',
          text: 'The selected contact did not contain a valid 10-digit mobile number.',
        });
        return;
      }

      const first = normalizedList[0];
      const existingMatch = contactsRef.current.find(
        (x) => normalizeIndianPhone(x.phone) === first.phone
      );
      setShippingName(first.name || existingMatch?.name || first.phone);
      setShippingPhone(first.phone);
      setContactQuery(`${first.name || existingMatch?.name || first.phone} (${first.phone})`);
      setSelectedContact(existingMatch || first);

      if (normalizedList.length > 1) {
        await adminService.importBillingContacts(normalizedList).catch(() => {});
        if (existingMatch?.lastAddress) {
          applySavedAddress(existingMatch.lastAddress);
        }
        setContactNotice({
          type: 'success',
          text: `Imported ${normalizedList.length} phone contacts and selected "${first.name}" (${first.phone})${existingMatch?.lastAddress ? ' with saved address' : ''}.`,
          hasSavedAddress: Boolean(existingMatch?.lastAddress),
        });
      } else {
        const savedRes = await adminService.saveBillingContact(first).catch(() => null);
        const savedAddr = savedRes?.data?.lastAddress || existingMatch?.lastAddress;
        if (savedAddr) applySavedAddress(savedAddr);
        setContactNotice({
          type: 'success',
          text: `Picked "${first.name}" (${first.phone})${savedAddr ? ' and loaded saved address' : ' from phone contacts'}.`,
          hasSavedAddress: Boolean(savedAddr),
        });
      }
      adminService.getBillingContacts().then((r) => setContacts(r?.data || [])).catch(() => {});
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setContactNotice({
          type: 'warn',
          text: `Could not open Phone Contacts (${err?.name || 'Blocked'}: ${err?.message || 'Ensure Chrome has Contacts permission in Android Settings, or use Import Contacts (.vcf / .csv)'}).`,
        });
      }
    }
  };

  // Import .vcf or Google Contacts .csv
  const handleContactsFileImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseContactsFile(text, file.name);
      if (parsed.length === 0) {
        setContactNotice({
          type: 'warn',
          text: 'No valid contacts with 10-digit phone numbers were found in that file.',
        });
        return;
      }
      const res = await adminService.importBillingContacts(parsed);
      const refreshed = await adminService.getBillingContacts();
      setContacts(refreshed?.data || []);
      if (parsed.length === 1) {
        const single = parsed[0];
        setShippingName(single.name || '');
        setShippingPhone(single.phone || '');
        setContactQuery(`${single.name} (${single.phone})`);
        setSelectedContact(single);
        setContactNotice({
          type: 'success',
          text: `Imported and selected "${single.name}" (${single.phone}).`,
        });
      } else {
        setContactNotice({
          type: 'success',
          text: `Imported ${res?.data?.added ?? parsed.length} new contacts (${res?.data?.total ?? parsed.length} total searchable by name).`,
        });
      }
    } catch (err) {
      setContactNotice({
        type: 'warn',
        text: err.response?.data?.message || 'Failed to import contacts file.',
      });
    } finally {
      if (vcfInputRef.current) vcfInputRef.current.value = '';
    }
  };

  const resolveDistrictAndStateByPincode = async (rawPin, overwriteCity = true) => {
    const cleanPin = String(rawPin || '').replace(/\D/g, '').slice(0, 6);
    if (!/^[1-9]\d{5}$/.test(cleanPin)) {
      setPincodeInfo(null);
      return;
    }

    const prefixState = inferStateFromPincodePrefix(cleanPin);
    if (prefixState) setShippingState(prefixState);

    const reqId = ++pincodeReqRef.current;
    setPincodeInfo({ loading: true, pincode: cleanPin });
    try {
      const res = await adminService.lookupBillingPincode(cleanPin);
      if (pincodeReqRef.current !== reqId) return;
      const info = res?.data;
      if (info) {
        if (info.state) setShippingState(info.state);
        if (info.district && overwriteCity) setShippingCity(info.district);
        setPincodeInfo({ ...info, loading: false });
      } else {
        setPincodeInfo(null);
      }
    } catch {
      if (pincodeReqRef.current === reqId) setPincodeInfo(null);
    }
  };

  // Parse pasted raw WhatsApp address
  const handleExtractAddress = (textToParse = rawAddressPaste) => {
    const parsed = parseIndianAddressBlock(textToParse);
    if (parsed.shippingName) setShippingName(parsed.shippingName);
    if (parsed.shippingPhone) setShippingPhone(parsed.shippingPhone);
    if (parsed.shippingPincode) setShippingPincode(parsed.shippingPincode);
    if (parsed.shippingCity) setShippingCity(parsed.shippingCity);
    if (parsed.shippingState) setShippingState(parsed.shippingState);
    if (parsed.shippingAddress) setShippingAddress(parsed.shippingAddress);

    if (parsed.shippingPincode) {
      resolveDistrictAndStateByPincode(parsed.shippingPincode, !parsed.shippingCity);
    }

    const foundParts = [];
    if (parsed.shippingName) foundParts.push('Name');
    if (parsed.shippingPhone) foundParts.push('Phone');
    if (parsed.shippingPincode) foundParts.push('Pincode');
    if (parsed.shippingCity) foundParts.push('City/District');
    if (parsed.shippingAddress) foundParts.push('Address');
    setParseFeedback(
      foundParts.length > 0
        ? `Extracted: ${foundParts.join(', ')} (WhatsApp dates/chat names stripped) — verify fields below.`
        : 'Could not auto-detect fields cleanly; please adjust fields below.'
    );
  };

  // Upload image helper (file input or Ctrl+V pasted screenshot)
  const uploadFileAndGetUrl = async (file) => {
    const res = await adminService.uploadImage(file);
    if (res?.data?.url) {
      return res.data.url.replace(/^https?:\/\/[^/]+(\/uploads\/)/i, '$1');
    }
    throw new Error('Upload response missing URL');
  };

  const handleItemPhotoUpload = async (itemKey, file) => {
    if (!file) return;
    setItems((prev) => prev.map((it) => (it.key === itemKey ? { ...it, uploading: true } : it)));
    try {
      const url = await uploadFileAndGetUrl(file);
      setItems((prev) => prev.map((it) => (it.key === itemKey ? { ...it, imageUrl: url, uploading: false } : it)));
    } catch {
      setItems((prev) => prev.map((it) => (it.key === itemKey ? { ...it, uploading: false } : it)));
      setFormError('Failed to upload item photo. Please try again.');
    }
  };

  const handleItemPaste = (itemKey, e) => {
    const clipItems = e.clipboardData?.items;
    if (!clipItems) return;
    for (const ci of clipItems) {
      if (ci.type && ci.type.startsWith('image/')) {
        const file = ci.getAsFile();
        if (file) {
          e.preventDefault();
          handleItemPhotoUpload(itemKey, file);
          break;
        }
      }
    }
  };

  const handleProofUpload = async (file) => {
    if (!file) return;
    setUploadingProof(true);
    try {
      const url = await uploadFileAndGetUrl(file);
      setPaymentScreenshotUrl(url);
    } catch {
      setFormError('Failed to upload payment transaction screenshot.');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleProofPaste = (e) => {
    const clipItems = e.clipboardData?.items;
    if (!clipItems) return;
    for (const ci of clipItems) {
      if (ci.type && ci.type.startsWith('image/')) {
        const file = ci.getAsFile();
        if (file) {
          e.preventDefault();
          handleProofUpload(file);
          break;
        }
      }
    }
  };

  const handleAddCatalogProduct = (product, variant = null) => {
    const imgUrl = variant?.imageUrl || getProductCoverImage(product, '');
    const basePrice = parseFloat(product.sellingPrice) || 0;
    const adj = parseFloat(variant?.priceAdjustment) || 0;
    const unitPrice = Math.max(0, basePrice + adj);

    const newItem = {
      key: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      productId: product.id,
      variantId: variant?.id || null,
      erpProductId: variant?.erpProductId || product.erpProductId || null,
      erpVariantId: variant?.erpVariantId || product.erpVariantId || null,
      erpBarcode: variant?.barcode || product.barcode || '',
      erpSku: variant?.sku || product.sku || '',
      productName: product.name,
      productSku: product.sku || variant?.sku || '',
      variantLabel: variant?.variantValue || '',
      imageUrl: imgUrl,
      quantity: 1,
      unitPrice: String(unitPrice),
      uploading: false,
    };

    setItems((prev) => {
      // Replace single pristine blank row if untouched
      if (prev.length === 1 && !prev[0].productName && !prev[0].unitPrice && !prev[0].imageUrl) {
        return [newItem];
      }
      return [...prev, newItem];
    });
    setCatalogSearch('');
    setShowCatalogDropdown(false);
  };

  const handleAddErpProduct = (erpItem) => {
    // Check if this ERP item is already linked to a storefront product (to reuse its cover image & productId)
    const linkedStorefront = catalogProducts.find(
      (p) =>
        (erpItem.erpVariantId && p.erpVariantId === erpItem.erpVariantId) ||
        (erpItem.barcode && p.barcode === erpItem.barcode) ||
        (erpItem.productCode && p.sku === erpItem.productCode) ||
        (p.variants || []).some(
          (v) =>
            (erpItem.erpVariantId && v.erpVariantId === erpItem.erpVariantId) ||
            (erpItem.barcode && v.barcode === erpItem.barcode)
        )
    );
    const linkedVariant = linkedStorefront?.variants?.find(
      (v) =>
        (erpItem.erpVariantId && v.erpVariantId === erpItem.erpVariantId) ||
        (erpItem.barcode && v.barcode === erpItem.barcode)
    );
    const imgUrl = linkedVariant?.imageUrl || (linkedStorefront ? getProductCoverImage(linkedStorefront, '') : '');
    const cleanVarName =
      erpItem.variantName &&
      erpItem.variantName !== 'Standard' &&
      erpItem.variantName.toLowerCase() !== (erpItem.name || '').toLowerCase()
        ? erpItem.variantName
        : '';

    const newItem = {
      key: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      productId: linkedStorefront?.id || null,
      variantId: linkedVariant?.id || null,
      erpProductId: erpItem.erpProductId || null,
      erpVariantId: erpItem.erpVariantId || null,
      erpBarcode: erpItem.barcode || '',
      erpSku: erpItem.sku || '',
      productName: erpItem.name,
      productSku: (erpItem.productCode || erpItem.sku || '').toUpperCase(),
      variantLabel: linkedVariant?.variantValue || cleanVarName,
      imageUrl: imgUrl,
      quantity: 1,
      unitPrice: String(erpItem.sellingPrice ?? 0),
      uploading: false,
    };

    setItems((prev) => {
      if (prev.length === 1 && !prev[0].productName && !prev[0].unitPrice && !prev[0].imageUrl) {
        return [newItem];
      }
      return [...prev, newItem];
    });
    setCatalogSearch('');
    setShowCatalogDropdown(false);
  };

  const updateItemField = (key, field, value) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, [field]: value } : it)));
  };

  const removeItem = (key) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.key !== key) : prev));
  };

  // Calculations
  const subtotal = items.reduce((sum, it) => {
    const qty = Math.max(1, parseInt(it.quantity, 10) || 1);
    const price = parseFloat(it.unitPrice) || 0;
    return sum + qty * price;
  }, 0);
  const discNum = Math.max(0, parseFloat(discountAmount) || 0);
  const shipNum = Math.max(0, parseFloat(shippingAmount) || 0);
  const grandTotal = Math.max(0, subtotal - discNum + shipNum);

  const handlePaymentChannelChange = (ch) => {
    setPaymentChannel(ch);
    if (/cod/i.test(ch)) {
      setPaymentStatus('PENDING');
    } else {
      setPaymentStatus('PAID');
    }
  };

  const handleResetForm = () => {
    setEditingOrder(null);
    setRawAddressPaste('');
    setParseFeedback('');
    setShippingName('');
    setShippingPhone('');
    setShippingPincode('');
    setShippingCity('');
    setShippingState('Maharashtra');
    setShippingAddress('');
    setPincodeInfo(null);
    setSelectedContact(null);
    setContactQuery('');
    setItems([createEmptyItem(1)]);
    setDiscountAmount('0');
    setShippingAmount('0');
    setPaymentChannel(PAYMENT_CHANNELS[0]);
    setPaymentStatus('PAID');
    setUtrNumber('');
    setPaymentScreenshotUrl('');
    setLinkedUpiEvent(null);
    setNotes('');
    setFormError('');
  };

  const handleStartEditOrder = (ord) => {
    if (!ord) return;
    const { meta, cleanNotes } = parseWhatsAppMeta(ord.adminNotes);
    const cleanedNoteText = cleanNotes
      .replace(/^WhatsApp Billing Order(?:\s*\|\s*)?/i, '')
      .split('|')
      .map((s) => s.trim())
      .filter((s) => /^Note:/i.test(s))
      .map((s) => s.replace(/^Note:\s*/i, '').trim())
      .join(' | ');

    setEditingOrder(ord);
    setRawAddressPaste('');
    setParseFeedback('');
    setShippingName(ord.shippingName || '');
    setShippingPhone(normalizeIndianPhone(ord.shippingPhone || ''));
    setShippingAddress(combineAddressLines(ord, 44).join('\n'));
    setShippingCity(ord.shippingCity || '');
    setShippingState(ord.shippingState || 'Maharashtra');
    setShippingPincode(ord.shippingPincode || '');
    setPincodeInfo(null);

    const mappedItems = (ord.items || []).map((it, idx) => {
      const metaImg = meta?.itemImages?.[idx];
      const variantLabel = metaImg?.variantLabel || it.variant?.variantValue || '';
      let pName = it.productName || '';
      if (variantLabel && pName.endsWith(` (${variantLabel})`)) {
        pName = pName.slice(0, pName.length - ` (${variantLabel})`.length).trim();
      }
      const isCustom = !it.productId || it.product?.slug === 'swarada-whatsapp-custom-item';
      const metaErp = meta?.erpItems?.[idx];
      return {
        key: `edit_${it.id || idx}_${Date.now()}`,
        productId: isCustom ? null : it.productId,
        variantId: it.variantId || null,
        erpProductId: metaErp?.erpProductId || it.variant?.erpProductId || it.product?.erpProductId || null,
        erpVariantId: metaErp?.erpVariantId || it.variant?.erpVariantId || it.product?.erpVariantId || null,
        erpBarcode: metaErp?.barcode || it.variant?.barcode || it.product?.barcode || '',
        erpSku: metaErp?.sku || it.variant?.sku || it.product?.sku || '',
        productName: pName,
        productSku: it.productSku || `WA-${idx + 1}`,
        variantLabel,
        imageUrl: resolveOrderItemImage(it, idx, meta),
        quantity: it.quantity || 1,
        unitPrice: String(Number(it.unitPrice ?? 0)),
        uploading: false,
      };
    });
    setItems(mappedItems.length > 0 ? mappedItems : [createEmptyItem(1)]);

    setDiscountAmount(String(Number(ord.discountAmount || 0)));
    setShippingAmount(String(Number(ord.shippingAmount || 0)));
    setPaymentChannel(meta?.paymentChannel || (ord.paymentMethod === 'COD' ? PAYMENT_CHANNELS[4] : PAYMENT_CHANNELS[0]));
    setPaymentStatus(ord.paymentStatus || 'PAID');
    setUtrNumber(meta?.utrNumber || '');
    setPaymentScreenshotUrl(meta?.paymentScreenshotUrl || '');
    setNotes(
      cleanedNoteText ||
        (ord.notes && ord.notes !== 'Booked via WhatsApp Admin Billing' ? ord.notes : '')
    );
    setLinkedUpiEvent(null);
    setFormError('');
    setPreviewOrder(null);

    setTimeout(() => {
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const handleSubmitOrder = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!shippingName.trim()) return setFormError('Please enter customer name.');
    const cleanPhone = normalizeIndianPhone(shippingPhone);
    if (!cleanPhone || cleanPhone.length < 10) {
      return setFormError('Please enter a valid 10-digit mobile number.');
    }
    const formattedAddress = wrapAddressIntoLines(shippingAddress, 42).join('\n');
    if (!formattedAddress.trim()) return setFormError('Please enter shipping street address.');
    if (!shippingCity.trim()) return setFormError('Please enter city / district.');
    const cleanPin = String(shippingPincode || '').replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(cleanPin)) return setFormError('Please enter a valid 6-digit pincode.');

    const validItems = items.filter((it) => it.productName.trim() || parseFloat(it.unitPrice) > 0 || it.imageUrl);
    if (validItems.length === 0) {
      return setFormError('Please add at least one product with name and price.');
    }
    for (let i = 0; i < validItems.length; i++) {
      if (!validItems[i].productName.trim()) {
        return setFormError(`Please enter a product name for item #${i + 1}.`);
      }
      if (validItems[i].unitPrice === '' || parseFloat(validItems[i].unitPrice) < 0) {
        return setFormError(`Please enter a valid price for "${validItems[i].productName}".`);
      }
    }

    const { shippingAddressLine1, shippingAddressLine2 } = splitAddressForStorage(formattedAddress);

    const payload = {
      shippingName: shippingName.trim(),
      shippingPhone: cleanPhone,
      shippingAddressLine1,
      shippingAddressLine2,
      shippingLandmark: '',
      shippingCity: shippingCity.trim(),
      shippingState: shippingState.trim() || 'Maharashtra',
      shippingPincode: cleanPin,
      items: validItems.map((it) => ({
        productId: it.productId,
        variantId: it.variantId,
        erpProductId: it.erpProductId || null,
        erpVariantId: it.erpVariantId || null,
        barcode: it.erpBarcode || null,
        erpSku: it.erpSku || null,
        productName: it.productName.trim(),
        productSku: it.productSku.trim(),
        variantLabel: it.variantLabel.trim(),
        imageUrl: it.imageUrl,
        quantity: Math.max(1, parseInt(it.quantity, 10) || 1),
        unitPrice: parseFloat(it.unitPrice) || 0,
      })),
      discountAmount: discNum,
      shippingAmount: shipNum,
      paymentChannel,
      paymentStatus,
      utrNumber: utrNumber.trim(),
      paymentScreenshotUrl,
      linkedUpiEventId: linkedUpiEvent?.id || '',
      notes: notes.trim(),
      deductStock,
      saveContact,
    };

    setSubmitting(true);
    try {
      if (editingOrder?.id) {
        const res = await adminService.updateWhatsAppOrder(editingOrder.id, payload);
        const updated = res?.data;
        if (updated) {
          setRecentOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
          setPreviewOrder(updated);
          setPreviewTab('label');
          handleResetForm();
          adminService.getBillingContacts().then((r) => setContacts(r?.data || [])).catch(() => {});
          refreshUpiCount();
        }
      } else {
        const res = await adminService.createWhatsAppOrder(payload);
        const created = res?.data;
        if (created) {
          setRecentOrders((prev) => [created, ...prev]);
          setPreviewOrder(created);
          setPreviewTab('label');
          handleResetForm();
          adminService.getBillingContacts().then((r) => setContacts(r?.data || [])).catch(() => {});
          refreshUpiCount();
        }
      }
    } catch (err) {
      setFormError(
        err.response?.data?.message ||
          (editingOrder ? 'Failed to update WhatsApp billing order.' : 'Failed to create WhatsApp billing order.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const activePhoneForChat = normalizeIndianPhone(shippingPhone || selectedContact?.phone || '');
  const whatsAppAppUrl = buildWhatsAppAppUrl(activePhoneForChat);
  const whatsAppWebUrl = buildWhatsAppWebUrl(activePhoneForChat);

  const openWhatsAppApp = (phoneToOpen = activePhoneForChat) => {
    if (isAndroidBridge && window.SwaradaAndroid?.openWhatsApp) {
      window.SwaradaAndroid.openWhatsApp(phoneToOpen || '', '');
      return;
    }
    const appUri = buildWhatsAppAppUrl(phoneToOpen);
    window.location.href = appUri;
  };

  return (
    <div className="space-y-4 sm:space-y-6 max-w-6xl w-full min-w-0 overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="text-xs font-semibold tracking-widest uppercase text-[#C5A05A]">
            Admin-Only WhatsApp Desk
          </span>
          <h1 className="text-xl sm:text-2xl font-heading font-bold text-[#292323]">
            WhatsApp Custom Billing & Shipping Label
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Select phone contact, open WhatsApp chat to copy product photo & address, create bill, print label & track dispatch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setUpiTargetOrder(null);
              setUpiModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#641B32] bg-white hover:bg-[#641B32]/5 rounded text-xs font-bold text-[#641B32] cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
            <span>Live UPI Payments</span>
            {unlinkedUpiCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold">
                {unlinkedUpiCount}
              </span>
            )}
          </button>
          <Link
            to="/admin/dispatch"
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-neutral-300 bg-white hover:bg-neutral-50 rounded text-xs font-semibold text-neutral-700"
          >
            <ScanBarcode className="w-4 h-4 text-[#641B32]" />
            <span>Dispatch Center</span>
          </Link>
          <Link
            to="/admin/orders?status=CONFIRMED"
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-neutral-300 bg-white hover:bg-neutral-50 rounded text-xs font-semibold text-neutral-700"
          >
            <Truck className="w-4 h-4 text-[#641B32]" />
            <span>Orders to Ship</span>
          </Link>
          <button
            type="button"
            onClick={() => openWhatsAppApp('')}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#25D366] hover:bg-[#1EB956] text-white rounded text-xs font-bold shadow-xs cursor-pointer"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Open WhatsApp App</span>
          </button>
          <a
            href={whatsAppWebUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-2 border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-600 rounded text-[11px] font-medium"
            title="Fallback: open WhatsApp Web in browser"
          >
            <span>Web</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      <div ref={formTopRef} />

      {editingOrder && (
        <div className="bg-amber-50 border-2 border-amber-400 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-950 font-semibold">
            <Pencil className="w-4 h-4 text-[#641B32]" />
            <span>
              Editing Created Order <span className="font-mono font-extrabold text-[#641B32]">#{editingOrder.orderNumber}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={handleResetForm}
            className="px-3 py-1 rounded bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-bold cursor-pointer"
          >
            Cancel Edit
          </button>
        </div>
      )}

      <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 min-w-0">
        {/* Left 7 Cols: Contact Picker + Address Paste + Product Photos */}
        <div className="lg:col-span-7 space-y-4 sm:space-y-5 min-w-0">
          {/* 1. Phone Contacts & Open WhatsApp Chat */}
          <div className="bg-white rounded-lg border border-neutral-200 shadow-xs p-3.5 sm:p-5 space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#641B32]" />
                <h2 className="text-sm font-bold text-[#292323]">
                  1. Choose Customer from Phone Contacts
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePickNativePhoneContact}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-semibold cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5 text-[#C5A05A]" />
                  <span>Pick Phone Contact</span>
                </button>

                {isAndroidBridge && (
                  <button
                    type="button"
                    onClick={() => window.SwaradaAndroid?.importAllPhoneContacts?.()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#641B32] hover:bg-[#7B1E35] text-white text-[11px] font-semibold cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Sync Phone Contacts</span>
                  </button>
                )}

                <input
                  ref={vcfInputRef}
                  type="file"
                  accept=".vcf,.csv,text/vcard,text/x-vcard,text/csv"
                  onChange={handleContactsFileImport}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => vcfInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-700 text-[11px] font-semibold cursor-pointer"
                  title="Export your phone contacts (.vcf or Google Contacts .csv) and import once"
                >
                  <Upload className="w-3.5 h-3.5 text-[#641B32]" />
                  <span>Import Contacts (.vcf / .csv)</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center min-w-0">
              <div ref={contactBoxRef} className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={contactQuery}
                  onFocus={() => setShowContactDropdown(true)}
                  onChange={(e) => {
                    setContactQuery(e.target.value);
                    setShowContactDropdown(true);
                  }}
                  placeholder={
                    contactsLoading
                      ? 'Loading contacts...'
                      : `Search ${contacts.length} contacts by phone contact name or number...`
                  }
                  className="w-full pl-9 pr-8 py-2 border border-neutral-300 rounded text-xs focus:outline-none focus:border-[#641B32]"
                />
                {contactQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setContactQuery('');
                      setSelectedContact(null);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                {showContactDropdown && (
                  <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-neutral-200 rounded-md shadow-lg max-h-60 overflow-y-auto divide-y divide-neutral-100">
                    {filteredContacts.length === 0 ? (
                      <div className="p-3 text-xs text-neutral-500 text-center">
                        No matching contact found. Import a `.vcf`/`.csv` file or type details below.
                      </div>
                    ) : (
                      filteredContacts.map((c) => (
                        <button
                          key={`${c.id}-${c.phone}`}
                          type="button"
                          onClick={() => handleSelectContact(c)}
                          className="w-full px-3 py-2 text-left hover:bg-amber-50/60 flex items-center justify-between gap-2 text-xs cursor-pointer"
                        >
                          <div>
                            <div className="font-bold text-neutral-900">{c.name}</div>
                            <div className="text-[11px] font-mono text-neutral-500">
                              {c.phone}
                              {c.lastAddress?.shippingCity ? (
                                <span className="font-sans text-neutral-600">
                                  {' '}• {c.lastAddress.shippingCity}
                                  {c.lastAddress.shippingPincode ? ` (${c.lastAddress.shippingPincode})` : ''}
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {c.lastAddress && (
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                Saved Address
                              </span>
                            )}
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600">
                              {c.source === 'PHONE_CONTACT'
                                ? 'Phone Contact'
                                : c.source === 'ORDER_HISTORY'
                                ? 'Past Order'
                                : 'Customer'}
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => openWhatsAppApp(activePhoneForChat)}
                className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded text-xs font-bold shadow-xs transition-colors shrink-0 cursor-pointer ${
                  activePhoneForChat.length >= 10
                    ? 'bg-[#25D366] hover:bg-[#1EB956] text-white'
                    : 'bg-neutral-200 text-neutral-700 hover:bg-neutral-300'
                }`}
              >
                <MessageCircle className="w-4 h-4" />
                <span>
                  {activePhoneForChat.length >= 10
                    ? `Open WhatsApp App (${activePhoneForChat})`
                    : 'Open WhatsApp App'}
                </span>
              </button>
            </div>

            {contactNotice && (
              <div
                className={`p-2.5 rounded border text-xs flex flex-wrap items-center justify-between gap-2 ${
                  contactNotice.type === 'warn'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : contactNotice.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-neutral-50 border-neutral-200 text-neutral-700'
                }`}
              >
                <span>{contactNotice.text}</span>
                {contactNotice.hasSavedAddress && (
                  <button
                    type="button"
                    onClick={() => {
                      setShippingAddress('');
                      setShippingCity('');
                      setShippingPincode('');
                      setPincodeInfo(null);
                      setContactNotice((prev) =>
                        prev ? { ...prev, hasSavedAddress: false, text: 'Cleared loaded address — enter new address below.' } : prev
                      );
                    }}
                    className="px-2 py-0.5 rounded border border-emerald-300 bg-white text-emerald-900 text-[10px] font-semibold hover:bg-emerald-100 cursor-pointer"
                  >
                    Use Different Address
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 2. Paste Address & Auto-Extract */}
          <div className="bg-white rounded-lg border border-neutral-200 shadow-xs p-3.5 sm:p-5 space-y-4 min-w-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ClipboardPaste className="w-4 h-4 text-[#641B32]" />
                <h2 className="text-sm font-bold text-[#292323]">
                  2. Paste Address (Name, Phone, Pincode, Address)
                </h2>
              </div>
              {rawAddressPaste && (
                <button
                  type="button"
                  onClick={() => handleExtractAddress(rawAddressPaste)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#641B32] text-white text-[11px] font-semibold hover:bg-[#7B1E35] cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Auto-Fill Fields</span>
                </button>
              )}
            </div>

            <div>
              <textarea
                rows={3}
                value={rawAddressPaste}
                onChange={(e) => setRawAddressPaste(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text');
                  if (pasted) {
                    setTimeout(() => handleExtractAddress(pasted), 20);
                  }
                }}
                placeholder={`Paste WhatsApp address here...\nExample:\nPriya Deshmukh\nFlat 204, Sai Residency, Rajarampuri 4th Lane\nKolhapur, Maharashtra - 416008\nMobile: 9876543210`}
                className="w-full p-3 border border-dashed border-[#641B32]/40 bg-[#FAF7F2] rounded text-xs focus:outline-none focus:border-[#641B32]"
              />
              {parseFeedback && (
                <p className="text-[11px] text-emerald-700 font-medium mt-1">{parseFeedback}</p>
              )}
            </div>

            {/* Editable Parsed Address Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Customer Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={shippingName}
                  onChange={(e) => setShippingName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full px-3 py-2 border border-neutral-300 rounded focus:outline-none focus:border-[#641B32]"
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Phone Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={shippingPhone}
                  onChange={(e) => setShippingPhone(e.target.value)}
                  onBlur={() => {
                    const norm = normalizeIndianPhone(shippingPhone);
                    if (norm) {
                      setShippingPhone(norm);
                      if (norm.length === 10 && !shippingAddress.trim() && !editingOrder) {
                        const match = contactsRef.current.find(
                          (x) => normalizeIndianPhone(x.phone) === norm && x.lastAddress
                        );
                        if (match) {
                          handleSelectContact(match);
                        }
                      }
                    }
                  }}
                  placeholder="10-digit mobile or +91 ..."
                  className="w-full px-3 py-2 border border-neutral-300 rounded font-mono focus:outline-none focus:border-[#641B32]"
                />
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-neutral-700">
                    Address (Auto Lines) <span className="text-rose-500">*</span>
                  </label>
                  {shippingAddress.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShippingAddress(wrapAddressIntoLines(shippingAddress, 40).join('\n'))}
                      className="text-[10px] font-semibold text-[#641B32] hover:underline cursor-pointer"
                    >
                      Format into Lines
                    </button>
                  )}
                </div>
                <textarea
                  rows={3}
                  required
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData?.getData('text');
                    if (pasted && !pasted.includes('\n') && pasted.trim().length > 42) {
                      e.preventDefault();
                      const formatted = wrapAddressIntoLines(pasted, 40).join('\n');
                      setShippingAddress((prev) => (prev.trim() ? `${prev.trim()}\n${formatted}` : formatted));
                    }
                  }}
                  placeholder="House / Flat / Building / Street / Colony (long lines convert automatically into label lines)"
                  className="w-full px-3 py-2 border border-neutral-300 rounded focus:outline-none focus:border-[#641B32] leading-snug"
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  City / District <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={shippingCity}
                  onChange={(e) => setShippingCity(e.target.value)}
                  placeholder="e.g. Kolhapur, Pune"
                  className="w-full px-3 py-2 border border-neutral-300 rounded focus:outline-none focus:border-[#641B32]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">State</label>
                  <input
                    type="text"
                    value={shippingState}
                    onChange={(e) => setShippingState(e.target.value)}
                    placeholder="Maharashtra"
                    className="w-full px-2.5 py-2 border border-neutral-300 rounded focus:outline-none focus:border-[#641B32]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Pincode <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    value={shippingPincode}
                    onChange={(e) => {
                      const cleanPin = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setShippingPincode(cleanPin);
                      if (cleanPin.length === 6) {
                        resolveDistrictAndStateByPincode(cleanPin, true);
                      } else {
                        setPincodeInfo(null);
                      }
                    }}
                    placeholder="416013"
                    className="w-full px-2.5 py-2 border border-neutral-300 rounded font-mono font-bold focus:outline-none focus:border-[#641B32]"
                  />
                  {pincodeInfo && (
                    <div className="mt-1 flex items-center gap-1 text-[10px] text-emerald-700 font-medium">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span>
                        {pincodeInfo.loading
                          ? 'Looking up district & state...'
                          : [pincodeInfo.district, pincodeInfo.state].filter(Boolean).join(', ')}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-neutral-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveContact}
                  onChange={(e) => setSaveContact(e.target.checked)}
                  className="accent-[#641B32]"
                />
                <span>Save this customer & address for next time</span>
              </label>
              <button
                type="button"
                disabled={savingCustomerOnly}
                onClick={handleSaveCustomerOnly}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#641B32]/40 bg-[#FAF7F2] hover:bg-[#641B32] hover:text-white text-[#641B32] text-[11px] font-semibold cursor-pointer transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{savingCustomerOnly ? 'Saving...' : 'Save Customer & Address Now'}</span>
              </button>
            </div>
          </div>

          {/* 3. Ordered Products & WhatsApp Product Photos */}
          <div className="bg-white rounded-lg border border-neutral-200 shadow-xs p-3.5 sm:p-5 space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-[#641B32]" />
                <h2 className="text-sm font-bold text-[#292323]">
                  3. Ordered Sarees & Product Photos ({items.length})
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setItems((prev) => [...prev, createEmptyItem(prev.length + 1)])}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#641B32] hover:bg-[#7B1E35] text-white text-[11px] font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Custom Item</span>
              </button>
            </div>

            {/* Quick Search Catalog to Add Existing Product/Variant */}
            <div ref={catalogBoxRef} className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={catalogSearch}
                onFocus={() => setShowCatalogDropdown(true)}
                onChange={(e) => {
                  setCatalogSearch(e.target.value);
                  setShowCatalogDropdown(true);
                }}
                placeholder="Search Storefront & POS ERP products by Name, Code (KCG15), SKU, or Barcode..."
                className="w-full pl-9 pr-3 py-2 border border-neutral-300 rounded text-xs focus:outline-none focus:border-[#641B32]"
              />

              {showCatalogDropdown && (filteredCatalog.length > 0 || filteredErpCatalog.length > 0) && (
                <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-neutral-200 rounded-md shadow-xl max-h-80 overflow-y-auto divide-y divide-neutral-100">
                  {filteredCatalog.length > 0 && (
                    <div className="px-3 py-1.5 bg-amber-50/70 text-[10px] font-bold uppercase tracking-wider text-[#641B32]">
                      Website Storefront Products ({filteredCatalog.length})
                    </div>
                  )}
                  {filteredCatalog.map((prod) => (
                    <div key={`sf_${prod.id}`} className="p-2.5 space-y-1.5 hover:bg-neutral-50">
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <img
                            src={getProductCoverImage(prod)}
                            alt={prod.name}
                            className="w-9 h-11 object-cover rounded border border-neutral-200 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-bold text-neutral-900 truncate">{prod.name}</span>
                              <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold uppercase shrink-0">
                                Storefront
                              </span>
                            </div>
                            <div className="text-[10px] font-mono text-neutral-500 truncate">
                              Code: {prod.sku} • {formatPrice(prod.sellingPrice)} • Stock: {prod.stockQuantity ?? 0}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddCatalogProduct(prod, null)}
                          className="px-2.5 py-1 rounded bg-[#641B32] text-white text-[10px] font-semibold hover:bg-[#7B1E35] cursor-pointer shrink-0"
                        >
                          + Add Product
                        </button>
                      </div>

                      {prod.variants && prod.variants.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pl-11">
                          {prod.variants.map((v) => {
                            const vStock = v.stockQuantity ?? 0;
                            return (
                              <button
                                key={v.id}
                                type="button"
                                onClick={() => handleAddCatalogProduct(prod, v)}
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer ${
                                  vStock > 0
                                    ? 'border-neutral-300 bg-white hover:border-[#641B32] text-neutral-900'
                                    : 'border-neutral-200 bg-neutral-50 text-neutral-400 hover:border-neutral-300'
                                }`}
                              >
                                {v.imageUrl && (
                                  <img
                                    src={v.imageUrl}
                                    alt={v.variantValue}
                                    className="w-3.5 h-3.5 rounded-sm object-cover"
                                  />
                                )}
                                <span>{v.variantValue}</span>
                                <span
                                  className={`px-1 rounded text-[9px] font-bold ${
                                    vStock > 0
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-rose-100 text-rose-700'
                                  }`}
                                >
                                  {vStock}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}

                  {filteredErpCatalog.length > 0 && (
                    <div className="px-3 py-1.5 bg-blue-50/80 text-[10px] font-bold uppercase tracking-wider text-blue-900">
                      Main POS ERP Inventory ({filteredErpCatalog.length})
                    </div>
                  )}
                  {filteredErpCatalog.map((erp, idx) => (
                    <div
                      key={`erp_${erp.erpVariantId || erp.sku || erp.barcode || idx}`}
                      className="p-2.5 flex items-center justify-between gap-2 min-w-0 hover:bg-blue-50/30"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <span className="text-xs font-bold text-neutral-900 truncate">{erp.name}</span>
                          {erp.variantName && erp.variantName !== 'Standard' && erp.variantName !== erp.name && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 text-[9px] font-semibold">
                              {erp.variantName}
                            </span>
                          )}
                          <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-800 text-[9px] font-bold uppercase shrink-0">
                            POS ERP
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-neutral-500 truncate">
                          Code: <strong className="text-[#641B32]">{erp.productCode || erp.sku || '—'}</strong>
                          {erp.barcode ? ` • Barcode: ${erp.barcode}` : ''} • {formatPrice(erp.sellingPrice)} • Stock: {erp.availableStock ?? erp.currentStock ?? 0}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddErpProduct(erp)}
                        className="px-2.5 py-1 rounded bg-blue-700 hover:bg-blue-800 text-white text-[10px] font-semibold cursor-pointer shrink-0"
                      >
                        + Add ERP Item
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Line Item Cards (supports Photo Upload + Ctrl+V Screenshot Paste from WhatsApp!) */}
            <div className="space-y-3">
              {items.map((item, idx) => (
                <div
                  key={item.key}
                  onPaste={(e) => handleItemPaste(item.key, e)}
                  className="p-3.5 rounded-lg border border-neutral-200 bg-neutral-50/70 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#641B32]">
                      Item #{idx + 1}
                    </span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                        title="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3">
                    {/* Photo Upload, Camera & Paste Box */}
                    <div className="sm:w-32 shrink-0 space-y-1.5">
                      <label className="block w-full h-28 border-2 border-dashed border-neutral-300 hover:border-[#641B32] rounded bg-white overflow-hidden cursor-pointer relative group">
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleItemPhotoUpload(item.key, f);
                            e.target.value = '';
                          }}
                        />
                        {item.uploading ? (
                          <div className="w-full h-full flex flex-col items-center justify-center text-[10px] text-neutral-500">
                            <Loader2 className="w-5 h-5 animate-spin text-[#641B32] mb-1" />
                            <span>Uploading...</span>
                          </div>
                        ) : item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.productName || 'Product'}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center text-neutral-500">
                            <ImageIcon className="w-5 h-5 mb-1 text-[#641B32]" />
                            <span className="text-[10px] font-semibold">Upload / Paste</span>
                            <span className="text-[9px] text-neutral-400">Ctrl+V supported</span>
                          </div>
                        )}
                      </label>

                      {/* Camera Capture + Gallery Upload Buttons */}
                      <div className="grid grid-cols-2 gap-1">
                        <label className="inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded bg-neutral-900 hover:bg-black text-white text-[10px] font-semibold cursor-pointer">
                          <Camera className="w-3 h-3 text-[#C5A05A]" />
                          <span>Camera</span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleItemPhotoUpload(item.key, f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <label className="inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-700 text-[10px] font-semibold cursor-pointer">
                          <Upload className="w-3 h-3 text-[#641B32]" />
                          <span>Upload</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleItemPhotoUpload(item.key, f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>

                      {item.imageUrl && (
                        <button
                          type="button"
                          onClick={() => updateItemField(item.key, 'imageUrl', '')}
                          className="w-full text-[10px] text-neutral-500 hover:text-rose-600 cursor-pointer"
                        >
                          Remove Photo
                        </button>
                      )}
                    </div>

                    {/* Item Fields */}
                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-neutral-700 mb-1">
                          Product Name <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={item.productName}
                          onChange={(e) => updateItemField(item.key, 'productName', e.target.value)}
                          placeholder="e.g. Pure Yeola Paithani / WhatsApp Saree"
                          className="w-full px-2.5 py-1.5 bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#641B32]"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">
                          Color / Variant Note
                        </label>
                        <input
                          type="text"
                          value={item.variantLabel}
                          onChange={(e) => updateItemField(item.key, 'variantLabel', e.target.value)}
                          placeholder="e.g. Purple, Peacock Border"
                          className="w-full px-2.5 py-1.5 bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#641B32]"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">SKU</label>
                        <input
                          type="text"
                          value={item.productSku}
                          onChange={(e) => updateItemField(item.key, 'productSku', e.target.value)}
                          placeholder="WA-1"
                          className="w-full px-2.5 py-1.5 bg-white border border-neutral-300 rounded font-mono focus:outline-none focus:border-[#641B32]"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">Qty</label>
                        <input
                          type="number"
                          min={1}
                          value={item.quantity}
                          onChange={(e) => updateItemField(item.key, 'quantity', e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#641B32]"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">
                          Price per Unit (₹) <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={item.unitPrice}
                          onChange={(e) => updateItemField(item.key, 'unitPrice', e.target.value)}
                          placeholder="e.g. 999"
                          className="w-full px-2.5 py-1.5 bg-white border border-neutral-300 rounded font-bold focus:outline-none focus:border-[#641B32]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, createEmptyItem(prev.length + 1)])}
              className="w-full py-2 border-2 border-dashed border-[#641B32]/40 hover:border-[#641B32] hover:bg-[#641B32]/5 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#641B32] cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Add Item</span>
            </button>

            <label className="inline-flex items-center gap-2 text-xs text-neutral-600 cursor-pointer">
              <input
                type="checkbox"
                checked={deductStock}
                onChange={(e) => setDeductStock(e.target.checked)}
                className="accent-[#641B32]"
              />
              <span>Deduct stock from website inventory when catalog products are selected</span>
            </label>
          </div>
        </div>

        {/* Right 5 Cols: Payment Method, Transaction Screenshot & Bill Summary */}
        <div className="lg:col-span-5 space-y-4 sm:space-y-5 min-w-0">
          {/* 4. Payment Method & Optional Screenshot */}
          <div
            onPaste={handleProofPaste}
            className="bg-white rounded-lg border border-neutral-200 shadow-xs p-3.5 sm:p-5 space-y-4 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#641B32]" />
                <h2 className="text-sm font-bold text-[#292323]">
                  4. Payment Details (Proof Optional)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setUpiTargetOrder(null);
                  setUpiModalOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-[11px] font-bold cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>
                  {unlinkedUpiCount > 0
                    ? `Link Live Payment (${unlinkedUpiCount})`
                    : 'Live UPI Alerts'}
                </span>
              </button>
            </div>

            {linkedUpiEvent && (
              <div className="p-2.5 rounded bg-emerald-50 border border-emerald-300 text-xs flex items-center justify-between gap-2 text-emerald-900">
                <div>
                  <span className="font-bold">Linked {linkedUpiEvent.app}:</span> ₹{linkedUpiEvent.amount} from{' '}
                  {linkedUpiEvent.senderName || 'Customer'}
                  {linkedUpiEvent.utr ? ` (UTR: ${linkedUpiEvent.utr})` : ''}
                </div>
                <button
                  type="button"
                  onClick={() => setLinkedUpiEvent(null)}
                  className="text-rose-600 text-[11px] font-semibold underline cursor-pointer"
                >
                  Unlink
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block font-semibold text-neutral-700 mb-1">Payment Method</label>
                <select
                  value={paymentChannel}
                  onChange={(e) => handlePaymentChannelChange(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded bg-white font-medium focus:outline-none focus:border-[#641B32]"
                >
                  {PAYMENT_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Payment Status</label>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded bg-white font-semibold focus:outline-none focus:border-[#641B32]"
                >
                  <option value="PAID">Paid</option>
                  <option value="PENDING">Pending / COD</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  UTR / Txn Ref (Optional)
                </label>
                <input
                  type="text"
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  placeholder="Optional UTR No."
                  className="w-full px-3 py-2 border border-neutral-300 rounded font-mono focus:outline-none focus:border-[#641B32]"
                />
              </div>
            </div>

            {/* Optional Transaction Screenshot Upload */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-neutral-700">
                  Transaction Screenshot <span className="text-neutral-400 font-normal">(Optional)</span>
                </span>
                {paymentScreenshotUrl && (
                  <button
                    type="button"
                    onClick={() => setPaymentScreenshotUrl('')}
                    className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>

              <input
                ref={proofInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleProofUpload(f);
                  e.target.value = '';
                }}
              />
              <input
                ref={proofCameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleProofUpload(f);
                  e.target.value = '';
                }}
              />

              {paymentScreenshotUrl ? (
                <div className="border border-emerald-300 bg-emerald-50/40 rounded p-2 flex items-center gap-3">
                  <img
                    src={paymentScreenshotUrl}
                    alt="Payment proof"
                    className="w-16 h-20 object-cover rounded border border-neutral-300"
                  />
                  <div className="text-xs text-emerald-800 space-y-1">
                    <div className="font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Payment screenshot attached</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => proofInputRef.current?.click()}
                        className="text-[11px] underline text-[#641B32] cursor-pointer"
                      >
                        Upload photo
                      </button>
                      <button
                        type="button"
                        onClick={() => proofCameraRef.current?.click()}
                        className="text-[11px] underline text-neutral-800 cursor-pointer"
                      >
                        Camera
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="border-2 border-dashed border-neutral-300 rounded bg-neutral-50 p-3 space-y-2 text-center text-xs text-neutral-600">
                  {uploadingProof ? (
                    <div className="py-2 flex flex-col items-center">
                      <Loader2 className="w-5 h-5 animate-spin text-[#641B32] mb-1" />
                      <span>Uploading transaction screenshot...</span>
                    </div>
                  ) : (
                    <>
                      <div className="text-[11px] text-neutral-500">
                        Not mandatory — upload, snap with camera, or paste (Ctrl+V)
                      </div>
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => proofInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-800 text-[11px] font-semibold cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5 text-[#641B32]" />
                          <span>Upload Photo</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => proofCameraRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-neutral-900 hover:bg-black text-white text-[11px] font-semibold cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5 text-[#C5A05A]" />
                          <span>Camera</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 5. Totals & Submit */}
          <div className="bg-white rounded-lg border border-neutral-200 shadow-xs p-3.5 sm:p-5 space-y-4 min-w-0">
            <h2 className="text-sm font-bold text-[#292323]">5. Bill Totals & Order Dispatch</h2>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Discount (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(e.target.value)}
                  className="w-full px-3 py-1.5 border border-neutral-300 rounded focus:outline-none focus:border-[#641B32]"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Shipping Fee (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={shippingAmount}
                  onChange={(e) => setShippingAmount(e.target.value)}
                  className="w-full px-3 py-1.5 border border-neutral-300 rounded focus:outline-none focus:border-[#641B32]"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-neutral-700 mb-1">Order Note (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Blouse fall/pico requested on WhatsApp"
                  className="w-full px-3 py-1.5 border border-neutral-300 rounded focus:outline-none focus:border-[#641B32]"
                />
              </div>
            </div>

            <div className="border-t border-neutral-200 pt-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-neutral-600">
                <span>Subtotal</span>
                <span>{formatPrice(subtotal)}</span>
              </div>
              {discNum > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span>- {formatPrice(discNum)}</span>
                </div>
              )}
              <div className="flex justify-between text-neutral-600">
                <span>Shipping</span>
                <span>{shipNum === 0 ? 'FREE' : formatPrice(shipNum)}</span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-[#641B32] pt-2 border-t border-neutral-200">
                <span>Grand Total</span>
                <span>{formatPrice(grandTotal)}</span>
              </div>
            </div>

            {formError && (
              <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {formError}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#641B32] hover:bg-[#7B1E35] text-white py-2.5 text-xs font-bold"
              >
                {submitting
                  ? editingOrder
                    ? 'Saving Order Changes...'
                    : 'Saving Order & Generating Bill...'
                  : editingOrder
                  ? `Save Changes (#${editingOrder.orderNumber}) & Print Label / Bill`
                  : 'Create Order (To Be Shipped) & Print Label / Bill'}
              </Button>
              <button
                type="button"
                onClick={handleResetForm}
                className="w-full py-2 border border-neutral-300 rounded text-xs font-medium text-neutral-600 hover:bg-neutral-50 cursor-pointer"
              >
                {editingOrder ? 'Cancel Edit' : 'Clear Form'}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Recent WhatsApp Orders History + Batch Label Printing */}
      <div className="bg-white rounded-lg border border-neutral-200 shadow-xs overflow-hidden min-w-0">
        <div className="px-3.5 sm:px-5 py-4 border-b border-neutral-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#292323]">
                WhatsApp Billing Orders ({recentOrders.length})
              </h2>
              <p className="text-[11px] text-neutral-500">
                Select Today, Yesterday, a specific Date, or check orders for batch shipping label printing.
              </p>
            </div>
            <Link to="/admin/orders" className="text-xs font-semibold text-[#641B32] hover:underline">
              View All Store Orders →
            </Link>
          </div>

          {/* Date Filter & Batch Print Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {[
                { id: '', label: 'All Dates' },
                { id: 'today', label: 'Today' },
                { id: 'yesterday', label: 'Yesterday' },
              ].map((df) => (
                <button
                  key={df.id || 'all'}
                  type="button"
                  onClick={() => {
                    setDateFilter(df.id);
                    fetchRecentOrders(df.id, customDate);
                  }}
                  className={`px-3 py-1.5 rounded font-semibold cursor-pointer ${
                    dateFilter === df.id
                      ? 'bg-[#641B32] text-white'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  {df.label}
                </button>
              ))}

              <div className="inline-flex items-center gap-1.5 bg-neutral-100 px-2.5 py-1 rounded">
                <Calendar className="w-3.5 h-3.5 text-[#641B32]" />
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomDate(val);
                    const nextFilter = val ? 'custom' : '';
                    setDateFilter(nextFilter);
                    fetchRecentOrders(nextFilter, val);
                  }}
                  className="bg-transparent text-xs font-medium text-neutral-800 focus:outline-none"
                />
              </div>
            </div>

            {recentOrders.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700 cursor-pointer px-2 py-1 rounded border border-neutral-200 bg-neutral-50">
                  <input
                    type="checkbox"
                    checked={
                      recentOrders.length > 0 && selectedOrderIds.length === recentOrders.length
                    }
                    onChange={(e) => {
                      if (e.target.checked) setSelectedOrderIds(recentOrders.map((o) => o.id));
                      else setSelectedOrderIds([]);
                    }}
                    className="accent-[#641B32]"
                  />
                  <span>Select All</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    const chosen =
                      selectedOrderIds.length > 0
                        ? recentOrders.filter((o) => selectedOrderIds.includes(o.id))
                        : recentOrders;
                    if (chosen.length > 0) setBatchOrders(chosen);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-neutral-900 hover:bg-black text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-[#C5A05A]" />
                  <span>
                    {selectedOrderIds.length > 0
                      ? `Batch Print Selected (${selectedOrderIds.length})`
                      : `Batch Print Listed (${recentOrders.length})`}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        {loadingOrders ? (
          <div className="p-8 text-center text-xs text-neutral-500">Loading recent bills...</div>
        ) : recentOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">
            No WhatsApp bills match this date filter.
          </div>
        ) : (
          <div className="divide-y divide-neutral-100">
            {recentOrders.map((ord) => {
              const { meta } = parseWhatsAppMeta(ord.adminNotes);
              const isChecked = selectedOrderIds.includes(ord.id);
              return (
                <div
                  key={ord.id}
                  className={`px-3.5 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-neutral-50 ${
                    isChecked ? 'bg-amber-50/50' : ''
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) => {
                        if (e.target.checked) setSelectedOrderIds((prev) => [...prev, ord.id]);
                        else setSelectedOrderIds((prev) => prev.filter((x) => x !== ord.id));
                      }}
                      className="w-4 h-4 accent-[#641B32] cursor-pointer shrink-0"
                    />
                    <div className="flex -space-x-2 shrink-0">
                      {(ord.items || []).slice(0, 3).map((it, idx) => (
                        <img
                          key={it.id || idx}
                          src={resolveOrderItemImage(it, idx, meta) || DEFAULT_PRODUCT_IMAGE}
                          alt={it.productName}
                          className="w-10 h-12 object-cover rounded border border-white shadow-xs"
                        />
                      ))}
                    </div>
                    <div className="text-xs space-y-0.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="font-mono font-bold text-[#641B32]">#{ord.orderNumber}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800">
                          {ord.status}
                        </span>
                        <span className="text-[11px] text-neutral-500">
                          {meta?.paymentChannel || ord.paymentMethod} ({ord.paymentStatus})
                        </span>
                        <span className="text-[10px] text-neutral-400">
                          {new Date(ord.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                        </span>
                        {meta?.photosCleanedAt ? (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-neutral-100 text-neutral-600">
                            Photos Cleared (50d+)
                          </span>
                        ) : meta?.labelPrintedAt ? (
                          <span
                            className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                            title="Uploaded bill photos auto-delete 50 days after label print (address remains saved)"
                          >
                            Printed{' '}
                            {new Date(meta.labelPrintedAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                            })}
                          </span>
                        ) : null}
                      </div>
                      <div className="font-bold text-neutral-900">
                        {ord.shippingName} • <span className="font-mono">{ord.shippingPhone}</span>
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        {ord.shippingCity} – {ord.shippingPincode} • {ord.items?.length || 0} item(s) •{' '}
                        <span className="font-bold text-neutral-800">{formatPrice(ord.totalAmount)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto lg:shrink-0">
                    {ord.paymentStatus === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => {
                          setUpiTargetOrder(ord);
                          setUpiModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold cursor-pointer"
                        title="Link received GPay / PhonePe / Paytm payment to this order"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Link Pay</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewOrder(ord);
                        setPreviewTab('label');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#641B32] text-white text-[11px] font-semibold hover:bg-[#7B1E35] cursor-pointer"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>Label</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewOrder(ord);
                        setPreviewTab('bill');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-neutral-300 bg-white text-neutral-800 text-[11px] font-semibold hover:bg-neutral-50 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Bill</span>
                    </button>
                    <button
                      type="button"
                      disabled={sharingImage}
                      onClick={() => handleShareBillImage(ord)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#25D366] hover:bg-[#1EB956] text-white text-[11px] font-bold cursor-pointer"
                      title="Share Bill Image on WhatsApp (not saved to website database)"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share Bill</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartEditOrder(ord)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-amber-300 bg-amber-50 text-amber-900 text-[11px] font-semibold hover:bg-amber-100 cursor-pointer"
                      title="Edit this order's address, items, price or payment"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <Link
                      to={`/admin/orders/${ord.id}`}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded border border-neutral-300 bg-white text-neutral-700 text-[11px] font-medium hover:bg-neutral-50"
                    >
                      <span>Manage</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Delete order #${ord.orderNumber}? This cannot be undone.`)) return;
                        try {
                          await adminService.deleteOrder(ord.id);
                          setRecentOrders((prev) => prev.filter((x) => x.id !== ord.id));
                          setSelectedOrderIds((prev) => prev.filter((x) => x !== ord.id));
                        } catch (err) {
                          alert(err.response?.data?.message || 'Failed to delete order');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                      title="Delete Order"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Preview & Print Modal (Shipping Label + Bill + WhatsApp Share) */}
      {previewOrder && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-lg max-w-2xl w-full shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 p-3 sm:p-4 shrink-0 bg-white">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTab('label')}
                  className={`inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded text-[11px] sm:text-xs font-bold cursor-pointer ${
                    previewTab === 'label'
                      ? 'bg-[#641B32] text-white'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  <Truck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  <span>Shipping Label</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('bill')}
                  className={`inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded text-[11px] sm:text-xs font-bold cursor-pointer ${
                    previewTab === 'bill'
                      ? 'bg-[#641B32] text-white'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  <span>Bill / Receipt</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => handleStartEditOrder(previewOrder)}
                  className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded text-[11px] sm:text-xs font-bold cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  disabled={sharingImage}
                  onClick={() => handleShareBillImage(previewOrder)}
                  className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 bg-[#25D366] hover:bg-[#1EB956] text-white rounded text-[11px] sm:text-xs font-bold cursor-pointer"
                  title="Share Bill Image on WhatsApp (generated in memory only)"
                >
                  <Share2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  <span>{sharingImage ? 'Preparing...' : 'Share Bill Image'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (previewTab === 'label' && previewOrder?.id) {
                      recordLabelPrint([previewOrder.id]);
                    }
                    printPrintableElement(
                      previewTab === 'label' ? 'wa-shipping-label-printable' : 'wa-bill-receipt-printable'
                    );
                  }}
                  className="inline-flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 bg-neutral-900 hover:bg-black text-white rounded text-[11px] sm:text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  <span>{previewTab === 'label' ? 'Print Label' : 'Print Bill'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOrder(null)}
                  className="px-2.5 sm:px-3 py-1.5 border border-neutral-300 rounded text-[11px] sm:text-xs font-medium text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5">
              {previewTab === 'label' ? (
                <SwaradaShippingLabel order={previewOrder} id="wa-shipping-label-printable" />
              ) : (
                <SwaradaBillReceipt order={previewOrder} id="wa-bill-receipt-printable" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Batch Shipping Label Modal */}
      {batchOrders.length > 0 && (
        <BatchLabelPrintModal
          orders={batchOrders}
          onClose={() => setBatchOrders([])}
          onPrinted={(ids) => recordLabelPrint(ids)}
        />
      )}

      {/* Android Live UPI Notification Payments Linker Modal */}
      <LiveUpiPaymentsModal
        isOpen={upiModalOpen}
        onClose={() => {
          setUpiModalOpen(false);
          setUpiTargetOrder(null);
          refreshUpiCount();
        }}
        targetOrder={upiTargetOrder}
        onUseOnDraftBill={(ev) => {
          setLinkedUpiEvent(ev);
          setPaymentChannel(ev.app || PAYMENT_CHANNELS[0]);
          setPaymentStatus('PAID');
          if (ev.utr) setUtrNumber(ev.utr);
          if (!shippingName && ev.senderName) setShippingName(ev.senderName);
        }}
        onLinkedSuccess={(data) => {
          if (data?.order) {
            setRecentOrders((prev) => prev.map((o) => (o.id === data.order.id ? data.order : o)));
          }
          refreshUpiCount();
        }}
      />
    </div>
  );
};

export default WhatsAppBilling;
