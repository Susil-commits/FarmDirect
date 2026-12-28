import mongoose from 'mongoose';
import Order from '../models/Order.js';
import CropListing from '../models/CropListing.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import Coupon from '../models/Coupon.js';
import IdempotencyKey from '../models/IdempotencyKey.js';
import { notifyOrderUpdate } from '../socket/eventHandlers.js';
import { getRazorpayInstance, isRazorpayConfigured } from '../config/razorpay.js';
import { computeDiscount, redeemCoupon } from './couponController.js';
import { sendError } from '../utils/apiResponse.js';
import { createOutboxEvent } from '../workers/outboxPublisher.js';
import {
  createOrderInSession,
  handlePostOrderCreation,
} from '../services/orderService.js';
import {
  ApiError,
  InsufficientStockError,
  CropNotFoundError,
  CropUnavailableError,
  ListingPendingApprovalError,
  ActiveOrderExistsError,
  CouponError,
} from '../utils/apiError.js';
import {
  OrderStatus, PaymentMethod, PaymentStatus, CropAvailability, CropStatus, CancelledBy, UserRole,
  ListingApprovalStatus,
} from '../types/enums.js';
import type { OrderTransitionMap, OrderLike } from '../types/index.js';
import type { Request, Response, NextFunction } from 'express';
import { parsePagination } from '../utils/pagination.js';
import { capturePriceSnapshot } from '../services/priceSnapshotService.js';
import { recordOrderSalesDaily, evaluateFarmerSmartLowStock } from '../services/inventoryService.js';
import logger from '../utils/logger.js';

const VALID_STATUSES: OrderStatus[] = [
  OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.ReadyForPickup,
  OrderStatus.PickedUp, OrderStatus.Completed, OrderStatus.Cancelled,
];

const VALID_TRANSITIONS: OrderTransitionMap = {
  [OrderStatus.Confirmed]: [OrderStatus.Preparing, OrderStatus.Cancelled],
  [OrderStatus.Preparing]: [OrderStatus.ReadyForPickup, OrderStatus.Cancelled],
  [OrderStatus.ReadyForPickup]: [OrderStatus.PickedUp, OrderStatus.Cancelled],
  [OrderStatus.PickedUp]: [OrderStatus.Completed],
  [OrderStatus.Completed]: [],
  [OrderStatus.Cancelled]: [],
};

const BUYER_ALLOWED_TARGET_STATUSES: OrderStatus[] = [OrderStatus.PickedUp];

const STATUS_DESCRIPTIONS: Record<string, string> = {
  preparing: 'Farmer has started preparing your order',
  ready_for_pickup: 'Order is ready for pickup',
  picked_up: 'Order has been picked up',
  completed: 'Order completed successfully',
  cancelled: 'Order has been cancelled',
};

async function recordCropCompletion(order: OrderLike): Promise<void> {
  // Idempotency: only record crop sales stats once per order
  const updatedOrder = await Order.findOneAndUpdate(
    { _id: order._id, completionRecorded: { $ne: true } },
    { $set: { completionRecorded: true } },
  );
  if (!updatedOrder && (order as any).completionRecorded) {
    return;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const todaySalesEntry = await CropListing.findOne(
    { _id: order.cropId, 'dailySales.date': { $gte: today, $lt: new Date(today.getTime() + 86400000) } },
  ).lean().select('quantity dailySales');

  if (todaySalesEntry) {
    await CropListing.findByIdAndUpdate(order.cropId, {
      $inc: {
        'dailySales.$[elem].quantity': order.quantity,
        'dailySales.$[elem].revenue': order.totalAmount,
        'monthlyStats.totalRevenue': order.totalAmount,
        'monthlyStats.totalUnits': order.quantity,
      },
    }, {
      arrayFilters: [{ 'elem.date': { $gte: today, $lt: new Date(today.getTime() + 86400000) } }],
    });
  } else {
    await CropListing.findByIdAndUpdate(order.cropId, {
      $push: { dailySales: { date: today, quantity: order.quantity, revenue: order.totalAmount } },
      $inc: {
        'monthlyStats.totalRevenue': order.totalAmount,
        'monthlyStats.totalUnits': order.quantity,
      },
    });
  }

  const updatedCrop = await CropListing.findById(order.cropId).lean().select('quantity cropName category pickupLocation unit specifications');
  if (updatedCrop) {
    if (updatedCrop.quantity <= 0) {
      await CropListing.findByIdAndUpdate(order.cropId, {
        status: CropStatus.SoldOut,
        availability: CropAvailability.NotAvailable,
      });
    }

    const total = Number((order as any).totalAmount || 0);
    const qty = Number(order.quantity || 1);
    const fallbackPrice = Number((order as any).unitPrice || 0);
    const unitPrice = qty > 0 && total > 0 ? Math.round((total / qty) * 100) / 100 : fallbackPrice;
    capturePriceSnapshot({
      cropId: order.cropId,
      cropName: updatedCrop.cropName || (order as any).cropName || 'produce',
      category: updatedCrop.category || 'general',
      region: updatedCrop.pickupLocation || (order as any).pickupLocation || 'Odisha',
      price: unitPrice,
      unit: updatedCrop.unit || 'kg',
      isOrganic: Boolean(updatedCrop.specifications?.organicCertified),
      source: 'order_completed',
      at: new Date(),
    }).catch(() => {});

    recordOrderSalesDaily({
      cropId: order.cropId,
      farmerId: order.farmerId,
      quantity: Number(order.quantity || 1),
      totalAmount: Number(order.totalAmount || 0),
      date: new Date(),
    }).catch(() => {});

    evaluateFarmerSmartLowStock(order.farmerId, true).catch(() => {});
  }
}

export async function startOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { cropId, buyerId } = req.body as { cropId?: unknown; buyerId?: unknown };
    if (!cropId || typeof cropId !== 'string' || !mongoose.isValidObjectId(cropId)) {
      throw ApiError.badRequest('Valid Crop ID is required');
    }
    if (!buyerId || typeof buyerId !== 'string' || !mongoose.isValidObjectId(buyerId)) {
      throw ApiError.badRequest('Valid Buyer ID is required');
    }

    const safeCropId = new mongoose.Types.ObjectId(cropId);
    const safeBuyerId = new mongoose.Types.ObjectId(buyerId);

    const session = await mongoose.startSession();
    let createdResult: any;

    try {
      await session.withTransaction(async () => {
        const crop = await CropListing.findById(safeCropId).session(session);
        if (!crop) {
          throw new CropNotFoundError('Crop not found');
        }
        if (crop.listingApprovalStatus !== ListingApprovalStatus.Approved) {
          throw new ListingPendingApprovalError('This crop listing is pending admin approval');
        }
        if (crop.farmerId.toString() !== req.user!._id.toString()) {
          throw ApiError.forbidden('Only the crop owner can start an order');
        }
        if (crop.availability !== CropAvailability.Available) {
          throw new CropUnavailableError('This crop is no longer available');
        }
        if (!crop.quantity || crop.quantity <= 0) {
          throw new InsufficientStockError('Insufficient quantity available for this crop');
        }

        const interestEntry = crop.interestedBuyers.find(
          (ib) => ib.buyerId.toString() === safeBuyerId.toString() && ib.status === 'interested',
        );
        if (!interestEntry) {
          throw ApiError.badRequest('This buyer has not marked interest in this crop');
        }

        const existingOrder = await Order.findOne({
          cropId: safeCropId,
          buyerId: safeBuyerId,
          orderStatus: { $nin: ['cancelled', 'completed'] },
        }).session(session);

        if (existingOrder) {
          throw new ActiveOrderExistsError('An active order already exists for this buyer and crop');
        }

        const buyer = await User.findById(safeBuyerId)
          .select('firstName lastName name phone email city state')
          .session(session);
        if (!buyer) {
          throw ApiError.notFound('Buyer not found');
        }

        createdResult = await createOrderInSession(
          {
            buyerId: safeBuyerId,
            cropId: safeCropId,
            quantity: 1,
            paymentMethod: PaymentMethod.Cod,
            buyerContact: buyer.phone || '',
            timelineEvent: {
              event: 'ORDER_STARTED',
              description: 'Farmer has started the order.',
            },
          },
          session,
        );
      });
    } finally {
      await session.endSession();
    }

    if (createdResult) {
      const { order, cropName } = createdResult;
      try {
        await Notification.create({
          userId: req.body.buyerId,
          title: 'Order Started by Farmer',
          message: `Farmer has started order #${order.orderNumber} for "${cropName}".`,
          type: 'order',
          relatedId: String(order._id),
          priority: 'high',
          actionUrl: `/buyer/orders/${order._id}`,
          data: { orderId: order._id, orderNumber: order.orderNumber, cropName, farmerId: req.user!._id },
        });
      } catch (notifErr) {
        logger.error({ err: notifErr }, 'Failed to create start order notification');
      }

      notifyOrderUpdate(order, 'order:created');
      res.status(201).json({
        success: true,
        message: 'Order started successfully! Buyer has been notified.',
        order,
      });
    }
  } catch (error) {
    next(error);
  }
}

export async function createOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { cropId, quantity, couponCode, paymentMethod: requestedMethod } = req.body as {
      cropId?: unknown; quantity?: number; couponCode?: string; paymentMethod?: PaymentMethod;
    };

    if (!cropId || typeof cropId !== 'string' || !mongoose.isValidObjectId(cropId)) {
      throw ApiError.badRequest('Valid Crop ID is required');
    }
    const safeCropId = new mongoose.Types.ObjectId(cropId);

    const paymentMethod = requestedMethod === PaymentMethod.Razorpay ? PaymentMethod.Razorpay : PaymentMethod.Cod;
    const orderQty = quantity || 1;

    const session = await mongoose.startSession();
    let createdResult: any;

    try {
      await session.withTransaction(async () => {
        const crop = await CropListing.findById(safeCropId).session(session);
        if (!crop) throw new CropNotFoundError('Crop not found');
        if (crop.listingApprovalStatus !== ListingApprovalStatus.Approved) {
          throw new ListingPendingApprovalError('This crop listing is pending admin approval');
        }
        if (crop.availability !== CropAvailability.Available) {
          throw new CropUnavailableError('This crop is no longer available');
        }
        if (crop.quantity < orderQty) {
          throw new InsufficientStockError(`Insufficient quantity. Available: ${crop.quantity} ${crop.unit}`);
        }

        const interestEntry = crop.interestedBuyers.find((ib) => ib.buyerId.toString() === req.user!._id.toString());
        if (!interestEntry) {
          throw ApiError.badRequest('You must mark interest in this crop before placing an order');
        }

        const baseAmount = crop.price * orderQty;
        let discountAmount = 0;
        let appliedCouponCode: string | null = null;

        if (couponCode && couponCode.trim()) {
          const coupon = await Coupon.findOne({ code: couponCode.trim().toUpperCase(), isActive: true }).session(session);
          if (!coupon) throw new CouponError('Invalid or expired coupon code');
          const now = new Date();
          if (coupon.validFrom && now < coupon.validFrom) throw new CouponError('This coupon is not active yet');
          if (coupon.validUntil && now > coupon.validUntil) throw new CouponError('This coupon has expired');
          if (coupon.usageLimit !== null && coupon.usageLimit !== undefined && coupon.usedCount >= coupon.usageLimit) {
            throw new CouponError('This coupon has reached its usage limit');
          }
          const userUses = coupon.usedBy.filter((id) => id.toString() === req.user!._id.toString()).length;
          if (userUses >= coupon.perUserLimit) throw new CouponError('You have already used this coupon');

          const result = computeDiscount(coupon, baseAmount);
          if (!result) throw new CouponError(`Minimum order amount of ₹${coupon.minOrderAmount} required for this coupon`);

          const redeemed = await redeemCoupon(coupon.code, req.user!._id, session);
          if (!redeemed) {
            throw new CouponError('Coupon usage limit reached or already used by you');
          }

          discountAmount = result.discountAmount;
          appliedCouponCode = redeemed.code;
        }

        createdResult = await createOrderInSession(
          {
            buyerId: req.user!._id,
            cropId: safeCropId,
            quantity: orderQty,
            paymentMethod,
            couponCode: appliedCouponCode,
            discountAmount,
            timelineEvent: {
              event: 'ORDER_CONFIRMED',
              description: 'Order confirmed. Farmer will prepare your order.',
            },
          },
          session,
        );

        await createOutboxEvent(
          'ORDER_CREATED',
          {
            orderId: createdResult.order._id,
            farmerId: crop.farmerId,
            buyerName: (req.user as any).name || 'Buyer',
            totalAmount: createdResult.totalAmount,
            cropName: crop.cropName,
            orderNumber: createdResult.order.orderNumber,
          },
          session,
        );
      });
    } finally {
      await session.endSession();
    }

    if (createdResult) {
      await handlePostOrderCreation(createdResult.order, (req.user as any).name || 'Buyer');
      res.status(201).json({
        success: true,
        message: 'Order placed successfully! Farmer will start preparing your order.',
        order: createdResult.order,
      });
    }
  } catch (error) {
    next(error);
  }
}

export async function checkoutCart(req: Request, res: Response, next: NextFunction): Promise<void> {
  const session = await mongoose.startSession();
  try {
    const { items, couponCode, paymentMethod: requestedMethod } = req.body as {
      items: { cropId: string; quantity?: number; unitPrice?: number }[];
      couponCode?: string;
      paymentMethod?: PaymentMethod;
    };

    if (!items || items.length === 0) {
      throw ApiError.badRequest('Cart is empty');
    }

    const paymentMethod = requestedMethod === PaymentMethod.Razorpay ? PaymentMethod.Razorpay : PaymentMethod.Cod;
    const buyerId = req.user!._id;

    const cropIds = items.map((i) => i.cropId);
    const crops = await CropListing.find({ _id: { $in: cropIds } });
    if (crops.length !== items.length) {
      throw ApiError.notFound('One or more crops in the cart were not found');
    }

    let totalBaseAmount = 0;
    const validatedItems = items.map((item) => {
      const crop = crops.find((c) => String(c._id) === item.cropId);
      if (!crop) throw new CropNotFoundError('Crop not found');

      if (crop.listingApprovalStatus !== ListingApprovalStatus.Approved) {
        throw new ListingPendingApprovalError(`Crop "${crop.cropName}" is pending admin approval`);
      }
      if (crop.availability !== CropAvailability.Available) {
        throw new CropUnavailableError(`Crop "${crop.cropName}" is no longer available`);
      }

      const orderQty = item.quantity || 1;
      if (crop.quantity < orderQty) {
        throw new InsufficientStockError(`Insufficient quantity for ${crop.cropName}. Available: ${crop.quantity} ${crop.unit}`);
      }

      const itemBaseAmount = crop.price * orderQty;
      totalBaseAmount += itemBaseAmount;
      return { crop, orderQty, itemBaseAmount };
    });

    const cartSize = validatedItems.length;
    const volumeDiscountPercent = cartSize >= 3 ? 10 : cartSize >= 2 ? 5 : 0;
    const volumeDiscountAmount = (totalBaseAmount * volumeDiscountPercent) / 100;
    const amountAfterVolume = totalBaseAmount - volumeDiscountAmount;

    let totalCouponDiscount = 0;
    let appliedCouponCode: string | null = null;

    if (couponCode && couponCode.trim()) {
      const couponDoc = await Coupon.findOne({ code: couponCode.trim().toUpperCase(), isActive: true });
      if (!couponDoc) throw new CouponError('Invalid or expired coupon code');
      const now = new Date();
      if (couponDoc.validFrom && now < couponDoc.validFrom) throw new CouponError('This coupon is not active yet');
      if (couponDoc.validUntil && now > couponDoc.validUntil) throw new CouponError('This coupon has expired');
      if (couponDoc.usageLimit !== null && couponDoc.usageLimit !== undefined && couponDoc.usedCount >= couponDoc.usageLimit) {
        throw new CouponError('This coupon has reached its usage limit');
      }
      const userUses = couponDoc.usedBy.filter((id) => id.toString() === buyerId.toString()).length;
      if (userUses >= couponDoc.perUserLimit) throw new CouponError('You have already used this coupon');

      const result = computeDiscount(couponDoc, amountAfterVolume);
      if (!result) throw new CouponError(`Minimum order amount of ₹${couponDoc.minOrderAmount} required for this coupon`);
      totalCouponDiscount = result.discountAmount;
      appliedCouponCode = couponDoc.code;
    }

    const totalDiscountAmount = volumeDiscountAmount + totalCouponDiscount;
    const createdOrders: any[] = [];
    const ordersToNotify: Array<{
      order: any;
      farmerId: any;
      orderQty: number;
      unit: string;
      cropName: string;
      cropId: any;
    }> = [];

    await session.withTransaction(async () => {
      createdOrders.length = 0;
      ordersToNotify.length = 0;

      if (appliedCouponCode) {
        const redeemed = await redeemCoupon(appliedCouponCode, buyerId, session);
        if (!redeemed) {
          throw new CouponError('Coupon usage limit reached or already used by you');
        }
      }

      for (const item of validatedItems) {
        const itemShareRatio = item.itemBaseAmount / totalBaseAmount;
        const itemDiscount = Math.round(totalDiscountAmount * itemShareRatio * 100) / 100;

        const { order } = await createOrderInSession(
          {
            buyerId,
            cropId: item.crop._id,
            quantity: item.orderQty,
            paymentMethod,
            couponCode: appliedCouponCode,
            discountAmount: itemDiscount,
            timelineEvent: {
              event: 'ORDER_CONFIRMED',
              description: 'Order confirmed. Farmer will prepare your order.',
            },
          },
          session,
        );

        createdOrders.push(order);
        ordersToNotify.push({
          order,
          farmerId: item.crop.farmerId,
          orderQty: item.orderQty,
          unit: item.crop.unit,
          cropName: item.crop.cropName,
          cropId: item.crop._id,
        });
      }
    });

    for (const info of ordersToNotify) {
      Notification.create({
        userId: info.farmerId,
        title: 'New Order Received',
        message: `You have a new order for ${info.orderQty} ${info.unit} of ${info.cropName}.`,
        type: 'order',
        relatedId: String(info.order._id),
        priority: 'high',
        actionUrl: `/farmer/orders/${info.order._id}`,
        data: { orderId: info.order._id, cropId: info.cropId, orderNumber: info.order.orderNumber, buyerId },
      }).catch((notifErr: unknown) => logger.error({ err: notifErr }, 'Failed to create order notification'));

      notifyOrderUpdate(info.order, 'order:created');
    }

    res.status(201).json({
      success: true,
      message: 'Cart checkout successful',
      orderIds: createdOrders.map((o) => String(o._id)),
      orders: createdOrders,
    });
  } catch (error) {
    next(error);
  } finally {
    await session.endSession();
  }
}

export async function getOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { status } = req.query as Record<string, string>;
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 50 });
    const query: Record<string, unknown> = {};

    if (req.user!.role === 'farmer') query.farmerId = req.user!._id;
    else if (req.user!.role === 'buyer') query.buyerId = req.user!._id;
    if (typeof status === 'string' && Object.values(OrderStatus).includes(status as OrderStatus)) {
      query.orderStatus = status;
    }

    const [orders, total] = await Promise.all([
      Order.find(query).lean()
        .populate('cropId', 'cropName images price unit')
        .populate('buyerId', 'firstName lastName name phone email city state')
        .populate('farmerId', 'firstName lastName name phone farmName city state')
        .skip(skip)
        .limit(limit)
        .sort({ createdAt: -1 }),
      Order.countDocuments(query),
    ]);

    res.status(200).json({
      success: true,
      orders,
      data: orders,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    next(error);
  }
}

export async function getOrderById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const order = await Order.findById(req.params.id).lean()
      .populate('cropId')
      .populate('buyerId', 'firstName lastName name phone email city state profilePicture avatar')
      .populate('farmerId', 'firstName lastName name phone farmName city state profilePicture avatar');

    if (!order) {
      sendError(res, 'Order not found', 404);
      return;
    }

    const buyerId = (order.buyerId as any)?._id || order.buyerId;
    const farmerId = (order.farmerId as any)?._id || order.farmerId;
    const isBuyer = buyerId ? buyerId.toString() === req.user!._id.toString() : false;
    const isFarmer = farmerId ? farmerId.toString() === req.user!._id.toString() : false;
    const isAdmin = req.user!.role === 'admin';
    if (!isBuyer && !isFarmer && !isAdmin) {
      sendError(res, 'Not authorized to view this order', 403);
      return;
    }
    res.status(200).json({ success: true, order, data: order });
  } catch (error) {
    next(error);
  }
}

export async function updateOrderStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { status, paymentRecorded } = req.body as { status: OrderStatus; paymentRecorded?: boolean };
    if (!VALID_STATUSES.includes(status)) {
      sendError(res, `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}`, 400);
      return;
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      sendError(res, 'Order not found', 404);
      return;
    }

    const isFarmer = order.farmerId.toString() === req.user!._id.toString();
    const isBuyer = order.buyerId.toString() === req.user!._id.toString();
    const isAdmin = req.user!.role === 'admin';

    const isBuyerTransition = isBuyer
      && order.orderStatus === OrderStatus.ReadyForPickup
      && BUYER_ALLOWED_TARGET_STATUSES.includes(status);
    if (!isFarmer && !isAdmin && !isBuyerTransition) {
      sendError(res, 'Not authorized to update this order status', 403);
      return;
    }

    if (!VALID_TRANSITIONS[order.orderStatus]?.includes(status)) {
      sendError(res, `Cannot transition from "${order.orderStatus}" to "${status}"`, 400);
      return;
    }

    if (status === OrderStatus.Completed) {
      const isCodPaid = order.paymentMethod === PaymentMethod.Cod && (paymentRecorded === true || order.paymentStatus === PaymentStatus.Completed);
      const isRazorpayPaid = order.paymentMethod === PaymentMethod.Razorpay && order.paymentStatus === PaymentStatus.Completed;

      if (!isCodPaid && !isRazorpayPaid) {
        sendError(
          res,
          order.paymentMethod === PaymentMethod.Cod
            ? 'Cannot complete COD order without recorded payment'
            : 'Cannot complete order: Razorpay payment has not been completed',
          400,
        );
        return;
      }

      order.completedAt = new Date();
      order.paymentStatus = PaymentStatus.Completed;
    }

    order.orderStatus = status;
    order.timeline.push({ event: status.toUpperCase(), description: STATUS_DESCRIPTIONS[status] || `Order status updated to ${status}`, timestamp: new Date() });

    await order.save();

    if (status === OrderStatus.Completed) {
      await recordCropCompletion(order);
    }

    try {
      await Notification.create({
        userId: order.buyerId, title: 'Order Status Updated', message: `Your order #${order.orderNumber} is now "${status}". ${STATUS_DESCRIPTIONS[status] || ''}`,
        type: 'order', relatedId: String(order._id), priority: 'medium', actionUrl: `/buyer/orders/${order._id}`,
        data: { orderId: order._id, orderNumber: order.orderNumber, status },
      });
    } catch (notifErr) {
      logger.error({ err: notifErr }, 'Failed to create status notification');
    }

    notifyOrderUpdate(order, 'order:statusUpdated');
    res.status(200).json({ success: true, message: `Order status updated to "${status}"`, order, data: order });
  } catch (error) {
    next(error);
  }
}

export async function addOrderReview(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { rating, review: reviewText } = req.body as { rating: number; review: string };
    const order = await Order.findById(req.params.id);
    if (!order) {
      sendError(res, 'Order not found', 404);
      return;
    }
    if (order.buyerId.toString() !== req.user!._id.toString()) {
      sendError(res, 'Only the buyer can review this order', 403);
      return;
    }
    if (order.orderStatus !== OrderStatus.Completed) {
      sendError(res, 'Can only review completed orders', 400);
      return;
    }
    order.review = { rating, comment: reviewText, reviewedAt: new Date() };
    await order.save();
    res.status(200).json({ message: 'Review added successfully', order });
  } catch (error) {
    next(error);
  }
}

export async function cancelOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { cancellationReason } = req.body as { cancellationReason: string };
    const order = await Order.findById(req.params.id);
    if (!order) {
      sendError(res, 'Order not found', 404);
      return;
    }

    const isBuyer = order.buyerId.toString() === req.user!._id.toString();
    const isFarmer = order.farmerId.toString() === req.user!._id.toString();
    const isAdmin = req.user!.role === 'admin';
    if (!isBuyer && !isFarmer && !isAdmin) {
      sendError(res, 'Not authorized to cancel this order', 403);
      return;
    }
    if ([OrderStatus.Completed, OrderStatus.Cancelled].includes(order.orderStatus)) {
      sendError(res, `Cannot cancel an order that is already "${order.orderStatus}"`, 400);
      return;
    }
    if (!cancellationReason || cancellationReason.trim().length < 5) {
      sendError(res, 'Please provide a valid cancellation reason (at least 5 characters)', 400);
      return;
    }

    const cancelledBy: CancelledBy = isAdmin ? CancelledBy.Admin : isFarmer ? CancelledBy.Farmer : CancelledBy.Buyer;
    order.orderStatus = OrderStatus.Cancelled;
    order.cancellationReason = cancellationReason.trim();
    order.cancelledBy = cancelledBy;
    order.cancelledAt = new Date();
    order.timeline.push({ event: 'CANCELLED', description: `Order cancelled by ${cancelledBy}. Reason: ${cancellationReason.trim()}`, timestamp: new Date() });

    if (
      order.paymentMethod === PaymentMethod.Razorpay &&
      order.paymentStatus === PaymentStatus.Completed &&
      order.razorpayPaymentId &&
      !order.refundId
    ) {
      if (isRazorpayConfigured()) {
        const razorpay = getRazorpayInstance();
        if (razorpay) {
          const refundResponse = await (razorpay.payments as any).refund(order.razorpayPaymentId, {
            amount: Math.round(order.totalAmount * 100),
            notes: {
              orderId: String(order._id),
              orderNumber: order.orderNumber,
              reason: cancellationReason.trim(),
            },
          });
          order.refundId = refundResponse?.id || `rfnd_${Date.now()}`;
        }
      }
      order.paymentStatus = PaymentStatus.Refunded;
      order.timeline.push({
        event: 'PAYMENT_REFUNDED',
        description: `Refund initiated via Razorpay (Refund ID: ${order.refundId || 'pending'})`,
        timestamp: new Date(),
      });
    }
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await order.save({ session });

        const cropForCancel = await CropListing.findById(order.cropId).session(session);
        const wasActive = cropForCancel?.status === CropStatus.Active || cropForCancel?.status === CropStatus.SoldOut;
        const restoreSet: Record<string, unknown> = {};
        if (wasActive) {
          restoreSet.availability = CropAvailability.Available;
          restoreSet.status = CropStatus.Active;
        }
        await CropListing.findByIdAndUpdate(
          order.cropId,
          {
            $inc: { quantity: order.quantity, sold: -order.quantity },
            ...(Object.keys(restoreSet).length > 0 ? { $set: restoreSet } : {}),
          },
          { session }
        );
      });
    } finally {
      await session.endSession();
    }

    const notifyUserId = isFarmer ? order.buyerId : order.farmerId;
    try {
      await Notification.create({
        userId: notifyUserId, title: 'Order Cancelled', message: `Order #${order.orderNumber} for "${order.cropName}" has been cancelled. Reason: ${cancellationReason.trim()}`,
        type: 'order', relatedId: String(order._id), priority: 'high',
        actionUrl: isFarmer ? `/buyer/orders/${order._id}` : `/farmer/orders/${order._id}`,
        data: { orderId: order._id, orderNumber: order.orderNumber, cancelledBy, reason: cancellationReason.trim() },
      });
    } catch (notifErr) {
      logger.error({ err: notifErr }, 'Failed to create cancel notification');
    }

    notifyOrderUpdate(order, 'order:cancelled');
    res.status(200).json({ message: 'Order cancelled successfully', order });
  } catch (error) {
    next(error);
  }
}

export async function getOrderStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    
    const order = await Order.findById(req.params.id).lean().select('orderStatus orderNumber timeline buyerId farmerId');
    if (!order) {
      sendError(res, 'Order not found', 404);
      return;
    }
    const isBuyer = (order.buyerId as unknown as { toString(): string }).toString() === req.user!._id.toString();
    const isFarmer = (order.farmerId as unknown as { toString(): string }).toString() === req.user!._id.toString();
    const isAdmin = req.user!.role === UserRole.Admin;
    if (!isBuyer && !isFarmer && !isAdmin) {
      sendError(res, 'Not authorized to view this order status', 403);
      return;
    }
    res.status(200).json({ status: order.orderStatus, orderNumber: order.orderNumber, timeline: order.timeline });
  } catch (error) {
    next(error);
  }
}

export async function trackOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    
    const raw = await Order.findById(req.params.id).lean().select('buyerId farmerId');
    if (!raw) {
      sendError(res, 'Order not found', 404);
      return;
    }
    const isBuyer = (raw.buyerId as unknown as { toString(): string }).toString() === req.user!._id.toString();
    const isFarmer = (raw.farmerId as unknown as { toString(): string }).toString() === req.user!._id.toString();
    const isAdmin = req.user!.role === UserRole.Admin;
    if (!isBuyer && !isFarmer && !isAdmin) {
      sendError(res, 'Not authorized to track this order', 403);
      return;
    }

    const order = await Order.findById(req.params.id).lean()
      .select('orderNumber orderStatus timeline pickupLocation farmerContact buyerContact cropName quantity unitPrice totalAmount')
      .populate('farmerId', 'firstName lastName name phone farmName')
      .populate('buyerId', 'firstName lastName name phone');
    res.status(200).json({ order });
  } catch (error) {
    next(error);
  }
}

export async function getOrderStats(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query: Record<string, unknown> = {};
    if (req.user!.role === 'farmer') query.farmerId = req.user!._id;
    else if (req.user!.role === 'buyer') query.buyerId = req.user!._id;

    // Single aggregation pass instead of 5 separate DB round-trips
    const [agg] = await Order.aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          completedOrders: { $sum: { $cond: [{ $eq: ['$orderStatus', OrderStatus.Completed] }, 1, 0] } },
          pendingOrders: {
            $sum: {
              $cond: [
                { $in: ['$orderStatus', [OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.ReadyForPickup, OrderStatus.PickedUp]] },
                1,
                0,
              ],
            },
          },
          cancelledOrders: { $sum: { $cond: [{ $eq: ['$orderStatus', OrderStatus.Cancelled] }, 1, 0] } },
          totalRevenue: {
            $sum: { $cond: [{ $eq: ['$orderStatus', OrderStatus.Completed] }, { $ifNull: ['$totalAmount', 0] }, 0] },
          },
        },
      },
    ]);

    const stats = agg ?? {
      totalOrders: 0,
      completedOrders: 0,
      pendingOrders: 0,
      cancelledOrders: 0,
      totalRevenue: 0,
    };

    res.status(200).json({
      stats: {
        totalOrders: stats.totalOrders,
        completedOrders: stats.completedOrders,
        pendingOrders: stats.pendingOrders,
        cancelledOrders: stats.cancelledOrders,
        totalRevenue: stats.totalRevenue,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function denyOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { denialReason } = req.body as { denialReason: string };
    const order = await Order.findById(req.params.id);
    if (!order) {
      sendError(res, 'Order not found', 404);
      return;
    }
    if (order.farmerId.toString() !== req.user!._id.toString()) {
      sendError(res, 'Not authorized to deny this order', 403);
      return;
    }
    if ([OrderStatus.Completed, OrderStatus.Cancelled].includes(order.orderStatus)) {
      sendError(res, `Cannot deny an order that is already "${order.orderStatus}"`, 400);
      return;
    }
    if (!denialReason || denialReason.trim().length < 5) {
      sendError(res, 'Please provide a valid denial reason (at least 5 characters)', 400);
      return;
    }

    order.orderStatus = OrderStatus.Cancelled;
    order.cancellationReason = `Denied by farmer: ${denialReason.trim()}`;
    order.cancelledBy = CancelledBy.Farmer;
    order.cancelledAt = new Date();
    order.timeline.push({ event: 'DENIED', description: `Order denied by farmer. Reason: ${denialReason.trim()}`, timestamp: new Date() });

    if (
      order.paymentMethod === PaymentMethod.Razorpay &&
      order.paymentStatus === PaymentStatus.Completed &&
      order.razorpayPaymentId &&
      !order.refundId
    ) {
      if (isRazorpayConfigured()) {
        const razorpay = getRazorpayInstance();
        if (razorpay) {
          const refundResponse = await (razorpay.payments as any).refund(order.razorpayPaymentId, {
            amount: Math.round(order.totalAmount * 100),
            notes: {
              orderId: String(order._id),
              orderNumber: order.orderNumber,
              reason: `Denied by farmer: ${denialReason.trim()}`,
            },
          });
          order.refundId = refundResponse?.id || `rfnd_${Date.now()}`;
        }
      }
      order.paymentStatus = PaymentStatus.Refunded;
      order.timeline.push({
        event: 'PAYMENT_REFUNDED',
        description: `Refund initiated via Razorpay (Refund ID: ${order.refundId || 'pending'})`,
        timestamp: new Date(),
      });
    }
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await order.save({ session });

        const cropForDeny = await CropListing.findById(order.cropId).session(session);
        const wasActiveForDeny = cropForDeny?.status === CropStatus.Active || cropForDeny?.status === CropStatus.SoldOut;
        const denyRestoreSet: Record<string, unknown> = {};
        if (wasActiveForDeny) {
          denyRestoreSet.availability = CropAvailability.Available;
          denyRestoreSet.status = CropStatus.Active;
        }
        await CropListing.findByIdAndUpdate(
          order.cropId,
          {
            $inc: { quantity: order.quantity, sold: -order.quantity },
            ...(Object.keys(denyRestoreSet).length > 0 ? { $set: denyRestoreSet } : {}),
          },
          { session }
        );
      });
    } finally {
      await session.endSession();
    }

    try {
      await Notification.create({
        userId: order.buyerId, title: 'Order Denied by Farmer', message: `Your order #${order.orderNumber} for "${order.cropName}" has been denied by the farmer. Reason: ${denialReason.trim()}`,
        type: 'order', relatedId: String(order._id), priority: 'high', actionUrl: `/buyer/orders/${order._id}`,
        data: { orderId: order._id, orderNumber: order.orderNumber, deniedBy: 'farmer', reason: denialReason.trim() },
      });
    } catch (notifErr) {
      logger.error({ err: notifErr }, 'Failed to create denial notification');
    }

    notifyOrderUpdate(order, 'order:cancelled');
    res.status(200).json({ message: 'Order denied successfully', order });
  } catch (error) {
    next(error);
  }
}

export async function markOrderReceived(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      sendError(res, 'Order not found', 404);
      return;
    }
    if (order.buyerId.toString() !== req.user!._id.toString()) {
      sendError(res, 'Not authorized to mark this order as received', 403);
      return;
    }
    if (order.orderStatus !== OrderStatus.PickedUp) {
      sendError(res, `Order must be in "picked_up" status to mark as received. Current status: "${order.orderStatus}"`, 400);
      return;
    }

    order.orderStatus = OrderStatus.Completed;
    order.completedAt = new Date();
    order.paymentStatus = PaymentStatus.Completed;
    order.timeline.push({ event: 'RECEIVED', description: 'Order marked as received by buyer', timestamp: new Date() });
    await order.save();

    await recordCropCompletion(order);

    try {
      await Notification.create({
        userId: order.farmerId, title: 'Order Received', message: `Order #${order.orderNumber} for "${order.cropName}" has been marked as received by the buyer. Payment of ₹${order.totalAmount} is now due.`,
        type: 'order', relatedId: String(order._id), priority: 'high', actionUrl: `/farmer/orders/${order._id}`,
        data: { orderId: order._id, orderNumber: order.orderNumber, status: 'completed' },
      });
    } catch (notifErr) {
      logger.error({ err: notifErr }, 'Failed to create received notification');
    }

    notifyOrderUpdate(order, 'order:statusUpdated');
    res.status(200).json({ message: 'Order marked as received successfully', order });
  } catch (error) {
    next(error);
  }
}

export async function markCODPaymentReceived(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const { notes } = req.body as { notes?: string };
    const order = await Order.findById(id);

    if (!order) { sendError(res, 'Order not found', 404); return; }

    if (req.user!.role !== UserRole.Admin && order.farmerId.toString() !== req.user!._id.toString()) {
      sendError(res, 'Not authorized', 403);
      return;
    }

    if (order.paymentMethod !== PaymentMethod.Cod) {
      sendError(res, 'Order is not a COD order', 400);
      return;
    }

    const allowedStatuses: OrderStatus[] = [OrderStatus.PickedUp, OrderStatus.Completed];
    if (!allowedStatuses.includes(order.orderStatus)) {
      sendError(
        res,
        `COD payment can only be marked on orders in '${OrderStatus.PickedUp}' or '${OrderStatus.Completed}' status. Current status: '${order.orderStatus}'`,
        400,
      );
      return;
    }

    order.paymentStatus = PaymentStatus.Completed;
    order.timeline.push({
      event: 'PAYMENT_RECEIVED',
      description: `COD payment received${notes ? ': ' + notes : ''}`,
      timestamp: new Date(),
    });

    await order.save();
    res.status(200).json({ success: true, message: 'COD payment marked as received', order });
  } catch (error) {
    next(error);
  }
}

export async function getCODPaymentStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const order = await Order.findById(id).select('paymentStatus paymentMethod totalAmount');
    if (!order) { sendError(res, 'Order not found', 404); return; }
    res.status(200).json({ success: true, paymentStatus: order.paymentStatus, paymentMethod: order.paymentMethod, amount: order.totalAmount });
  } catch (error) {
    next(error);
  }
}

export async function getPendingCODPayments(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const farmerId = req.user!._id;
    const orders = await Order.find({
      farmerId,
      paymentMethod: PaymentMethod.Cod,
      paymentStatus: { $ne: PaymentStatus.Completed }
    }).sort({ createdAt: -1 });
    
    res.status(200).json({ success: true, data: orders });
  } catch (error) {
    next(error);
  }
}
