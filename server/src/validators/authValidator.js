const { z } = require('zod');

const registerSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  phone: z
    .string()
    .regex(/^[6-9]\d{9}$/, 'Please enter a valid 10-digit Indian phone number (starting with 6, 7, 8, or 9)')
    .optional()
    .or(z.literal('')),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long'),
  firstName: z.string().min(2, 'First name must be at least 2 characters'),
  lastName: z.string().min(2, 'Last name must be at least 2 characters'),
});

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

const setupPasswordSchema = z.object({
  token: z.string().min(1, 'Password setup token is required'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long'),
  email: z.string().email('Please enter a valid email address').optional().or(z.literal('')),
});

const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters long'),
});

const updateProfileSchema = z.object({
  firstName: z.string().min(2, 'First name must be at least 2 characters'),
  lastName: z.string().min(1, 'Last name is required'),
  displayName: z.string().optional().nullable(),
  phone: z
    .string()
    .regex(/^[6-9]\d{9}$/, 'Please enter a valid 10-digit Indian phone number (starting with 6, 7, 8, or 9)')
    .optional()
    .nullable()
    .or(z.literal('')),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional().nullable().or(z.literal('')),
  dateOfBirth: z.string().optional().nullable().or(z.literal('')),
  avatarUrl: z.string().optional().nullable(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters long'),
});

module.exports = {
  registerSchema,
  loginSchema,
  setupPasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  updateProfileSchema,
  changePasswordSchema,
};
