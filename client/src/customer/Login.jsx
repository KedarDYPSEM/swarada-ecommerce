import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Lock, Mail, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email address or mobile number is required')
    .refine(
      (val) => {
        const cleaned = val.replace(/[\s-]/g, '');
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val) || /^(\+91)?[6-9]\d{9}$/.test(cleaned);
      },
      'Please enter a valid email address or 10-digit mobile number'
    ),
  password: z.string().min(1, 'Password is required'),
});

export const CustomerLogin = () => {
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const from = location.state?.from?.pathname || '/account/dashboard';

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (data) => {
    setServerError('');
    try {
      await login(data.email, data.password);
      navigate(from, { replace: true });
    } catch (err) {
      setServerError(err.message || 'Invalid email or password.');
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full bg-white p-8 sm:p-10 border border-[#C5A05A]/30 rounded-sm shadow-md">
        {/* Header */}
        <div className="text-center mb-8">
          <span className="text-[#C5A05A] text-xs font-semibold tracking-widest uppercase">
            Swarada Saree Center
          </span>
          <h1 className="mt-2 text-3xl font-heading text-[#641B32] font-semibold">
            Welcome Back
          </h1>
          <p className="mt-2 text-sm text-[#594E4E]">
            Sign in to access your orders, saved addresses and exclusive offers.
          </p>
        </div>

        {/* Server Error Alert */}
        {serverError && (
          <div className="mb-6 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-sm">
            {serverError}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#292323] mb-1.5">
              Email Address or Mobile Number
            </label>
            <div className="relative">
              <Input
                type="text"
                placeholder="e.g. ananya@example.com or 9822012345"
                error={errors.email?.message}
                {...register('email')}
                className="pl-10"
              />
              <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-3.5" />
            </div>
            <p className="text-[11px] text-neutral-500 mt-1">
              Checked out as a guest earlier? Sign in with your mobile number or email.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#292323]">
                Password
              </label>
              <Link
                to="/account/forgot-password"
                className="text-xs text-[#641B32] hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Input
                type={showPassword ? 'text' : 'password'}
                placeholder="e.g. Enter your password"
                error={errors.password?.message}
                {...register('password')}
                className="pl-10 pr-10"
              />
              <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-3.5" />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-3.5 text-neutral-400 hover:text-[#292323]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            isLoading={isSubmitting}
            className="w-full mt-2"
          >
            <span>Sign In</span>
            <ArrowRight className="w-4 h-4 ml-2" />
          </Button>
        </form>

        {/* Register CTA */}
        <div className="mt-8 pt-6 border-t border-neutral-100 text-center">
          <p className="text-sm text-[#594E4E]">
            New to Swarada Saree Center?{' '}
            <Link
              to="/account/register"
              className="text-[#641B32] font-semibold hover:underline"
            >
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default CustomerLogin;
