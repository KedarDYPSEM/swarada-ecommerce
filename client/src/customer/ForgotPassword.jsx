import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowRight, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import authService from '../services/authService';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

export const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null); // { type: 'success' | 'error', message: string }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setStatus({ type: 'error', message: 'Please enter a valid email address.' });
      return;
    }

    setLoading(true);
    try {
      const res = await authService.forgotPassword(cleanEmail);
      setStatus({
        type: 'success',
        message:
          res?.message ||
          `A password change link has been sent to ${cleanEmail}. Please check your inbox and spam folder.`,
      });
    } catch (err) {
      setStatus({
        type: 'error',
        message:
          err.response?.data?.message ||
          err.message ||
          'Could not send password reset email. Please verify your email address.',
      });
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
            Forgot Password
          </h1>
          <p className="mt-2 text-sm text-[#594E4E]">
            Enter your registered email address and we will send you a secure link to change your password.
          </p>
        </div>

        {status && (
          <div
            className={`mb-6 p-3.5 rounded-sm text-xs flex items-start space-x-2.5 border ${
              status.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {status.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed">{status.message}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#292323] mb-1.5">
              Registered Email Address
            </label>
            <div className="relative">
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g. ananya@example.com"
                className="pl-10"
              />
              <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-3.5" />
            </div>
          </div>

          <Button type="submit" isLoading={loading} className="w-full">
            <span>Send Reset Link via Email</span>
            <ArrowRight className="w-4 h-4 ml-2" />
          </Button>
        </form>

        <div className="mt-8 pt-6 border-t border-neutral-100 text-center">
          <Link
            to="/account/login"
            className="inline-flex items-center space-x-1.5 text-sm text-[#641B32] font-semibold hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Sign In</span>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default ForgotPassword;
