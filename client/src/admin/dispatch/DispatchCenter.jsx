import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  ScanBarcode,
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Truck,
  PackageCheck,
  Search,
  RotateCcw,
  RefreshCw,
  ExternalLink,
  Keyboard,
  Scale,
  Calendar,
  Printer,
  FileText,
  FileSpreadsheet,
  Save,
} from 'lucide-react';
import adminService from '../../services/adminService';
import { formatPrice, DEFAULT_PRODUCT_IMAGE } from '../../lib/utils';
import { parseWhatsAppMeta } from '../billing/billingUtils';
import { resolveOrderItemImage } from '../components/SwaradaShippingLabel';
import {
  exportJsonSheetsToXls,
  exportTablesToPdf,
  formatPdfRupee,
  printReportElement,
} from '../utils/reportExportUtils';

const playScanTone = (type = 'success') => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const seq = type === 'success' ? [880, 1174] : type === 'warn' ? [520] : [220, 180];

    seq.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type === 'error' ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.09, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.18);
    });
  } catch {}
};

const READER_DIV_ID = 'swarada-dispatch-barcode-reader';

const toKg = (val, unit) => {
  if (val === '' || val === null || val === undefined) return null;
  const num = parseFloat(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return unit === 'g' ? +(num / 1000).toFixed(2) : +num.toFixed(2);
};

export const DispatchCenter = () => {
  const [summary, setSummary] = useState({
    date: '',
    readyToDispatch: [],
    dispatchedToday: [],
    readyCount: 0,
    dispatchedTodayCount: 0,
    totalWeightKg: 0,
    totalAmount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('dispatched'); // 'ready' | 'dispatched'
  const [queueSearch, setQueueSearch] = useState('');

  // Report Date Filter for Daily Dispatched Parcels
  const [dateFilter, setDateFilter] = useState('today'); // 'today' | 'yesterday' | 'custom'
  const [customDate, setCustomDate] = useState('');

  // Weight Input State (for next scan & inline edits)
  const [weightInput, setWeightInput] = useState('');
  const [weightUnit, setWeightUnit] = useState('kg'); // 'kg' | 'g'
  const [keepWeightAfterScan, setKeepWeightAfterScan] = useState(false);

  // Scanned Result Inline Weight Editor
  const [resultWeightInput, setResultWeightInput] = useState('');
  const [savingResultWeight, setSavingResultWeight] = useState(false);
  const [rowWeightEdits, setRowWeightEdits] = useState({});
  const [savingRowWeightId, setSavingRowWeightId] = useState(null);

  // Manual / USB / Bluetooth Barcode Scanner Input
  const [scanInput, setScanInput] = useState('');
  const [scanningApi, setScanningApi] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  // Live Camera Barcode Scanner
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraHelpMode, setCameraHelpMode] = useState(''); // 'apk_update' | 'android_settings' | ''
  const scannerRef = useRef(null);
  const scanLockRef = useRef(false);
  const recentScanCooldownRef = useRef(new Map());
  const inputRef = useRef(null);
  const resultWeightRef = useRef(null);
  const nextScanWeightKgRef = useRef(null);

  useEffect(() => {
    nextScanWeightKgRef.current = toKg(weightInput, weightUnit);
  }, [weightInput, weightUnit]);

  const loadSummary = async (filter = dateFilter, cDate = customDate) => {
    setLoading(true);
    try {
      const params = {};
      if (filter === 'yesterday') params.dateFilter = 'yesterday';
      else if (filter === 'custom' && cDate) params.date = cDate;
      const res = await adminService.getDispatchSummary(params);
      if (res?.data) {
        setSummary(res.data);
      }
    } catch (err) {
      console.error('Failed to load dispatch summary:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary('today', '');
    return () => {
      stopCamera();
    };
  }, []);

  const processBarcode = async (rawCode) => {
    const clean = String(rawCode || '').trim().replace(/^#/, '');
    if (!clean) return;
    if (scanLockRef.current) return;

    const now = Date.now();
    const prevAt = recentScanCooldownRef.current.get(clean.toUpperCase()) || 0;
    if (now - prevAt < 2500) return;

    recentScanCooldownRef.current.set(clean.toUpperCase(), now);
    scanLockRef.current = true;
    setScanningApi(true);

    try {
      const weightKg = nextScanWeightKgRef.current;
      const res = await adminService.scanDispatchBarcode(clean, weightKg);
      const data = res?.data;
      const ord = data?.order;
      const already = Boolean(data?.alreadyDispatched);

      const savedW = ord?.shipment?.weight !== null && ord?.shipment?.weight !== undefined
        ? String(Number(ord.shipment.weight))
        : '';
      setResultWeightInput(savedW);

      if (already) {
        playScanTone('warn');
        setLastResult({
          status: 'warn',
          title: `Already Dispatched — #${ord?.orderNumber || clean}`,
          message:
            data?.message ||
            `This parcel was already marked dispatched${
              ord?.shippedAt
                ? ` on ${new Date(ord.shippedAt).toLocaleString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : ''
            }.`,
          order: ord,
        });
      } else {
        playScanTone('success');
        if (navigator.vibrate) {
          try {
            navigator.vibrate([80, 40, 80]);
          } catch {}
        }
        setLastResult({
          status: 'success',
          title: `Dispatched ✓ — #${ord?.orderNumber || clean}`,
          message: `${ord?.shippingName || 'Customer'} (${ord?.shippingCity || ''} - ${
            ord?.shippingPincode || ''
          }) marked as Dispatched.`,
          order: ord,
        });
        if (!keepWeightAfterScan) setWeightInput('');
      }
      await loadSummary(dateFilter, customDate);
    } catch (err) {
      playScanTone('error');
      setLastResult({
        status: 'error',
        title: `Barcode Error (${clean})`,
        message: err.response?.data?.message || 'Could not find matching order for this barcode.',
        order: null,
      });
    } finally {
      setScanningApi(false);
      scanLockRef.current = false;
      setScanInput('');
      if (nextScanWeightKgRef.current === null && resultWeightRef.current) {
        setTimeout(() => resultWeightRef.current?.focus(), 80);
      } else {
        setTimeout(() => inputRef.current?.focus(), 60);
      }
    }
  };

  const handleSaveWeight = async (orderId, rawVal, unit = 'kg') => {
    const kg = toKg(rawVal, unit);
    if (kg === null) {
      alert('Please enter a valid positive weight.');
      return;
    }
    try {
      const res = await adminService.updateDispatchWeight(orderId, kg);
      const updated = res?.data;
      if (updated) {
        if (lastResult?.order?.id === updated.id) {
          setLastResult((prev) => (prev ? { ...prev, order: updated } : prev));
          setResultWeightInput(String(Number(updated.shipment?.weight ?? kg)));
        }
        await loadSummary(dateFilter, customDate);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save parcel weight');
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!scanInput.trim()) return;
    recentScanCooldownRef.current.delete(scanInput.trim().replace(/^#/, '').toUpperCase());
    processBarcode(scanInput);
  };

  const handleUndoDispatch = async (orderId) => {
    try {
      const res = await adminService.undoDispatchScan(orderId);
      const ord = res?.data;
      setLastResult({
        status: 'warn',
        title: `Reverted #${ord?.orderNumber || orderId}`,
        message: 'Order moved back to Ready to Dispatch queue.',
        order: ord,
      });
      await loadSummary(dateFilter, customDate);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to revert dispatch status');
    }
  };

  const requestAndroidCameraBridgePermission = () =>
    new Promise((resolve) => {
      const bridge = typeof window !== 'undefined' ? window.SwaradaAndroid : null;
      if (!bridge?.isAndroidApp?.() || typeof bridge.hasCameraPermission !== 'function') {
        resolve(true);
        return;
      }
      if (bridge.hasCameraPermission()) {
        resolve(true);
        return;
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          delete window.__onSwaradaCameraPermission;
          resolve(Boolean(bridge.hasCameraPermission?.()));
        }
      }, 20000);
      window.__onSwaradaCameraPermission = (granted) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          delete window.__onSwaradaCameraPermission;
          resolve(Boolean(granted));
        }
      };
      try {
        bridge.requestCameraPermission();
      } catch {
        clearTimeout(timer);
        delete window.__onSwaradaCameraPermission;
        resolve(false);
      }
    });

  const startCamera = async () => {
    setCameraError('');
    setCameraHelpMode('');
    setCameraStarting(true);

    const bridge = typeof window !== 'undefined' ? window.SwaradaAndroid : null;
    const isAndroidApp = Boolean(bridge?.isAndroidApp?.());
    const hasModernCameraBridge = isAndroidApp && typeof bridge?.hasCameraPermission === 'function';

    if (hasModernCameraBridge) {
      const allowed = await requestAndroidCameraBridgePermission();
      if (!allowed) {
        setCameraError(
          'Android Camera permission is not granted for Swarada Saree Center Admin. Tap "Open App Camera Settings" below and set Camera to Allow.'
        );
        setCameraHelpMode('android_settings');
        setCameraStarting(false);
        return;
      }
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        isAndroidApp && !hasModernCameraBridge
          ? 'This version of the Swarada Admin app does not include live camera support. Download and install the latest app APK below.'
          : 'Camera API is unavailable in this browser. Open on HTTPS or use a USB/Bluetooth barcode scanner.'
      );
      if (isAndroidApp && !hasModernCameraBridge) setCameraHelpMode('apk_update');
      setCameraStarting(false);
      return;
    }

    setCameraActive(true);

    setTimeout(async () => {
      try {
        const html5QrCode = new Html5Qrcode(READER_DIV_ID, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.CODE_93,
            Html5QrcodeSupportedFormats.CODABAR,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.QR_CODE,
          ],
          verbose: false,
        });
        scannerRef.current = html5QrCode;

        const boxSize = (vw, vh) => {
          const w = Math.min(Math.floor(vw * 0.85), 340);
          const h = Math.min(Math.floor(vh * 0.48), 140);
          return { width: Math.max(200, w), height: Math.max(90, h) };
        };

        const scanConfig = { fps: 12, qrbox: boxSize };
        const onSuccess = (decodedText) => {
          if (decodedText) processBarcode(decodedText);
        };

        try {
          await html5QrCode.start({ facingMode: 'environment' }, scanConfig, onSuccess, () => {});
        } catch (firstErr) {
          const firstMsg =
            typeof firstErr === 'string'
              ? firstErr
              : firstErr?.message || firstErr?.name || String(firstErr || '');
          const isPermDenied = /NotAllowedError|Permission|denied/i.test(firstMsg);
          if (isPermDenied) throw firstErr;

          const cameras = await Html5Qrcode.getCameras();
          if (!Array.isArray(cameras) || cameras.length === 0) throw firstErr;
          const backCam =
            cameras.find((c) => /back|rear|environment/i.test(c.label || '')) ||
            cameras[cameras.length - 1];
          await html5QrCode.start(backCam.id, scanConfig, onSuccess, () => {});
        }
      } catch (err) {
        const rawMsg =
          typeof err === 'string' ? err : err?.message || err?.name || String(err || '');
        const cleanMsg = rawMsg || 'Camera permission denied or camera unavailable.';
        if (isAndroidApp && !hasModernCameraBridge) {
          setCameraError(
            `${cleanMsg}. If Camera does not appear under App Permissions on your phone, you are using an older APK — install the updated Swarada Admin APK below.`
          );
          setCameraHelpMode('apk_update');
        } else if (hasModernCameraBridge) {
          setCameraError(
            `${cleanMsg}. Tap "Open App Camera Settings" below and allow Camera permission for Swarada Saree Center Admin.`
          );
          setCameraHelpMode('android_settings');
        } else {
          setCameraError(
            `${cleanMsg}. Allow camera permission in your browser settings or use a USB/Bluetooth barcode scanner.`
          );
        }
        setCameraActive(false);
        scannerRef.current = null;
      } finally {
        setCameraStarting(false);
      }
    }, 80);
  };

  const stopCamera = async () => {
    const inst = scannerRef.current;
    scannerRef.current = null;
    setCameraActive(false);
    setCameraStarting(false);
    if (inst) {
      try {
        await inst.stop();
      } catch {}
      try {
        await inst.clear();
      } catch {}
    }
  };

  const filterList = (list) => {
    const q = queueSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (o) =>
        (o.orderNumber || '').toLowerCase().includes(q) ||
        (o.shippingName || '').toLowerCase().includes(q) ||
        (o.shippingPhone || '').includes(q) ||
        (o.shippingCity || '').toLowerCase().includes(q) ||
        (o.shippingPincode || '').includes(q)
    );
  };

  const visibleReady = useMemo(() => filterList(summary.readyToDispatch || []), [summary, queueSearch]);
  const visibleDispatched = useMemo(
    () => filterList(summary.dispatchedToday || []),
    [summary, queueSearch]
  );

  const dailyReportTotals = useMemo(() => {
    const list = visibleDispatched;
    const totalWeightKg = +list
      .reduce((s, o) => s + (parseFloat(o.shipment?.weight || 0) || 0), 0)
      .toFixed(2);
    const totalPrice = +list
      .reduce((s, o) => s + (parseFloat(o.totalAmount || 0) || 0), 0)
      .toFixed(2);
    return {
      count: list.length,
      totalWeightKg,
      totalWeightGrams: Math.round(totalWeightKg * 1000),
      totalPrice,
    };
  }, [visibleDispatched]);

  const reportDateLabel = summary.date || new Date().toISOString().slice(0, 10);

  const handleExportDailyXls = () => {
    const rows = visibleDispatched.map((ord, idx) => {
      const wKg = parseFloat(ord.shipment?.weight || 0) || 0;
      return {
        'Sr No': idx + 1,
        'Barcode / Order No': ord.orderNumber,
        'Dispatch Time': ord.shippedAt
          ? new Date(ord.shippedAt).toLocaleString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : '',
        'Customer Name': ord.shippingName,
        Phone: ord.shippingPhone,
        City: ord.shippingCity,
        State: ord.shippingState,
        Pincode: ord.shippingPincode,
        Items: ord.items?.map((it) => `${it.productName} x${it.quantity}`).join('; ') || '',
        'Weight (kg)': wKg,
        'Weight (grams)': Math.round(wKg * 1000),
        'Parcel Price (INR)': Number(ord.totalAmount || 0),
        Payment: `${ord.paymentMethod} (${ord.paymentStatus})`,
      };
    });

    rows.push({
      'Sr No': 'TOTAL',
      'Barcode / Order No': `${dailyReportTotals.count} Parcel(s)`,
      'Dispatch Time': reportDateLabel,
      'Customer Name': '',
      Phone: '',
      City: '',
      State: '',
      Pincode: '',
      Items: '',
      'Weight (kg)': dailyReportTotals.totalWeightKg,
      'Weight (grams)': dailyReportTotals.totalWeightGrams,
      'Parcel Price (INR)': dailyReportTotals.totalPrice,
      Payment: '',
    });

    exportJsonSheetsToXls(
      [{ name: 'Daily Dispatch Report', rows }],
      `Swarada-Daily-Dispatch-${reportDateLabel}.xls`
    );
  };

  const handleExportDailyPdf = () => {
    exportTablesToPdf({
      title: `Daily Dispatched Parcels Report (${reportDateLabel})`,
      subtitle: `Printed: ${new Date().toLocaleString('en-IN')}`,
      filename: `Swarada-Daily-Dispatch-${reportDateLabel}.pdf`,
      orientation: 'landscape',
      summaryPairs: [
        { label: 'Dispatch Date', value: reportDateLabel },
        { label: 'Total Parcels', value: String(dailyReportTotals.count) },
        {
          label: 'Total Weight',
          value: `${dailyReportTotals.totalWeightKg} kg (${dailyReportTotals.totalWeightGrams} g)`,
        },
        { label: 'Total Parcel Price', value: formatPdfRupee(dailyReportTotals.totalPrice) },
      ],
      tables: [
        {
          heading: 'Dispatched Parcels Manifest',
          columns: [
            '#',
            'Barcode / Order No',
            'Time',
            'Customer',
            'Phone',
            'City & Pincode',
            'Items',
            'Weight (kg / g)',
            'Price',
            'Payment',
          ],
          rows: visibleDispatched.map((ord, idx) => {
            const wKg = parseFloat(ord.shipment?.weight || 0) || 0;
            return [
              idx + 1,
              ord.orderNumber,
              ord.shippedAt
                ? new Date(ord.shippedAt).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '-',
              ord.shippingName,
              ord.shippingPhone,
              `${ord.shippingCity} - ${ord.shippingPincode}`,
              ord.items?.map((it) => `${it.productName} x${it.quantity}`).join(', ') || '-',
              wKg > 0 ? `${wKg} kg (${Math.round(wKg * 1000)} g)` : 'Not Set',
              formatPdfRupee(ord.totalAmount),
              `${ord.paymentMethod} (${ord.paymentStatus})`,
            ];
          }),
          footer: [
            '',
            'TOTAL',
            '',
            `${dailyReportTotals.count} Parcels`,
            '',
            '',
            '',
            `${dailyReportTotals.totalWeightKg} kg (${dailyReportTotals.totalWeightGrams} g)`,
            formatPdfRupee(dailyReportTotals.totalPrice),
            '',
          ],
        },
      ],
    });
  };

  return (
    <div className="space-y-5 max-w-6xl w-full min-w-0 overflow-x-hidden">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="text-xs font-semibold tracking-widest uppercase text-[#C5A05A]">
            Parcel Packing & Dispatch Desk
          </span>
          <h1 className="text-xl sm:text-2xl font-heading font-bold text-[#292323]">
            Dispatch Center (Barcode & Weight)
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Scan shipping label barcodes, record parcel weight, and print/export daily dispatch manifests (PDF / XLS).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/admin/billing"
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-neutral-300 bg-white hover:bg-neutral-50 rounded text-xs font-semibold text-neutral-700"
          >
            <span>WhatsApp Billing</span>
          </Link>
          <button
            type="button"
            onClick={() => loadSummary(dateFilter, customDate)}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#641B32] bg-white hover:bg-[#641B32]/5 rounded text-xs font-bold text-[#641B32] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('ready')}
          className={`p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
            activeTab === 'ready'
              ? 'bg-[#FFFDF9] border-[#641B32] shadow-sm'
              : 'bg-white border-neutral-200 hover:border-neutral-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
              Ready to Dispatch
            </span>
            <Truck className="w-4 h-4 text-[#641B32]" />
          </div>
          <div className="text-2xl font-black text-[#292323] mt-1">{summary.readyCount || 0}</div>
          <div className="text-[11px] text-neutral-500">Awaiting barcode scan</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('dispatched')}
          className={`p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
            activeTab === 'dispatched'
              ? 'bg-emerald-50/60 border-emerald-600 shadow-sm'
              : 'bg-white border-neutral-200 hover:border-neutral-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              Dispatched ({dateFilter === 'today' ? 'Today' : reportDateLabel})
            </span>
            <PackageCheck className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-black text-emerald-800 mt-1">
            {dailyReportTotals.count}
          </div>
          <div className="text-[11px] text-emerald-700">Parcels dispatched</div>
        </button>

        <div className="p-3.5 rounded-lg border border-neutral-200 bg-white">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
              Total Weight
            </span>
            <Scale className="w-4 h-4 text-[#641B32]" />
          </div>
          <div className="text-2xl font-black text-[#292323] mt-1">
            {dailyReportTotals.totalWeightKg} kg
          </div>
          <div className="text-[11px] text-neutral-500">
            {dailyReportTotals.totalWeightGrams.toLocaleString('en-IN')} grams total
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-neutral-200 bg-white">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
              Total Parcel Value
            </span>
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-black text-[#641B32] mt-1">
            {formatPrice(dailyReportTotals.totalPrice)}
          </div>
          <div className="text-[11px] text-neutral-500">For selected dispatch date</div>
        </div>
      </div>

      {/* Scanner & Weight Panel */}
      <div className="bg-white rounded-lg border border-neutral-200 shadow-xs p-3.5 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ScanBarcode className="w-5 h-5 text-[#641B32]" />
            <h2 className="text-sm font-bold text-[#292323]">
              Scan Parcel Barcode & Enter Weight
            </h2>
          </div>

          <button
            type="button"
            onClick={() => (cameraActive ? stopCamera() : startCamera())}
            disabled={cameraStarting}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded text-xs font-bold cursor-pointer transition-colors ${
              cameraActive
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-[#641B32] hover:bg-[#7B1E35] text-white'
            }`}
          >
            {cameraActive ? (
              <>
                <CameraOff className="w-4 h-4" />
                <span>Stop Camera Scanner</span>
              </>
            ) : (
              <>
                <Camera className="w-4 h-4" />
                <span>{cameraStarting ? 'Starting Camera...' : 'Open Camera Barcode Scanner'}</span>
              </>
            )}
          </button>
        </div>

        {/* Live Camera Viewfinder */}
        {cameraActive && (
          <div className="border-2 border-[#641B32] rounded-lg overflow-hidden bg-black p-2 space-y-2">
            <div id={READER_DIV_ID} className="w-full max-w-md mx-auto overflow-hidden rounded" />
            <p className="text-center text-[11px] text-amber-200">
              Hold the shipping label barcode steadily in front of the camera.
            </p>
          </div>
        )}

        {cameraError && (
          <div className="p-3 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
            <div>{cameraError}</div>
            <div className="flex flex-wrap gap-2">
              {cameraHelpMode === 'android_settings' &&
                typeof window !== 'undefined' &&
                window.SwaradaAndroid?.openAppPermissionsSettings && (
                  <button
                    type="button"
                    onClick={() => window.SwaradaAndroid.openAppPermissionsSettings()}
                    className="px-3 py-1.5 rounded bg-[#641B32] hover:bg-[#7B1E35] text-white font-semibold cursor-pointer"
                  >
                    Open App Camera Settings
                  </button>
                )}
              {cameraHelpMode === 'apk_update' && (
                <a
                  href="/SwaradaSareeCenterAdmin.apk"
                  download="SwaradaSareeCenterAdmin.apk"
                  className="inline-flex items-center px-3 py-1.5 rounded bg-[#641B32] hover:bg-[#7B1E35] text-white font-semibold"
                >
                  Download Latest App APK (with Camera Permission)
                </a>
              )}
              <button
                type="button"
                onClick={startCamera}
                className="px-3 py-1.5 rounded border border-rose-300 bg-white hover:bg-rose-100 text-rose-900 font-semibold cursor-pointer"
              >
                Retry Camera
              </button>
            </div>
          </div>
        )}

        {/* Parcel Weight Entry Bar + Quick Presets */}
        <div className="p-3 rounded-lg bg-[#FAF7F2] border border-amber-200/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-[#641B32]">
              <Scale className="w-4 h-4" />
              <span>Parcel Weight (Optional before scan, or enter right after scan):</span>
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-600 cursor-pointer">
              <input
                type="checkbox"
                checked={keepWeightAfterScan}
                onChange={(e) => setKeepWeightAfterScan(e.target.checked)}
                className="accent-[#641B32]"
              />
              <span>Keep same weight for next scan</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center border border-neutral-300 rounded bg-white overflow-hidden">
              <input
                type="number"
                step="any"
                min="0"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                placeholder={weightUnit === 'kg' ? 'e.g. 0.75' : 'e.g. 750'}
                className="w-28 px-2.5 py-1.5 text-xs font-mono font-bold focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (weightUnit === 'kg') {
                    const num = parseFloat(weightInput);
                    if (Number.isFinite(num)) setWeightInput(String(Math.round(num * 1000)));
                    setWeightUnit('g');
                  } else {
                    const num = parseFloat(weightInput);
                    if (Number.isFinite(num)) setWeightInput(String(+(num / 1000).toFixed(2)));
                    setWeightUnit('kg');
                  }
                }}
                className="px-2.5 py-1.5 bg-neutral-100 hover:bg-neutral-200 border-l border-neutral-300 text-[11px] font-bold text-[#641B32] cursor-pointer"
                title="Switch unit between kg and grams"
              >
                {weightUnit}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {[
                { label: '500g', valKg: '0.5', valG: '500' },
                { label: '750g', valKg: '0.75', valG: '750' },
                { label: '1 kg', valKg: '1', valG: '1000' },
                { label: '1.25 kg', valKg: '1.25', valG: '1250' },
                { label: '1.5 kg', valKg: '1.5', valG: '1500' },
                { label: '2 kg', valKg: '2', valG: '2000' },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setWeightInput(weightUnit === 'kg' ? p.valKg : p.valG)}
                  className="px-2 py-1 rounded border border-neutral-300 bg-white hover:border-[#641B32] hover:bg-amber-50 font-semibold cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
              {weightInput && (
                <button
                  type="button"
                  onClick={() => setWeightInput('')}
                  className="px-2 py-1 text-rose-600 hover:underline font-semibold cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* USB / Bluetooth Hardware Scanner & Manual Input */}
        <form onSubmit={handleManualSubmit} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Keyboard className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={inputRef}
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Click here for USB/Bluetooth scanner or type Order No (e.g. SW-WA-...)"
              className="w-full pl-9 pr-3 py-2.5 border-2 border-neutral-300 focus:border-[#641B32] rounded text-xs sm:text-sm font-mono focus:outline-none"
              autoFocus
            />
          </div>
          <button
            type="submit"
            disabled={scanningApi || !scanInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded bg-neutral-900 hover:bg-black text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
          >
            <PackageCheck className="w-4 h-4 text-[#C5A05A]" />
            <span>{scanningApi ? 'Marking...' : 'Mark Dispatched'}</span>
          </button>
        </form>

        {/* Scan Feedback Banner with Immediate Inline Weight Entry */}
        {lastResult && (
          <div
            className={`p-3.5 sm:p-4 rounded-lg border-2 space-y-3 ${
              lastResult.status === 'success'
                ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                : lastResult.status === 'warn'
                ? 'bg-amber-50 border-amber-400 text-amber-950'
                : 'bg-rose-50 border-rose-400 text-rose-950'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                {lastResult.status === 'success' ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                ) : lastResult.status === 'warn' ? (
                  <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 space-y-1">
                  <div className="text-sm font-extrabold">{lastResult.title}</div>
                  <div className="text-xs">{lastResult.message}</div>
                  {lastResult.order?.items?.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {lastResult.order.items.slice(0, 4).map((it, idx) => {
                        const { meta } = parseWhatsAppMeta(lastResult.order.adminNotes);
                        return (
                          <img
                            key={it.id || idx}
                            src={resolveOrderItemImage(it, idx, meta) || DEFAULT_PRODUCT_IMAGE}
                            alt={it.productName}
                            className="w-9 h-10 object-cover rounded border border-black/20"
                          />
                        );
                      })}
                      <span className="text-xs font-bold ml-1">
                        {lastResult.order.items.length} item(s) • {formatPrice(lastResult.order.totalAmount)}
                        {lastResult.order.shipment?.weight ? (
                          <span className="ml-2 px-2 py-0.5 rounded bg-white border border-emerald-400 text-emerald-800">
                            {Number(lastResult.order.shipment.weight)} kg (
                            {Math.round(Number(lastResult.order.shipment.weight) * 1000)} g)
                          </span>
                        ) : null}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {lastResult.order && (
                <div className="flex items-center gap-2 shrink-0">
                  {lastResult.order.status === 'SHIPPED' && (
                    <button
                      type="button"
                      onClick={() => handleUndoDispatch(lastResult.order.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-800 text-[11px] font-semibold cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Undo</span>
                    </button>
                  )}
                  <Link
                    to={`/admin/orders/${lastResult.order.id}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-neutral-900 text-white text-[11px] font-bold hover:bg-black"
                  >
                    <span>View Order</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              )}
            </div>

            {lastResult.order && lastResult.status !== 'error' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingResultWeight(true);
                  await handleSaveWeight(lastResult.order.id, resultWeightInput, 'kg');
                  setSavingResultWeight(false);
                }}
                className="flex flex-wrap items-center gap-2 pt-2 border-t border-black/10 text-xs"
              >
                <span className="font-bold flex items-center gap-1">
                  <Scale className="w-3.5 h-3.5" />
                  Add / Update Parcel Weight (kg):
                </span>
                <input
                  ref={resultWeightRef}
                  type="number"
                  step="0.01"
                  min="0"
                  value={resultWeightInput}
                  onChange={(e) => setResultWeightInput(e.target.value)}
                  placeholder="e.g. 0.75"
                  className="w-28 px-2.5 py-1 rounded border border-neutral-300 bg-white font-mono font-bold text-black focus:outline-none focus:border-[#641B32]"
                />
                {['0.5', '0.75', '1', '1.5'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={async () => {
                      setResultWeightInput(preset);
                      setSavingResultWeight(true);
                      await handleSaveWeight(lastResult.order.id, preset, 'kg');
                      setSavingResultWeight(false);
                    }}
                    className="px-2 py-1 rounded bg-white border border-neutral-300 hover:border-[#641B32] text-[11px] font-semibold text-neutral-800 cursor-pointer"
                  >
                    {preset} kg
                  </button>
                ))}
                <button
                  type="submit"
                  disabled={savingResultWeight || !resultWeightInput}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#641B32] hover:bg-[#7B1E35] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingResultWeight ? 'Saving...' : 'Save Weight'}</span>
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Queue + Daily Dispatched Report Toolbar */}
      <div className="bg-white rounded-lg border border-neutral-200 shadow-xs overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-neutral-200 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('ready')}
                className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                  activeTab === 'ready'
                    ? 'bg-[#641B32] text-white'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                }`}
              >
                Ready to Dispatch ({visibleReady.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('dispatched')}
                className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                  activeTab === 'dispatched'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                }`}
              >
                Daily Dispatched Report ({visibleDispatched.length})
              </button>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={queueSearch}
                onChange={(e) => setQueueSearch(e.target.value)}
                placeholder="Search barcode, customer, city..."
                className="w-full pl-8 pr-3 py-1.5 border border-neutral-300 rounded text-xs focus:outline-none focus:border-[#641B32]"
              />
            </div>
          </div>

          {/* Date Filter & Print/PDF/XLS Export Toolbar for Daily Dispatched Report */}
          {activeTab === 'dispatched' && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {[
                  { id: 'today', label: 'Today' },
                  { id: 'yesterday', label: 'Yesterday' },
                ].map((df) => (
                  <button
                    key={df.id}
                    type="button"
                    onClick={() => {
                      setDateFilter(df.id);
                      loadSummary(df.id, customDate);
                    }}
                    className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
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
                      const next = val ? 'custom' : 'today';
                      setDateFilter(next);
                      loadSummary(next, val);
                    }}
                    className="bg-transparent text-xs font-medium text-neutral-800 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    printReportElement(
                      'dispatch-daily-report-printable',
                      `Swarada_Dispatch_${reportDateLabel}`
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-neutral-900 hover:bg-black text-white text-[11px] font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportDailyPdf}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-bold cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportDailyXls}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>XLS</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-neutral-500">Loading parcels...</div>
        ) : (activeTab === 'ready' ? visibleReady : visibleDispatched).length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">
            {activeTab === 'ready'
              ? 'All confirmed orders are dispatched! 🎉'
              : `No parcels dispatched on ${reportDateLabel}.`}
          </div>
        ) : activeTab === 'ready' ? (
          <div className="divide-y divide-neutral-100">
            {visibleReady.map((ord) => {
              const { meta } = parseWhatsAppMeta(ord.adminNotes);
              return (
                <div
                  key={ord.id}
                  className="px-3.5 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-neutral-50"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                    <div className="flex -space-x-2 shrink-0">
                      {(ord.items || []).slice(0, 2).map((it, idx) => (
                        <img
                          key={it.id || idx}
                          src={resolveOrderItemImage(it, idx, meta) || DEFAULT_PRODUCT_IMAGE}
                          alt={it.productName}
                          className="w-10 h-12 object-cover rounded border border-white shadow-xs"
                        />
                      ))}
                    </div>
                    <div className="text-xs space-y-0.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[#641B32]">#{ord.orderNumber}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                          {ord.status}
                        </span>
                      </div>
                      <div className="font-bold text-neutral-900 truncate">
                        {ord.shippingName} • <span className="font-mono">{ord.shippingPhone}</span>
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        {ord.shippingCity} - {ord.shippingPincode} • {ord.items?.length || 0} item(s) •{' '}
                        <span className="font-bold text-neutral-800">{formatPrice(ord.totalAmount)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        recentScanCooldownRef.current.delete(
                          String(ord.orderNumber || '').toUpperCase()
                        );
                        processBarcode(ord.orderNumber);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#641B32] hover:bg-[#7B1E35] text-white text-[11px] font-bold cursor-pointer"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      <span>Mark Dispatched</span>
                    </button>
                    <Link
                      to={`/admin/orders/${ord.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-700 text-[11px] font-medium"
                    >
                      <span>View</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Daily Dispatched Parcels Report Table (Interactive + Printable) */
          <div id="dispatch-daily-report-printable" className="p-3 sm:p-4 space-y-3">
            <div className="hidden print:block border-b-2 border-black pb-2 mb-3">
              <div className="text-lg font-black uppercase">Swarada Saree Center</div>
              <div className="text-xs font-bold">
                Daily Dispatched Parcels Report — {reportDateLabel} | Total Parcels:{' '}
                {dailyReportTotals.count} | Total Weight: {dailyReportTotals.totalWeightKg} kg (
                {dailyReportTotals.totalWeightGrams} g) | Total Price:{' '}
                {formatPrice(dailyReportTotals.totalPrice)}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-neutral-900 text-white uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-2.5 px-2.5">#</th>
                    <th className="py-2.5 px-2.5">Barcode / Order No</th>
                    <th className="py-2.5 px-2.5">Customer & City</th>
                    <th className="py-2.5 px-2.5">Items</th>
                    <th className="py-2.5 px-2.5">Weight (kg)</th>
                    <th className="py-2.5 px-2.5 text-right">Parcel Price</th>
                    <th className="py-2.5 px-2.5 print-hidden">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {visibleDispatched.map((ord, idx) => {
                    const currentW =
                      rowWeightEdits[ord.id] !== undefined
                        ? rowWeightEdits[ord.id]
                        : ord.shipment?.weight !== null && ord.shipment?.weight !== undefined
                        ? String(Number(ord.shipment.weight))
                        : '';
                    const wNum = parseFloat(currentW || 0) || 0;

                    return (
                      <tr key={ord.id} className="hover:bg-neutral-50">
                        <td className="py-2.5 px-2.5 font-mono text-neutral-500">{idx + 1}</td>
                        <td className="py-2.5 px-2.5">
                          <div className="font-mono font-bold text-[#641B32]">#{ord.orderNumber}</div>
                          <div className="text-[10px] text-neutral-500">
                            {ord.shippedAt
                              ? new Date(ord.shippedAt).toLocaleTimeString('en-IN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : '-'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5">
                          <div className="font-bold text-neutral-900">{ord.shippingName}</div>
                          <div className="text-[11px] text-neutral-600">
                            {ord.shippingCity} - {ord.shippingPincode} • {ord.shippingPhone}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 max-w-[200px]">
                          <div className="text-[11px] text-neutral-700 line-clamp-2">
                            {ord.items?.map((it) => `${it.productName} ×${it.quantity}`).join(', ')}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5">
                          <div className="print:hidden flex items-center gap-1">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={currentW}
                              onChange={(e) =>
                                setRowWeightEdits((prev) => ({
                                  ...prev,
                                  [ord.id]: e.target.value,
                                }))
                              }
                              placeholder="0.00"
                              className="w-16 px-1.5 py-1 border border-neutral-300 rounded font-mono text-[11px] focus:outline-none focus:border-[#641B32]"
                            />
                            <button
                              type="button"
                              disabled={savingRowWeightId === ord.id || !currentW}
                              onClick={async () => {
                                setSavingRowWeightId(ord.id);
                                await handleSaveWeight(ord.id, currentW, 'kg');
                                setSavingRowWeightId(null);
                              }}
                              className="px-2 py-1 rounded bg-[#641B32] text-white text-[10px] font-bold hover:bg-[#7B1E35] cursor-pointer disabled:opacity-40"
                              title="Save parcel weight"
                            >
                              {savingRowWeightId === ord.id ? '...' : 'Save'}
                            </button>
                          </div>
                          <div className="text-[10px] text-neutral-500 mt-0.5 font-mono">
                            {wNum > 0 ? `${wNum} kg (${Math.round(wNum * 1000)} g)` : '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-bold text-[#292323] whitespace-nowrap">
                          <div>{formatPrice(ord.totalAmount)}</div>
                          <div className="text-[10px] font-normal text-neutral-500">
                            {ord.paymentStatus}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 print-hidden">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleUndoDispatch(ord.id)}
                              className="px-2 py-1 rounded border border-neutral-300 bg-white hover:bg-neutral-100 text-[10px] font-semibold cursor-pointer"
                            >
                              Undo
                            </button>
                            <Link
                              to={`/admin/orders/${ord.id}`}
                              className="px-2 py-1 rounded border border-neutral-300 bg-white hover:bg-neutral-50 text-[10px] font-medium"
                            >
                              View
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-[#FAF7F2] border-t-2 border-black font-extrabold text-xs">
                  <tr>
                    <td colSpan={3} className="py-2.5 px-2.5 text-[#641B32]">
                      DAILY TOTAL ({dailyReportTotals.count} PARCELS)
                    </td>
                    <td className="py-2.5 px-2.5" />
                    <td className="py-2.5 px-2.5 font-mono text-[#641B32]">
                      {dailyReportTotals.totalWeightKg} kg ({dailyReportTotals.totalWeightGrams} g)
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-[#641B32]">
                      {formatPrice(dailyReportTotals.totalPrice)}
                    </td>
                    <td className="py-2.5 px-2.5 print-hidden" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DispatchCenter;
