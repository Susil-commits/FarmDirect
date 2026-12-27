import mongoose from 'mongoose';
import Order from '../models/Order.js';
import CropListing from '../models/CropListing.js';
import Notification from '../models/Notification.js';
import { getRazorpayInstance, isRazorpayConfigured } from '../config/razorpay.js';
import { notifyOrderUpdate } from '../socket/eventHandlers.js';
import logger from '../utils/logger.js';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  CropStatus,
  CropAvailability,
} from '../types/enums.js';

let intervalHandle: NodeJS.Timeout | null = null;
let startupTimeoutHandle: NodeJS.Timeout | null = null;
let isReconciling = false;

async function expireOrderAndRestoreStock(orderId: any): Promise<void> {
  const session = await mongoose.startSession();
  let cancelledOrder: any = null;
  try {
    await session.withTransaction(async () => {
      const order = await Order.findOneAndUpdate(
        {
          _id: orderId,
          orderStatus: { $ne: OrderStatus.Cancelled },
          paymentStatus: PaymentStatus.Pending,
        },
        {
          $set: {
            orderStatus: OrderStatus.Cancelled,
            paymentStatus: PaymentStatus.Failed,
            cancellationReason: 'Payment window expired without completion',
            cancelledAt: new Date(),
          },
          $push: {
            timeline: {
              event: 'PAYMENT_EXPIRED',
              description: 'Payment window expired without completion',
              timestamp: new Date(),
            },
          },
        },
        { new: true, session }
      );

      if (order) {
        cancelledOrder = order;
        const crop = await CropListing.findById(order.cropId).session(session);
        const wasActive = crop?.status === CropStatus.Active || crop?.status === CropStatus.SoldOut;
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
      }
    });
  } finally {
    await session.endSession();
  }

  if (cancelledOrder) {
    try {
      notifyOrderUpdate(cancelledOrder, 'order:cancelled');
    } catch {
      // socket error ignored
    }
  }
}

export async function reconcilePendingRazorpayPayments(): Promise<void> {
  if (isReconciling) return;
  if (!isRazorpayConfigured()) return;
  const razorpay = getRazorpayInstance();
  if (!razorpay) return;

  isReconciling = true;
  try {
    const cutoffRecent = new Date(Date.now() - 15 * 60 * 1000); // at least 15 min old for orders with razorpayOrderId
    const cutoffNoRazorpay = new Date(Date.now() - 30 * 60 * 1000); // at least 30 min old for orders without razorpayOrderId
    const cutoffOldest = new Date(Date.now() - 24 * 60 * 60 * 1000); // within last 24h

    const pendingOrders = await Order.find({
      paymentMethod: PaymentMethod.Razorpay,
      paymentStatus: PaymentStatus.Pending,
      orderStatus: { $ne: OrderStatus.Cancelled },
      createdAt: { $gte: cutoffOldest },
      $or: [
        {
          razorpayOrderId: { $exists: true, $nin: ['', null] },
          createdAt: { $lte: cutoffRecent },
        },
        {
          $or: [
            { razorpayOrderId: { $exists: false } },
            { razorpayOrderId: null },
            { razorpayOrderId: '' },
          ],
          createdAt: { $lte: cutoffNoRazorpay },
        },
      ],
    })
      .sort({ createdAt: 1 })
      .limit(50);

    if (pendingOrders.length === 0) return;

    for (const order of pendingOrders) {
      try {
        if (!order.razorpayOrderId) {
          // Orders with no razorpayOrderId older than 30 min are expired
          await expireOrderAndRestoreStock(order._id);
          continue;
        }

        // Fetch payments for this Razorpay order
        const paymentsResponse = await razorpay.orders.fetchPayments(order.razorpayOrderId) as any;
        const items = paymentsResponse?.items || [];

        const capturedPayment = items.find((p: any) => p.status === 'captured');

        if (capturedPayment) {
          // Atomically update order to Completed
          const updated = await Order.findOneAndUpdate(
            { _id: order._id, paymentStatus: { $ne: PaymentStatus.Completed } },
            {
              $set: {
                paymentStatus: PaymentStatus.Completed,
                razorpayPaymentId: capturedPayment.id,
              },
              $push: {
                timeline: {
                  event: 'PAYMENT_COMPLETED',
                  description: 'Payment reconciled via background Razorpay sync',
                  timestamp: new Date(),
                },
              },
            },
            { new: true }
          );

          if (updated) {
            try {
              await Notification.create({
                userId: updated.farmerId,
                title: 'Payment Reconciled',
                message: `Payment of ₹${updated.totalAmount} reconciled for order #${updated.orderNumber} (${updated.cropName}).`,
                type: 'order',
                relatedId: String(updated._id),
                priority: 'high',
                actionUrl: `/farmer/orders/${updated._id}`,
                data: { orderId: updated._id, orderNumber: updated.orderNumber, paymentMethod: 'razorpay' },
              });
              notifyOrderUpdate(updated, 'order:statusUpdated');
            } catch (nErr) {
              console.error('[ReconciliationWorker] Notification error:', nErr);
            }
          }
        } else if (order.createdAt < new Date(Date.now() - 6 * 60 * 60 * 1000)) {
          // If older than 6 hours and no successful payment, mark as expired/failed and restore stock in transaction
          await expireOrderAndRestoreStock(order._id);
        }
      } catch (err: any) {
        logger.warn({ orderId: order._id, err: err?.message || err }, '[ReconciliationWorker] Failed to reconcile order');
      }
    }
  } catch (error: any) {
    logger.error({ err: error?.message || error }, '[ReconciliationWorker] Error during payment reconciliation run');
  } finally {
    isReconciling = false;
  }
}

export function startPaymentReconciliationWorker(intervalMs = 15 * 60 * 1000): void {
  if (intervalHandle) return;
  // Run initial reconciliation shortly after startup (after 30s)
  startupTimeoutHandle = setTimeout(() => {
    startupTimeoutHandle = null;
    reconcilePendingRazorpayPayments().catch(() => {});
  }, 30000);
  startupTimeoutHandle.unref();

  intervalHandle = setInterval(() => {
    reconcilePendingRazorpayPayments().catch(() => {});
  }, intervalMs);
  intervalHandle.unref();

  logger.info('[ReconciliationWorker] Razorpay payment reconciliation worker scheduled (every 15m)');
}

export function stopPaymentReconciliationWorker(): void {
  if (startupTimeoutHandle) {
    clearTimeout(startupTimeoutHandle);
    startupTimeoutHandle = null;
  }
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
