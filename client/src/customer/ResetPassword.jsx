import React, { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { Lock, Eye, EyeOff, CheckCircle2, AlertCircle, KeyRound, Shield, ArrowRight } from 'lucide-react';
import authService from '../services/authService';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

export const ResetPassword = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const navigate = useNavigate();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const hasMinLength = newPassword.length >= 8;
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!token) {
      setErrorMsg('Reset link is invalid or missing the security token. Please request a new reset email.');
      return;
    }

    if (!hasMinLength) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg('Password and confirm password do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await authService.resetPassword(token, newPassword);
      setSuccessMsg(
        res?.message || 'Your password has been changed successfully. You can now sign in!'
      );
    } catch (err) {
      setErrorMsg(
        err.response?.data?.message ||
          err.message ||
          'Reset link is invalid or has expired. Please request a new one.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full bg-white p-8 sm:p-10 border border-[#C5A05A]/30 rounded-sm shadow-md">
        <div className="text-center mb-8">
          <span className="text-[#C5A05A] text-xs font-semibold tracking-widest uppercase">
            Swarada Saree Center
          </span>
          <h1 className="mt-2 text-3xl font-heading text-[#641B32] font-semibold">
            Set New Password
          </h1>
          <p className="mt-2 text-sm text-[#594E4E]">
            Enter your new password below to regain access to your account.
          </p>
        </div>

        {errorMsg && (
          <div className="mb-6 p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-sm flex items-start space-x-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg ? (
          <div className="text-center space-y-5 py-2">
            <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <p className="text-sm text-[#292323] font-medium leading-relaxed">{successMsg}</p>
            <Button
              type="button"
              onClick={() => navigate('/account/login')}
              className="w-full"
            >
              <span>Sign In Now</span>
              <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#292323] mb-1.5">
                New Password
              </label>
              <div className="relative">
                <Input
                  type={showNew ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="pl-10 pr-10"
                />
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-3.5" />
                <button
                  type="button"
                  onClick={() => setShowNew(!showNew)}
                  className="absolute right-3.5 top-3.5 text-neutral-400 hover:text-[#292323]"
                  aria-label={showNew ? 'Hide password' : 'Show password'}
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#292323] mb-1.5">
                Confirm New Password
              </label>
              <div className="relative">
                <Input
                  type={showConfirm ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                  className="pl-10 pr-10"
                />
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-3.5" />
                <button
                  type="button"
                  onClick={() => setShowConfirm(!showConfirm)}
                  className="absolute right-3.5 top-3.5 text-neutral-400 hover:text-[#292323]"
                  aria-label={showConfirm ? 'Hide password' : 'Show password'}
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {confirmPassword && (
                <p className={`text-[11px] mt-1 font-medium ${passwordsMatch ? 'text-emerald-600' : 'text-red-500'}`}>
                  {passwordsMatch ? '✓ Passwords match' : '✕ Passwords do not match'}
                </p>
              )}
            </div>

            <div className="bg-[#FFF9F0] border border-[#C5A05A]/30 p-3 rounded-xs flex items-center justify-between text-xs">
              <div className="flex items-center space-x-1.5 font-semibold text-[#641B32]">
                <Shield className="w-4 h-4 text-[#C5A05A]" />
                <span>Requirement</span>
              </div>
              <span className={`text-[11px] ${hasMinLength ? 'text-emerald-700 font-semibold' : 'text-neutral-500'}`}>
                {hasMinLength ? '✓' : '○'} Minimum 8 characters
              </span>
            </div>

            <Button type="submit" isLoading={loading} className="w-full">
              <KeyRound className="w-4 h-4 mr-2" />
              <span>Save New Password</span>
            </Button>
          </form>
        )}

        <div className="mt-6 pt-5 border-t border-neutral-100 text-center">
          <Link to="/account/forgot-password" className="text-xs text-[#641B32] hover:underline font-medium">
            Need a new reset link? Request again
          </Link>
        </div>
      </div>
    </div>
  );
};

export default ResetPassword;
