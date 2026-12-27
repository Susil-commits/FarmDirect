import { z } from 'zod';
import { CouponType } from '../types/enums.js';

export const createCouponSchema = z.object({
  code: z.string().min(1, 'Coupon code is required').max(50, 'Coupon code too long').trim(),
  type: z.nativeEnum(CouponType),
  value: z.number().positive('Coupon discount value must be greater than 0'),
  minOrderAmount: z.number().nonnegative().optional(),
  maxDiscount: z.number().nonnegative().nullable().optional(),
  maxDiscountAmount: z.number().nonnegative().nullable().optional(),
  description: z.string().max(500).optional(),
  usageLimit: z.number().int().positive().nullable().optional(),
  perUserLimit: z.number().int().positive().optional(),
  validFrom: z.coerce.date().optional(),
  validUntil: z.coerce.date().optional(),
  isActive: z.boolean().optional(),
}).refine(
  (data) => data.type !== CouponType.Percentage || data.value <= 100,
  { message: 'Percentage coupon value cannot exceed 100', path: ['value'] },
);

export const updateCouponSchema = z.object({
  code: z.string().min(1, 'Coupon code is required').max(50, 'Coupon code too long').trim().optional(),
  type: z.nativeEnum(CouponType).optional(),
  value: z.number().positive('Coupon discount value must be greater than 0').optional(),
  minOrderAmount: z.number().nonnegative().optional(),
  maxDiscount: z.number().nonnegative().nullable().optional(),
  maxDiscountAmount: z.number().nonnegative().nullable().optional(),
  description: z.string().max(500).optional(),
  usageLimit: z.number().int().positive().nullable().optional(),
  perUserLimit: z.number().int().positive().optional(),
  validFrom: z.coerce.date().optional(),
  validUntil: z.coerce.date().optional(),
  isActive: z.boolean().optional(),
}).refine(
  (data) => data.type !== CouponType.Percentage || data.value === undefined || data.value <= 100,
  { message: 'Percentage coupon value cannot exceed 100', path: ['value'] },
);
