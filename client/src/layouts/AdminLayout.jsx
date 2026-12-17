import React, { useState, useEffect, useRef, useCallback } from 'react';
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  Layers,
  ShoppingBag,
  Users,
  Tag,
  Image,
  Star,
  BarChart3,
  Settings,
  ExternalLink,
  LogOut,
  Menu,
  X,
  Shield,
  Bell,
  CheckCheck,
  Volume2,
  Receipt,
  ScanBarcode,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import adminService from '../services/adminService';

const playChime = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.08, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.26);
    });
  } catch (e) {}
};

export const AdminLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [liveToast, setLiveToast] = useState(null);
  const [desktopPerm, setDesktopPerm] = useState(
    typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'denied'
  );
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const seenIdsRef = useRef(new Set());
  const initialLoadedRef = useRef(false);
  const dropdownRef = useRef(null);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await adminService.getNotifications(25);
      const list = res?.data?.notifications || [];
      const unread = res?.data?.unreadCount || 0;

      if (!initialLoadedRef.current) {
        list.forEach((n) => seenIdsRef.current.add(n.id));
        initialLoadedRef.current = true;
      } else {
        const newlyArrived = list.filter((n) => !n.isRead && !seenIdsRef.current.has(n.id));
        if (newlyArrived.length > 0) {
          newlyArrived.forEach((n) => seenIdsRef.current.add(n.id));
          const latest = newlyArrived[0];
          setLiveToast(latest);
          playChime();
          if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
            try {
              const desk = new window.Notification(latest.title, {
                body: latest.message,
                icon: '/favicon.png',
              });
              desk.onclick = () => {
                window.focus();
                if (latest.data?.orderId) navigate(`/admin/orders/${latest.data.orderId}`);
              };
            } catch (e) {}
          }
        }
      }

      setNotifications(list);
      setUnreadCount(unread);
    } catch (err) {
      // Quietly ignore polling errors
    }
  }, [navigate]);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 12000);
    const onFocus = () => fetchNotifications();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [fetchNotifications]);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Swarada Saree Center Admin';

    const iconLinks = Array.from(
      document.querySelectorAll('link[rel*="icon"], link[rel="apple-touch-icon"]')
    );
    const saved = iconLinks.map((el) => ({ el, href: el.getAttribute('href') }));
    let createdLink = null;

    if (iconLinks.length > 0) {
      iconLinks.forEach((el) => el.setAttribute('href', '/admin-favicon.png'));
    } else {
      createdLink = document.createElement('link');
      createdLink.rel = 'icon';
      createdLink.href = '/admin-favicon.png';
      document.head.appendChild(createdLink);
    }

    return () => {
      document.title = prevTitle;
      saved.forEach(({ el, href }) => {
        if (href !== null) el.setAttribute('href', href);
      });
      if (createdLink && createdLink.parentNode) {
        createdLink.parentNode.removeChild(createdLink);
      }
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleOpenNotification = async (notif) => {
    setDropdownOpen(false);
    setLiveToast((prev) => (prev?.id === notif.id ? null : prev));
    if (!notif.isRead) {
      try {
        const res = await adminService.markNotificationRead(notif.id);
        setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n)));
        if (res?.data?.unreadCount !== undefined) setUnreadCount(res.data.unreadCount);
        else setUnreadCount((c) => Math.max(0, c - 1));
      } catch (e) {}
    }
    if (notif.data?.orderId) {
      navigate(`/admin/orders/${notif.data.orderId}`);
    } else {
      navigate('/admin/orders');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await adminService.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (e) {}
  };

  const handleEnableDesktopAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await window.Notification.requestPermission();
      setDesktopPerm(perm);
    } catch (e) {}
  };

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login');
  };

  const navItems = [
    { label: 'Dashboard', path: '/admin/dashboard', icon: LayoutDashboard },
    { label: 'Products', path: '/admin/products', icon: Package },
    { label: 'Categories', path: '/admin/categories', icon: Layers },
    { label: 'Orders', path: '/admin/orders', icon: ShoppingBag },
    { label: 'WhatsApp Billing', path: '/admin/billing', icon: Receipt },
    { label: 'Dispatch Center', path: '/admin/dispatch', icon: ScanBarcode },
    { label: 'Customers', path: '/admin/customers', icon: Users },
    { label: 'Coupons & Discounts', path: '/admin/coupons', icon: Tag },
    { label: 'Banners & Hero', path: '/admin/banners', icon: Image },
    { label: 'Product Reviews', path: '/admin/reviews', icon: Star },
    { label: 'Sales Reports', path: '/admin/reports', icon: BarChart3 },
    { label: 'Settings & Integrations', path: '/admin/settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-neutral-100 flex w-full overflow-x-hidden">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Admin Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#292323] text-white flex flex-col transition-transform duration-300 lg:translate-x-0 lg:static ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Banner */}
        <div className="p-5 border-b border-neutral-700 flex items-center justify-between bg-[#641B32]">
          <div className="flex items-center space-x-2.5">
            <img
              src="/admin-favicon.png"
              alt="Swarada Saree Center Admin"
              className="w-8 h-8 rounded object-cover border border-[#C5A05A]/40 shrink-0"
            />
            <div>
              <span className="font-heading text-sm font-bold tracking-wide uppercase block leading-tight">
                Swarada Saree Center
              </span>
              <span className="block text-[9px] tracking-widest text-[#C5A05A] uppercase">
                Admin Center
              </span>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-neutral-300 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Items */}
        <div className="flex-1 py-4 px-3 overflow-y-auto space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center space-x-3 px-3 py-2.5 rounded-sm text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-[#641B32] text-white border-l-4 border-[#C5A05A]'
                      : 'text-neutral-300 hover:bg-neutral-800 hover:text-white'
                  }`
                }
              >
                <Icon className="w-4 h-4 text-[#C5A05A]" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-neutral-700 bg-neutral-850 space-y-2">
          <Link
            to="/"
            target="_blank"
            className="flex items-center justify-between px-3 py-2 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-white rounded transition-colors"
          >
            <span className="flex items-center space-x-2">
              <ExternalLink className="w-3.5 h-3.5" />
              <span>View Storefront</span>
            </span>
          </Link>
          <button
            onClick={handleLogout}
            className="w-full flex items-center space-x-2 px-3 py-2 text-xs text-red-400 hover:bg-red-950/40 rounded transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-14 sm:h-16 bg-white border-b border-neutral-200 px-3 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-30 shadow-2xs">
          <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 text-neutral-700 hover:text-black shrink-0"
            >
              <Menu className="w-6 h-6" />
            </button>
            <span className="text-xs font-medium text-neutral-500 hidden sm:inline truncate">
              Swarada Flagship Store Administration
            </span>
          </div>

          <div className="flex items-center space-x-2 sm:space-x-4 shrink-0">
            {/* Order Notification Bell */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setDropdownOpen((o) => !o)}
                className="relative p-2 rounded-full border border-neutral-200 hover:border-[#C5A05A] hover:bg-amber-50/40 text-neutral-700 transition-colors cursor-pointer"
                aria-label="Order notifications"
              >
                <Bell className={`w-4 h-4 ${unreadCount > 0 ? 'text-[#641B32]' : 'text-neutral-600'}`} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow-xs animate-pulse">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {dropdownOpen && (
                <div className="absolute right-0 mt-2 w-[min(calc(100vw-1.5rem),24rem)] bg-white border border-neutral-200 rounded-xl shadow-2xl z-50 overflow-hidden">
                  <div className="px-4 py-3 bg-[#FFF9F0] border-b border-amber-200/60 flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold text-[#641B32] uppercase tracking-wider">
                        Order Notifications
                      </h3>
                      <p className="text-[10px] text-neutral-500">
                        {unreadCount > 0 ? `${unreadCount} unread confirmed order${unreadCount > 1 ? 's' : ''}` : 'All caught up'}
                      </p>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-[11px] font-semibold text-[#641B32] hover:underline inline-flex items-center space-x-1 cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Mark all read</span>
                      </button>
                    )}
                  </div>

                  {desktopPerm === 'default' && (
                    <div className="px-4 py-2 bg-amber-50 border-b border-amber-100 flex items-center justify-between text-[11px]">
                      <span className="text-amber-900">Get popup alerts even in other tabs?</span>
                      <button
                        type="button"
                        onClick={handleEnableDesktopAlerts}
                        className="font-bold text-[#641B32] hover:underline cursor-pointer"
                      >
                        Enable
                      </button>
                    </div>
                  )}

                  <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-neutral-400">
                        No order notifications yet. Confirmed & paid orders will appear here instantly.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleOpenNotification(n)}
                          className={`w-full text-left px-4 py-3 hover:bg-neutral-50 transition-colors flex items-start space-x-3 cursor-pointer ${
                            !n.isRead ? 'bg-amber-50/40' : 'bg-white'
                          }`}
                        >
                          <span
                            className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                              !n.isRead ? 'bg-emerald-500' : 'bg-neutral-300'
                            }`}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className={`text-xs truncate ${!n.isRead ? 'font-bold text-[#641B32]' : 'font-semibold text-[#292323]'}`}>
                                {n.title}
                              </p>
                              <span className="text-[10px] text-neutral-400 shrink-0">
                                {new Date(n.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <p className="text-[11px] text-neutral-600 mt-0.5 leading-snug">
                              {n.message}
                            </p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="text-right hidden sm:block">
              <p className="text-xs font-semibold text-[#292323]">
                {user?.profile?.displayName || 'Administrator'}
              </p>
              <p className="text-[10px] text-[#C5A05A] font-semibold uppercase tracking-wider">
                {user?.role || 'SUPER_ADMIN'}
              </p>
            </div>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#641B32] text-white flex items-center justify-center text-xs font-bold font-heading shrink-0">
              A
            </div>
          </div>
        </header>

        {/* Admin Page Content */}
        <main className="flex-1 p-3 sm:p-5 md:p-8 max-w-7xl w-full mx-auto min-w-0">
          <Outlet />
        </main>
      </div>

      {/* Live Confirmed Order Toast Popup */}
      {liveToast && (
        <div className="fixed bottom-4 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-sm z-50 bg-[#140F11] text-white border border-[#D4AF37]/70 rounded-2xl shadow-2xl p-3.5 sm:p-4 animate-fadeIn">
          <div className="flex items-start space-x-3">
            <div className="w-9 h-9 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-400 flex items-center justify-center shrink-0">
              <Volume2 className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-widest text-[#F3E2B8]">
                Confirmed Order Received
              </p>
              <h4 className="text-xs font-bold text-white mt-0.5">{liveToast.title}</h4>
              <p className="text-[11px] text-neutral-300 mt-1 leading-snug">{liveToast.message}</p>
              <div className="flex items-center space-x-3 mt-3">
                <button
                  type="button"
                  onClick={() => handleOpenNotification(liveToast)}
                  className="px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#F3E2B8] text-[#140F11] text-[11px] font-bold cursor-pointer transition-colors"
                >
                  View Order
                </button>
                <button
                  type="button"
                  onClick={() => setLiveToast(null)}
                  className="text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              className="text-neutral-400 hover:text-white cursor-pointer"
              aria-label="Close notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminLayout;
