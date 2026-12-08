import React, { useState } from 'react';
import { X, Lock, Eye, EyeOff, KeyRound, CheckCircle2, AlertCircle, Shield, Mail, Phone } from 'lucide-react';
import authService from '../../services/authService';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

export const SetPasswordModal = ({ isOpen, onClose, setupInfo, onCompleted }) => {
  const { setAuthenticatedUser } = useAuth();
  const isSyntheticEmail = !setupInfo?.email || setupInfo.email.includes('@customer.swarada.com');

  const [email, setEmail] = useState(isSyntheticEmail ? '' : setupInfo.email);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedSuccess, setSavedSuccess] = useState(false);

  if (!isOpen || !setupInfo?.token) return null;

  const hasMinLength = password.length >= 8;
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!hasMinLength) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('Password and confirm password do not match.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        token: setupInfo.token,
        password,
        ...(isSyntheticEmail && email.trim() ? { email: email.trim() } : {}),
      };
      const res = await authService.setupGuestPassword(payload);
      if (res?.data?.user && setAuthenticatedUser) {
        setAuthenticatedUser(res.data.user);
      }
      setSavedSuccess(true);
      try {
        sessionStorage.removeItem('swarada_guest_password_setup');
      } catch (err) {}
      if (onCompleted) {
        onCompleted(res?.data?.user);
      }
    } catch (err) {
      setErrorMsg(
        err.response?.data?.message || err.message || 'Could not save password. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-labelledby="set-password-modal-title"
    >
      <div className="relative w-full max-w-md bg-[#FFFDF9] border border-[#D4AF37]/50 rounded-3xl shadow-2xl overflow-hidden">
        {/* Top Royal Accent Bar */}
        <div className="bg-gradient-to-r from-[#480C1E] via-[#641B32] to-[#480C1E] px-6 py-5 text-white flex items-start justify-between border-b border-[#D4AF37]/40">
          <div>
            <span className="text-[10px] font-royal tracking-widest uppercase text-[#F3E2B8] block">
              ✦ Welcome to Swarada Family
            </span>
            <h2 id="set-password-modal-title" className="font-heading text-xl font-bold text-white mt-0.5">
              {savedSuccess ? 'Account Password Saved!' : 'Set Your Account Password'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="text-neutral-300 hover:text-white hover:bg-white/10 p-1.5 rounded-full transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {savedSuccess ? (
            <div className="text-center space-y-4 py-2">
              <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-bold text-[#140F11]">
                  Your account is now ready for future sign-ins!
                </p>
                <p className="text-xs text-[#594E4E] leading-relaxed">
                  Next time you visit, sign in with your password using:
                </p>
              </div>
              <div className="bg-[#FAF7F2] border border-[#D4AF37]/35 rounded-2xl p-3.5 text-xs space-y-1.5 text-left">
                {setupInfo?.phone && (
                  <div className="flex items-center space-x-2 text-[#292323]">
                    <Phone className="w-3.5 h-3.5 text-[#641B32]" />
                    <span>
                      Mobile Number: <strong className="font-mono">{setupInfo.phone}</strong>
                    </span>
                  </div>
                )}
                {(!isSyntheticEmail || email.trim()) && (
                  <div className="flex items-center space-x-2 text-[#292323]">
                    <Mail className="w-3.5 h-3.5 text-[#641B32]" />
                    <span>
                      Email: <strong>{email.trim() || setupInfo.email}</strong>
                    </span>
                  </div>
                )}
              </div>
              <Button
                type="button"
                variant="primary"
                onClick={onClose}
                className="w-full rounded-full py-3 text-xs font-bold gold-shimmer-btn"
              >
                Continue to Order Details
              </Button>
            </div>
          ) : (
            <>
              <p className="text-xs text-[#594E4E] leading-relaxed">
                We created a personal account for{' '}
                <strong className="text-[#641B32]">{setupInfo.name || 'you'}</strong> so you can track this
                order and shop faster next time. Create a password below to sign in anytime.
              </p>

              {/* Login Identifier Summary */}
              <div className="bg-[#FAF7F2] border border-[#D4AF37]/30 rounded-2xl px-4 py-2.5 text-[11px] text-[#594E4E] flex flex-wrap items-center gap-x-4 gap-y-1">
                {setupInfo?.phone && (
                  <span className="inline-flex items-center space-x-1.5">
                    <Phone className="w-3 h-3 text-[#C5A05A]" />
                    <span>
                      Mobile: <strong className="text-[#140F11]">{setupInfo.phone}</strong>
                    </span>
                  </span>
                )}
                {!isSyntheticEmail && (
                  <span className="inline-flex items-center space-x-1.5">
                    <Mail className="w-3 h-3 text-[#C5A05A]" />
                    <span>
                      Email: <strong className="text-[#140F11]">{setupInfo.email}</strong>
                    </span>
                  </span>
                )}
              </div>

              {errorMsg && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-xl text-xs flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {isSyntheticEmail && (
                  <div>
                    <label className="block text-xs font-bold text-[#140F11] mb-1">
                      Email Address <span className="text-neutral-400 font-normal">(optional, for login & receipts)</span>
                    </label>
                    <div className="relative">
                      <Input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="e.g. ananya@example.com"
                        className="pl-9 rounded-xl border-[#D4AF37]/35"
                      />
                      <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-[#140F11] mb-1">
                    Create Password *
                  </label>
                  <div className="relative">
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Choose a strong password"
                      className="pl-9 pr-10 rounded-xl border-[#D4AF37]/35"
                    />
                    <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-3 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#140F11] mb-1">
                    Confirm Password *
                  </label>
                  <div className="relative">
                    <Input
                      type={showConfirm ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="pl-9 pr-10 rounded-xl border-[#D4AF37]/35"
                    />
                    <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
                    <button
                      type="button"
                      onClick={() => setShowConfirm(!showConfirm)}
                      className="absolute right-3 top-3 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                      aria-label={showConfirm ? 'Hide password' : 'Show password'}
                    >
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {confirmPassword && (
                    <p className={`text-[11px] mt-1 font-medium ${passwordsMatch ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {passwordsMatch ? '✓ Passwords match' : '✕ Passwords do not match'}
                    </p>
                  )}
                </div>

                {/* Live Password Requirement */}
                <div className="bg-[#FAF7F2] border border-[#D4AF37]/25 p-3 rounded-xl flex items-center justify-between text-[11px]">
                  <div className="flex items-center space-x-1.5 font-semibold text-[#641B32]">
                    <Shield className="w-3.5 h-3.5 text-[#C5A05A]" />
                    <span>Password Requirement</span>
                  </div>
                  <span className={hasMinLength ? 'text-emerald-700 font-semibold' : 'text-neutral-500'}>
                    {hasMinLength ? '✓' : '○'} Minimum 8 characters
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <Button
                    type="submit"
                    variant="primary"
                    isLoading={loading}
                    className="flex-1 rounded-full py-3 text-xs font-bold gold-shimmer-btn"
                  >
                    <KeyRound className="w-3.5 h-3.5 mr-1.5" />
                    <span>Save Password</span>
                  </Button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-3 rounded-full border border-neutral-200 text-xs font-semibold text-neutral-600 hover:bg-neutral-50 cursor-pointer transition-colors"
                  >
                    Skip for Now
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default SetPasswordModal;
