import type { Request, Response, NextFunction } from 'express';
import Cart from '../models/Cart.js';
import { sendError } from '../utils/apiResponse.js';
import { Types } from 'mongoose';

const MAX_CART_ITEMS = 100;

export async function getCart(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    let cart = await Cart.findOne({ userId: req.user!._id }).populate('items.cropId');
    if (!cart) {
      cart = await Cart.create({ userId: req.user!._id, items: [] });
    } else {
      // Remove orphaned references to deleted crop listings
      const validItems = cart.items.filter((item) => item.cropId !== null && item.cropId !== undefined);
      if (validItems.length !== cart.items.length) {
        cart.items = validItems;
        await cart.save();
      }
    }
    res.status(200).json({ success: true, cart });
  } catch (error) {
    next(error);
  }
}

export async function updateCart(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { items } = req.body as { items: { cropId: string; quantity: number }[] };

    if (!Array.isArray(items)) {
      sendError(res, 'Items must be an array', 400);
      return;
    }

    // Deduplicate cropId entries, enforce positive integers, and cap total cart size
    const deduped = new Map<string, number>();
    for (const item of items) {
      if (!item || typeof item.cropId !== 'string' || !Types.ObjectId.isValid(item.cropId)) continue;
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty < 1) continue;
      const key = item.cropId;
      deduped.set(key, Math.min(100_000, qty));
      if (deduped.size >= MAX_CART_ITEMS) break;
    }

    const validItems = Array.from(deduped.entries()).map(([cropId, quantity]) => ({
      cropId: new Types.ObjectId(cropId),
      quantity,
    }));

    let cart = await Cart.findOne({ userId: req.user!._id });
    if (!cart) {
      cart = new Cart({ userId: req.user!._id, items: validItems });
    } else {
      cart.items = validItems;
    }

    await cart.save();

    const populatedCart = await cart.populate('items.cropId');
    res.status(200).json({ success: true, cart: populatedCart });
  } catch (error) {
    next(error);
  }
}

export async function clearCart(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cart = await Cart.findOneAndUpdate(
      { userId: req.user!._id },
      { $set: { items: [] } },
      { new: true, upsert: true }
    );
    res.status(200).json({ success: true, cart });
  } catch (error) {
    next(error);
  }
}
