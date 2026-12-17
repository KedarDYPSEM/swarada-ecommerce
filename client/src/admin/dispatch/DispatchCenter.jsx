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
} from 'lucide-react';
import adminService from '../../services/adminService';
import { formatPrice, DEFAULT_PRODUCT_IMAGE } from '../../lib/utils';
import { parseWhatsAppMeta } from '../billing/billingUtils';
import { resolveOrderItemImage } from '../components/SwaradaShippingLabel';

const playScanTone = (type = 'success') => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const seq =
      type === 'success'
        ? [880, 1174]
        : type === 'warn'
        ? [520]
        : [220, 180];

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

export const DispatchCenter = () => {
  const [summary, setSummary] = useState({
    readyToDispatch: [],
    dispatchedToday: [],
    readyCount: 0,
    dispatchedTodayCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('ready'); // 'ready' | 'dispatched'
  const [queueSearch, setQueueSearch] = useState('');

  // Manual / USB / Bluetooth Barcode Scanner Input
  const [scanInput, setScanInput] = useState('');
  const [scanningApi, setScanningApi] = useState(false);
  const [lastResult, setLastResult] = useState(null); // { status: 'success'|'warn'|'error', title, message, order }

  // Live Camera Barcode Scanner
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const scannerRef = useRef(null);
  const scanLockRef = useRef(false);
  const recentScanCooldownRef = useRef(new Map());
  const inputRef = useRef(null);

  const loadSummary = async () => {
    setLoading(true);
    try {
      const res = await adminService.getDispatchSummary();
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
    loadSummary();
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
      const res = await adminService.scanDispatchBarcode(clean);
      const data = res?.data;
      const ord = data?.order;
      const already = Boolean(data?.alreadyDispatched);

      if (already) {
        playScanTone('warn');
        setLastResult({
          status: 'warn',
          title: `Already Dispatched — #${ord?.orderNumber || clean}`,
          message: `This parcel was already marked dispatched${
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
        await loadSummary();
      }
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
      setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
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
      await loadSummary();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to revert dispatch status');
    }
  };

  const startCamera = async () => {
    setCameraError('');
    setCameraStarting(true);
    setCameraActive(true);

    // Wait a tick so the DOM element mounts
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

        await html5QrCode.start(
          { facingMode: 'environment' },
          {
            fps: 12,
            qrbox: boxSize,
            aspectRatio: 1.6,
          },
          (decodedText) => {
            if (decodedText) {
              processBarcode(decodedText);
            }
          },
          () => {}
        );
      } catch (err) {
        setCameraError(
          err?.message ||
            'Camera permission denied or camera unavailable. Please allow camera access or use a USB/Bluetooth barcode scanner below.'
        );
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

  return (
    <div className="space-y-5 max-w-6xl w-full min-w-0 overflow-x-hidden">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="text-xs font-semibold tracking-widest uppercase text-[#C5A05A]">
            Parcel Packing & Dispatch Desk
          </span>
          <h1 className="text-xl sm:text-2xl font-heading font-bold text-[#292323]">
            Dispatch Center (Barcode Scanner)
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Scan the Code-128 barcode on shipping labels using your phone camera or a USB/Bluetooth scanner to mark parcels dispatched.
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
            onClick={loadSummary}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#641B32] bg-white hover:bg-[#641B32]/5 rounded text-xs font-bold text-[#641B32] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('ready')}
          className={`p-3.5 sm:p-4 rounded-lg border text-left transition-all cursor-pointer ${
            activeTab === 'ready'
              ? 'bg-[#FFFDF9] border-[#641B32] shadow-sm'
              : 'bg-white border-neutral-200 hover:border-neutral-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
              Ready to Dispatch
            </span>
            <Truck className="w-4 h-4 text-[#641B32]" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-[#292323] mt-1">
            {summary.readyCount || 0}
          </div>
          <div className="text-[11px] text-neutral-500 mt-0.5">Waiting for parcel scan</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('dispatched')}
          className={`p-3.5 sm:p-4 rounded-lg border text-left transition-all cursor-pointer ${
            activeTab === 'dispatched'
              ? 'bg-emerald-50/60 border-emerald-600 shadow-sm'
              : 'bg-white border-neutral-200 hover:border-neutral-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Dispatched Today
            </span>
            <PackageCheck className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-emerald-800 mt-1">
            {summary.dispatchedTodayCount || 0}
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5">Scanned & shipped today</div>
        </button>
      </div>

      {/* Scanner Panel */}
      <div className="bg-white rounded-lg border border-neutral-200 shadow-xs p-3.5 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ScanBarcode className="w-5 h-5 text-[#641B32]" />
            <h2 className="text-sm font-bold text-[#292323]">
              Scan Parcel Barcode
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
              Point the camera directly at the barcode printed on the Swarada shipping label.
            </p>
          </div>
        )}

        {cameraError && (
          <div className="p-3 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {cameraError}
          </div>
        )}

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

        {/* Scan Feedback Banner */}
        {lastResult && (
          <div
            className={`p-3.5 sm:p-4 rounded-lg border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              lastResult.status === 'success'
                ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                : lastResult.status === 'warn'
                ? 'bg-amber-50 border-amber-400 text-amber-950'
                : 'bg-rose-50 border-rose-400 text-rose-950'
            }`}
          >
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
        )}
      </div>

      {/* Queue List */}
      <div className="bg-white rounded-lg border border-neutral-200 shadow-xs overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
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
              Dispatched Today ({visibleDispatched.length})
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queueSearch}
              onChange={(e) => setQueueSearch(e.target.value)}
              placeholder="Search order #, customer, city..."
              className="w-full pl-8 pr-3 py-1.5 border border-neutral-300 rounded text-xs focus:outline-none focus:border-[#641B32]"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-neutral-500">Loading parcels...</div>
        ) : (activeTab === 'ready' ? visibleReady : visibleDispatched).length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">
            {activeTab === 'ready'
              ? 'All confirmed orders are dispatched! 🎉'
              : 'No parcels scanned / dispatched yet today.'}
          </div>
        ) : (
          <div className="divide-y divide-neutral-100">
            {(activeTab === 'ready' ? visibleReady : visibleDispatched).map((ord) => {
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
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            ord.status === 'SHIPPED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {ord.status === 'SHIPPED' ? 'DISPATCHED' : ord.status}
                        </span>
                        {ord.shippedAt && (
                          <span className="text-[10px] text-neutral-500">
                            {new Date(ord.shippedAt).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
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
                    {activeTab === 'ready' ? (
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
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleUndoDispatch(ord.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-700 text-[11px] font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Undo</span>
                      </button>
                    )}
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
        )}
      </div>
    </div>
  );
};

export default DispatchCenter;
