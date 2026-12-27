import Coupon from '../models/Coupon.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendError } from '../utils/apiResponse.js';
import { CouponType } from '../types/enums.js';
import type { ICoupon, DiscountResult } from '../types/index.js';
import mongoose, { type Types, type ClientSession } from 'mongoose';
import type { Request, Response } from 'express';
import { parsePagination } from '../utils/pagination.js';

export function computeDiscount(coupon: ICoupon | null, subtotal: number): DiscountResult | null {
  if (!coupon || typeof subtotal !== 'number') return null;
  if (coupon.minOrderAmount && subtotal < coupon.minOrderAmount) return null;

  let discountAmount: number;
  if (coupon.type === CouponType.Percentage) {
    discountAmount = (subtotal * (coupon.value || 0)) / 100;
    if (coupon.maxDiscount && discountAmount > coupon.maxDiscount) {
      discountAmount = coupon.maxDiscount;
    }
  } else {
    discountAmount = coupon.value || 0;
  }

  if (discountAmount > subtotal) discountAmount = subtotal;
  if (discountAmount < 0) discountAmount = 0;

  return {
    discountAmount: Math.round(discountAmount * 100) / 100,
    finalAmount: Math.round((subtotal - discountAmount) * 100) / 100,
  };
}

export const validateCoupon = asyncHandler(async (req: Request, res: Response) => {
  const { code, amount = '0' } = req.query as { code?: string; amount?: string };
  const userId = req.user!._id;
  const parsedAmount = Number(amount);
  const subtotal = Number.isFinite(parsedAmount) && parsedAmount >= 0 ? parsedAmount : 0;

  if (!code) {
    return sendError(res, 'Coupon code is required', 400);
  }

  const coupon = await Coupon.findOne({ code: code.toUpperCase().trim() });
  if (!coupon || !coupon.isActive) {
    return sendError(res, 'Invalid or expired coupon code', 404);
  }

  const now = new Date();
  if (coupon.validFrom && now < coupon.validFrom) return sendError(res, 'This coupon is not active yet', 400);
  if (coupon.validUntil && now > coupon.validUntil) return sendError(res, 'This coupon has expired', 400);
  if (coupon.usageLimit !== null && coupon.usageLimit !== undefined && coupon.usedCount >= coupon.usageLimit) {
    return sendError(res, 'This coupon has reached its usage limit', 400);
  }

  const userUses = coupon.usedBy.filter((id) => id.toString() === userId.toString()).length;
  if (userUses >= coupon.perUserLimit) {
    return sendError(res, 'You have already used this coupon', 400);
  }

  const result = computeDiscount(coupon, subtotal);
  if (!result) {
    return sendError(res, `Minimum order amount of ₹${coupon.minOrderAmount} required for this coupon`, 400);
  }

  return res.status(200).json({
    success: true,
    coupon: {
      code: coupon.code,
      type: coupon.type,
      value: coupon.value,
      description: coupon.description,
    },
    discountAmount: result.discountAmount,
    finalAmount: result.finalAmount,
  });
});

export async function redeemCoupon(
  code: string,
  userId: Types.ObjectId | string,
  session?: ClientSession,
): Promise<ICoupon | null> {
  if (!code) return null;
  const userObjId = typeof userId === 'string' ? new mongoose.Types.ObjectId(userId) : userId;
  const now = new Date();

  const coupon = await Coupon.findOneAndUpdate(
    {
      code: code.toUpperCase().trim(),
      isActive: true,
      $and: [
        { $or: [{ validFrom: null }, { validFrom: { $exists: false } }, { validFrom: { $lte: now } }] },
        { $or: [{ validUntil: null }, { validUntil: { $exists: false } }, { validUntil: { $gte: now } }] },
        {
          $or: [
            { usageLimit: null },
            { usageLimit: { $exists: false } },
            { $expr: { $lt: ['$usedCount', '$usageLimit'] } },
          ],
        },
        {
          $expr: {
            $lt: [
              {
                $size: {
                  $filter: {
                    input: { $ifNull: ['$usedBy', []] },
                    as: 'u',
                    cond: { $eq: ['$$u', userObjId] },
                  },
                },
              },
              { $ifNull: ['$perUserLimit', 1] },
            ],
          },
        },
      ],
    },
    {
      $inc: { usedCount: 1 },
      $push: { usedBy: userObjId },
    },
    { new: true, session },
  );
  return coupon;
}

export const getAllCoupons = asyncHandler(async (req: Request, res: Response) => {
  const { active } = req.query as Record<string, string>;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 50 });
  const query: Record<string, unknown> = {};
  if (active === 'true') query.isActive = true;
  if (active === 'false') query.isActive = false;

  const [coupons, total] = await Promise.all([
    Coupon.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Coupon.countDocuments(query),
  ]);

  res.status(200).json({
    success: true,
    coupons,
    pagination: { total, page, limit, pages: Math.ceil(total / limit) },
  });
});

export const createCoupon = asyncHandler(async (req: Request, res: Response) => {
  
  const {
    code, type, value, minOrderAmount, maxDiscount, maxDiscountAmount,
    description, usageLimit, perUserLimit, validFrom, validUntil, isActive,
  } = req.body as Record<string, unknown>;

  const resolvedMaxDiscount = maxDiscount !== undefined ? maxDiscount : maxDiscountAmount;

  const coupon = await Coupon.create({
    code, type, value, minOrderAmount, maxDiscount: resolvedMaxDiscount ?? null,
    description, usageLimit, perUserLimit, validFrom, validUntil,
    isActive: isActive ?? true,
    createdBy: req.user!._id,
  });
  res.status(201).json({ success: true, coupon });
});

export const updateCoupon = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id || !mongoose.isValidObjectId(req.params.id)) {
    return sendError(res, 'Invalid coupon ID', 400);
  }
  const safeId = new mongoose.Types.ObjectId(req.params.id);

  const {
    code, type, value, minOrderAmount, maxDiscount, maxDiscountAmount,
    description, usageLimit, perUserLimit, validFrom, validUntil, isActive,
  } = req.body as Record<string, unknown>;

  const updateFields: Record<string, unknown> = {};
  if (typeof code === 'string') updateFields.code = code.trim().toUpperCase();
  if (type !== undefined) updateFields.type = type;
  if (typeof value === 'number') updateFields.value = value;
  if (typeof minOrderAmount === 'number') updateFields.minOrderAmount = minOrderAmount;
  if (typeof maxDiscount === 'number') updateFields.maxDiscount = maxDiscount;
  else if (typeof maxDiscountAmount === 'number') updateFields.maxDiscount = maxDiscountAmount;
  if (typeof description === 'string') updateFields.description = description.trim();
  if (typeof usageLimit === 'number') updateFields.usageLimit = usageLimit;
  if (typeof perUserLimit === 'number') updateFields.perUserLimit = perUserLimit;
  if (validFrom !== undefined) updateFields.validFrom = validFrom;
  if (validUntil !== undefined) updateFields.validUntil = validUntil;
  if (typeof isActive === 'boolean') updateFields.isActive = isActive;

  const coupon = await Coupon.findByIdAndUpdate(safeId, { $set: updateFields }, {
    new: true,
    runValidators: true,
  });
  if (!coupon) return sendError(res, 'Coupon not found', 404);
  res.status(200).json({ success: true, coupon });
});

export const deleteCoupon = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id || !mongoose.isValidObjectId(req.params.id)) {
    return sendError(res, 'Invalid coupon ID', 400);
  }
  const safeId = new mongoose.Types.ObjectId(req.params.id);
  const coupon = await Coupon.findByIdAndDelete(safeId);
  if (!coupon) return sendError(res, 'Coupon not found', 404);
  res.status(200).json({ success: true, message: 'Coupon deleted' });
});
