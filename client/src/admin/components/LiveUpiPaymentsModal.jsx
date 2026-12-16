import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  RefreshCw,
  CheckCircle2,
  X,
  Link2,
  Copy,
  Download,
  EyeOff,
  Loader2,
  KeyRound,
} from 'lucide-react';
import adminService from '../../services/adminService';
import { formatPrice } from '../../lib/utils';

export const LiveUpiPaymentsModal = ({
  isOpen,
  onClose,
  targetOrder = null, // When set, clicking "Link" links straight to this order
  onUseOnDraftBill = null, // When in WhatsAppBilling draft mode
  onLinkedSuccess = null,
}) => {
  const [events, setEvents] = useState([]);
  const [deviceToken, setDeviceToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [linkingId, setLinkingId] = useState(null);
  const [showSetup, setShowSetup] = useState(false);
  const [copiedField, setCopiedField] = useState('');
  const [statusFilter, setStatusFilter] = useState('UNLINKED'); // 'UNLINKED' | 'ALL'

  const fetchEvents = async () => {
    setLoading(true);
    try {
      const res = await adminService.getUpiEvents();
      setEvents(res?.data?.events || []);
      setDeviceToken(res?.data?.deviceToken || '');
    } catch (err) {
      console.error('Failed to load UPI events:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    fetchEvents();
    const timer = setInterval(fetchEvents, 12000);
    return () => clearInterval(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  const endpointBase = window.location.origin;

  const handleCopy = (label, val) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedField(label);
    setTimeout(() => setCopiedField(''), 1800);
  };

  const handleRegenerateToken = async () => {
    if (
      !window.confirm(
        'Generate a new Device Token? You will need to update the token inside your Android Listener app.'
      )
    ) {
      return;
    }
    try {
      const res = await adminService.regenerateUpiToken();
      if (res?.data?.deviceToken) setDeviceToken(res.data.deviceToken);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to regenerate token');
    }
  };

  const handleLinkToTarget = async (ev) => {
    if (!targetOrder?.id) return;
    setLinkingId(ev.id);
    try {
      const res = await adminService.linkUpiEventToOrder(ev.id, targetOrder.id);
      if (onLinkedSuccess) onLinkedSuccess(res?.data);
      await fetchEvents();
      onClose();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to link payment');
    } finally {
      setLinkingId(null);
    }
  };

  const handleIgnore = async (ev, nextStatus) => {
    try {
      await adminService.setUpiEventStatus(ev.id, nextStatus);
      setEvents((prev) => prev.map((x) => (x.id === ev.id ? { ...x, status: nextStatus } : x)));
    } catch (err) {
      alert('Failed to update payment alert status');
    }
  };

  const visibleEvents =
    statusFilter === 'UNLINKED' ? events.filter((e) => e.status === 'UNLINKED') : events;

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-lg max-w-2xl w-full shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Pinned Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 p-3.5 sm:p-5 pb-3 shrink-0 bg-white">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <Smartphone className="w-5 h-5 text-[#641B32] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-[#292323] break-words">
                {targetOrder
                  ? `Link Payment to Order #${targetOrder.orderNumber}`
                  : 'Live Received UPI Payments (Android Listener)'}
              </h3>
              <p className="text-[11px] text-neutral-500">
                GPay, PhonePe, Paytm, Amazon Pay & WhatsApp Pay credit alerts synced from your Android phone
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSetup((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#641B32] text-[#641B32] hover:bg-[#641B32]/5 text-xs font-semibold cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{showSetup ? 'Hide Setup' : 'Android App & Token'}</span>
            </button>
            <button
              type="button"
              onClick={fetchEvents}
              className="p-1.5 border border-neutral-300 rounded hover:bg-neutral-100 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 text-neutral-700 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 border border-neutral-300 rounded hover:bg-neutral-100 cursor-pointer"
            >
              <X className="w-4 h-4 text-neutral-700" />
            </button>
          </div>
        </div>

        {/* Scrollable Modal Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-5 space-y-3.5">
        {/* Collapsible Android App Download & Token Setup */}
        {showSetup && (
          <div className="bg-[#FAF7F2] border border-amber-200 rounded-lg p-3 sm:p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#641B32]">
                Setup Android Notification Listener App
              </div>
              <a
                href="/SwaradaSareeCenterAdmin.apk"
                download="SwaradaSareeCenterAdmin.apk"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#641B32] hover:bg-[#7B1E35] text-white font-bold text-[11px]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Android APK</span>
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="bg-white p-2.5 rounded border border-neutral-200 space-y-1 min-w-0">
                <div className="text-[10px] font-bold uppercase text-neutral-500">1. Website URL</div>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <code className="font-mono text-[11px] text-neutral-900 truncate">
                    {endpointBase}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('url', endpointBase)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-100 hover:bg-neutral-200 text-[10px] font-semibold cursor-pointer shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedField === 'url' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="bg-white p-2.5 rounded border border-neutral-200 space-y-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase text-neutral-500">
                    2. Secret Device Token
                  </span>
                  <button
                    type="button"
                    onClick={handleRegenerateToken}
                    className="text-[10px] text-rose-700 hover:underline cursor-pointer shrink-0"
                  >
                    Regenerate
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <code className="font-mono text-[11px] text-neutral-900 truncate">
                    {deviceToken || 'Loading...'}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('token', deviceToken)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-100 hover:bg-neutral-200 text-[10px] font-semibold cursor-pointer shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedField === 'token' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-neutral-600 leading-relaxed">
              1) Install the signed Release APK on your Android phone (if Play Protect asks, tap <strong>More details → Install anyway</strong>).{' '}
              2) If Android 13/14/15 blocks Notification Access as a "Restricted setting", open{' '}
              <strong>Phone Settings → Apps → Swarada Saree Center Admin → 3 dots (⋮) → Allow restricted settings</strong>, then enable{' '}
              <strong>Notification Access</strong> & <strong>Unrestricted Battery</strong>.{' '}
              3) Paste the URL & Token above and tap <strong>Save & Test Connection</strong>.
            </p>
          </div>
        )}

        {/* Filter Tabs */}
        <div className="flex items-center justify-between text-xs shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter('UNLINKED')}
              className={`px-3 py-1 rounded font-semibold cursor-pointer ${
                statusFilter === 'UNLINKED'
                  ? 'bg-[#641B32] text-white'
                  : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
              }`}
            >
              Unlinked ({events.filter((e) => e.status === 'UNLINKED').length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1 rounded font-semibold cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'bg-[#641B32] text-white'
                  : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
              }`}
            >
              All History ({events.length})
            </button>
          </div>
          {targetOrder && (
            <span className="font-bold text-[#641B32]">
              Order Total: {formatPrice(targetOrder.totalAmount)}
            </span>
          )}
        </div>

        {/* Events List */}
        <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-md">
          {visibleEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-500 space-y-2">
              <p>
                {statusFilter === 'UNLINKED'
                  ? 'No unlinked UPI payment notifications waiting.'
                  : 'No payment notifications received from Android listener yet.'}
              </p>
              <button
                type="button"
                onClick={() => setShowSetup(true)}
                className="text-[#641B32] font-semibold underline cursor-pointer"
              >
                View Android App Download & Token Setup
              </button>
            </div>
          ) : (
            visibleEvents.map((ev) => {
              const isExactMatch =
                targetOrder && Number(ev.amount) === Number(targetOrder.totalAmount);
              return (
                <div
                  key={ev.id}
                  className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                    isExactMatch ? 'bg-emerald-50/70' : 'hover:bg-neutral-50'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-neutral-900 text-white font-bold text-[10px]">
                        {ev.app}
                      </span>
                      <span className="text-base font-black text-emerald-700">
                        {formatPrice(ev.amount)}
                      </span>
                      {isExactMatch && (
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                          Exact Amount Match
                        </span>
                      )}
                      {ev.status === 'LINKED' && (
                        <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[10px]">
                          Linked #{ev.linkedOrderNumber}
                        </span>
                      )}
                      {ev.status === 'IGNORED' && (
                        <span className="px-2 py-0.5 rounded bg-neutral-200 text-neutral-600 font-bold text-[10px]">
                          Ignored
                        </span>
                      )}
                    </div>

                    <div className="font-bold text-neutral-900">
                      From: {ev.senderName || 'Customer'}{' '}
                      <span className="font-normal text-neutral-500">
                        • {new Date(ev.receivedAt || ev.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {(ev.text || ev.utr) && (
                      <div className="text-[11px] text-neutral-500 truncate">
                        {ev.utr ? `UTR: ${ev.utr} • ` : ''}
                        {ev.text}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {ev.status !== 'LINKED' && targetOrder && (
                      <button
                        type="button"
                        disabled={linkingId === ev.id}
                        onClick={() => handleLinkToTarget(ev)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#641B32] hover:bg-[#7B1E35] text-white text-[11px] font-bold cursor-pointer"
                      >
                        {linkingId === ev.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Link2 className="w-3.5 h-3.5" />
                        )}
                        <span>Link & Mark Paid</span>
                      </button>
                    )}

                    {ev.status !== 'LINKED' && !targetOrder && onUseOnDraftBill && (
                      <button
                        type="button"
                        onClick={() => {
                          onUseOnDraftBill(ev);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#641B32] hover:bg-[#7B1E35] text-white text-[11px] font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Use on Current Bill</span>
                      </button>
                    )}

                    {ev.status === 'UNLINKED' && (
                      <button
                        type="button"
                        onClick={() => handleIgnore(ev, 'IGNORED')}
                        className="p-1.5 rounded border border-neutral-300 text-neutral-500 hover:bg-neutral-100 cursor-pointer"
                        title="Ignore"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {ev.status === 'IGNORED' && (
                      <button
                        type="button"
                        onClick={() => handleIgnore(ev, 'UNLINKED')}
                        className="px-2 py-1 rounded border border-neutral-300 text-neutral-600 text-[10px] font-semibold hover:bg-neutral-100 cursor-pointer"
                      >
                        Restore
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
        </div>
      </div>
    </div>
  );
};

export default LiveUpiPaymentsModal;
