import CropListing from '../models/CropListing.js';
import Order from '../models/Order.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { sendError } from '../utils/apiResponse.js';
import { OrderStatus, CropStatus, ListingApprovalStatus, CropCategory } from '../types/enums.js';
import { evaluateFarmerSmartLowStock } from '../services/inventoryService.js';
import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';

function calculatePerformanceScore(crop: { rating?: number; views?: number; sold?: number }, _orderCount: number): number {
  let score = 0;
  score += (crop.rating || 0) * 8;
  const conversionRate = (crop.views ?? 0) > 0 ? (crop.sold ?? 0) / (crop.views ?? 1) : 0;
  score += Math.min(conversionRate * 100, 30);
  score += Math.min(((crop.sold ?? 0) / 100) * 30, 30);
  return Math.min(Math.round(score), 100);
}

function getStartDate(period: string): Date {
  const now = new Date();
  const start = new Date();
  switch (period) {
    case 'week': start.setDate(now.getDate() - 7); break;
    case 'year': start.setFullYear(now.getFullYear() - 1); break;
    case 'month':
    default: start.setMonth(now.getMonth() - 1);
  }
  return start;
}

export async function getDashboardStats(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const farmerId = req.user!._id;

    const [cropStats, orderStats] = await Promise.all([
      CropListing.aggregate([
        { $match: { farmerId } },
        {
          $group: {
            _id: null,
            totalCrops: { $sum: 1 },
            totalActiveListing: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
            totalApprovedListing: { $sum: { $cond: [{ $eq: ['$listingApprovalStatus', 'approved'] }, 1, 0] } },
            totalPendingListing: { $sum: { $cond: [{ $eq: ['$listingApprovalStatus', 'pending'] }, 1, 0] } },
            totalRejectedListing: { $sum: { $cond: [{ $eq: ['$listingApprovalStatus', 'rejected'] }, 1, 0] } },
            totalInventory: { $sum: '$quantity' },
            lowStockItems: {
              $sum: { $cond: [{ $lte: ['$quantity', '$lowStockThreshold'] }, 1, 0] },
            },
            soldOut: { $sum: { $cond: [{ $eq: ['$status', 'soldOut'] }, 1, 0] } },
            totalUnitsSold: { $sum: '$sold' },
            avgRating: { $avg: '$rating' },
          },
        },
      ]),
      Order.aggregate([
        { $match: { farmerId } },
        {
          $group: {
            _id: null,
            totalOrdersReceived: { $sum: 1 },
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
              $sum: { $cond: [{ $eq: ['$orderStatus', OrderStatus.Completed] }, '$totalAmount', 0] },
            },
          },
        },
      ]),
    ]);

    const c = cropStats[0] ?? {};
    const o = orderStats[0] ?? {};

    const stats = {
      totalActiveListing: c.totalActiveListing ?? 0,
      totalApprovedListing: c.totalApprovedListing ?? 0,
      totalPendingListing: c.totalPendingListing ?? 0,
      totalRejectedListing: c.totalRejectedListing ?? 0,
      totalCrops: c.totalCrops ?? 0,
      totalRevenue: o.totalRevenue ?? 0,
      totalOrdersReceived: o.totalOrdersReceived ?? 0,
      completedOrders: o.completedOrders ?? 0,
      pendingOrders: o.pendingOrders ?? 0,
      cancelledOrders: o.cancelledOrders ?? 0,
      totalInventory: c.totalInventory ?? 0,
      lowStockItems: c.lowStockItems ?? 0,
      soldOut: c.soldOut ?? 0,
      averageRating: c.avgRating != null ? Number(c.avgRating.toFixed(2)) : 0,
      totalUnitsSold: c.totalUnitsSold ?? 0,
    };
    res.status(200).json({ success: true, data: stats });
  } catch (error) {
    next(error);
  }
}

export async function getCropAnalytics(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const farmerId = req.user!._id;
    const { period = 'month' } = req.query as Record<string, string>;
    const startDate = getStartDate(period);
    const now = new Date();

    const [orders, crops] = await Promise.all([
      Order.find({ farmerId, createdAt: { $gte: startDate, $lte: now } })
        .select('cropId orderStatus totalAmount')
        .lean(),
      CropListing.find({ farmerId })
        .select('cropName category price rating totalReviews views sold quantity status')
        .lean(),
    ]);

    // Pre-aggregate orders by cropId in O(orders) instead of O(crops * orders)
    const orderStatsByCrop = new Map<string, { received: number; completed: number; revenue: number }>();
    for (const o of orders) {
      const key = String(o.cropId);
      let entry = orderStatsByCrop.get(key);
      if (!entry) {
        entry = { received: 0, completed: 0, revenue: 0 };
        orderStatsByCrop.set(key, entry);
      }
      entry.received++;
      if (o.orderStatus === OrderStatus.Completed) {
        entry.completed++;
        entry.revenue += o.totalAmount || 0;
      }
    }

    const analytics = crops.map((crop) => {
      const stat = orderStatsByCrop.get(String(crop._id)) ?? { received: 0, completed: 0, revenue: 0 };
      return {
        cropId: crop._id, cropName: crop.cropName, category: crop.category, price: crop.price,
        rating: crop.rating, reviews: crop.totalReviews, views: crop.views,
        unitsSold: crop.sold, ordersReceived: stat.received,
        totalRevenue: stat.revenue,
        avgOrderValue: stat.completed > 0 ? (stat.revenue / stat.completed).toFixed(2) : 0,
        conversionRate: (crop.views ?? 0) > 0 ? (((crop.sold ?? 0) / (crop.views ?? 1)) * 100).toFixed(2) : 0,
        currentQuantity: crop.quantity, status: crop.status,
        performanceScore: calculatePerformanceScore(crop, stat.received),
      };
    });
    analytics.sort((a, b) => b.totalRevenue - a.totalRevenue);

    res.status(200).json({
      success: true, period, data: analytics,
      summary: {
        totalCrops: crops.length,
        totalRevenue: analytics.reduce((sum, a) => sum + a.totalRevenue, 0),
        totalOrders: orders.length,
        avgConversionRate: analytics.length > 0 ? (analytics.reduce((sum, a) => sum + parseFloat(String(a.conversionRate)), 0) / analytics.length).toFixed(2) : 0,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getRevenueAnalytics(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const farmerId = req.user!._id;
    const { period = 'month' } = req.query as Record<string, string>;
    const now = new Date();
    const startDate = getStartDate(period);
    let groupBy = '%Y-%m-%d';
    if (period === 'year') groupBy = '%Y-%m';

    const revenueData = await Order.aggregate([
      { $match: { farmerId, createdAt: { $gte: startDate, $lte: now }, orderStatus: OrderStatus.Completed } },
      { $group: { _id: { $dateToString: { format: groupBy, date: '$createdAt' } }, revenue: { $sum: '$totalAmount' }, orders: { $sum: 1 }, units: { $sum: '$quantity' } } },
      { $sort: { _id: 1 } },
    ]);

    const chartData = revenueData.map((item) => ({ date: item._id, revenue: item.revenue, orders: item.orders, units: item.units }));
    const totals = {
      totalRevenue: chartData.reduce((sum, item) => sum + item.revenue, 0),
      totalOrders: chartData.reduce((sum, item) => sum + item.orders, 0),
      totalUnits: chartData.reduce((sum, item) => sum + item.units, 0),
      avgDailyRevenue: (chartData.reduce((sum, item) => sum + item.revenue, 0) / (chartData.length || 1)).toFixed(2),
    };
    res.status(200).json({ success: true, period, data: chartData, totals });
  } catch (error) {
    next(error);
  }
}

export async function getLowStockItems(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const farmerId = req.user!._id;
    const lowStockItems = await CropListing.find({ farmerId, $expr: { $lte: ['$quantity', '$lowStockThreshold'] } })
      .select('cropName category quantity lowStockThreshold price status').sort({ quantity: 1 }).lean();
    res.status(200).json({ success: true, count: lowStockItems.length, data: lowStockItems });
  } catch (error) {
    next(error);
  }
}

export async function getSmartLowStockItems(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const farmerId = req.user!._id;
    const items = await evaluateFarmerSmartLowStock(farmerId, false);
    res.status(200).json({ success: true, count: items.length, data: items });
  } catch (error) {
    next(error);
  }
}

export async function updateLowStockThreshold(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { cropId, threshold } = req.body as { cropId?: unknown; threshold?: unknown };
    const farmerId = req.user!._id;
    if (!cropId || typeof cropId !== 'string' || !mongoose.isValidObjectId(cropId) || typeof threshold !== 'number') {
      sendError(res, 'Valid cropId and numeric threshold are required', 400);
      return;
    }
    if (threshold < 0 || !Number.isFinite(threshold)) {
      sendError(res, 'Threshold cannot be negative', 400);
      return;
    }
    const safeCropId = new mongoose.Types.ObjectId(cropId);

    const crop = await CropListing.findOneAndUpdate(
      { _id: safeCropId, farmerId },
      { $set: { lowStockThreshold: Math.floor(threshold) } },
      { new: true, runValidators: true },
    );
    if (!crop) { sendError(res, 'Crop not found or you are not authorized to modify it', 403); return; }
    res.status(200).json({ success: true, message: 'Low stock threshold updated successfully', data: crop });
  } catch (error) {
    next(error);
  }
}

export async function getCategoryBreakdown(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const farmerId = req.user!._id;
    const { period = 'month' } = req.query as Record<string, string>;
    const startDate = getStartDate(period);
    const now = new Date();

    const breakdown = await Order.aggregate([
      { $match: { farmerId, createdAt: { $gte: startDate, $lte: now }, orderStatus: OrderStatus.Completed } },
      {
        $lookup: {
          from: 'croplistings',
          localField: 'cropId',
          foreignField: '_id',
          as: 'crop',
          pipeline: [{ $project: { category: 1, rating: 1 } }],
        },
      },
      { $unwind: { path: '$crop', preserveNullAndEmptyArrays: false } },
      {
        $group: {
          _id: '$crop.category',
          count: { $sum: 1 },
          totalRevenue: { $sum: '$totalAmount' },
          totalSold: { $sum: '$quantity' },
          avgRating: { $avg: '$crop.rating' },
        },
      },
      { $sort: { totalRevenue: -1 } },
    ]);

    res.status(200).json({ success: true, period, data: breakdown });
  } catch (error) {
    next(error);
  }
}

export async function getTopPerformingCrops(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const farmerId = req.user!._id;
    const rawLimit = parseInt(String(req.query.limit ?? '10'), 10);
    const limit = isNaN(rawLimit) || rawLimit < 1 ? 10 : Math.min(rawLimit, 50);
    const topCrops = await CropListing.find({ farmerId }).select('cropName category price rating sold views quantity').sort({ sold: -1, views: -1 }).limit(limit).lean();
    const result = topCrops.map((crop) => ({
      ...crop, revenue: crop.price * (crop.sold || 0),
      conversionRate: (crop.views ?? 0) > 0 ? (((crop.sold ?? 0) / (crop.views ?? 1)) * 100).toFixed(2) : 0,
      performanceScore: calculatePerformanceScore(crop, crop.sold || 0),
    }));
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getExportTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const csvTemplate = `cropName,category,price,quantity,unit,description,discount
Example Tomato,Vegetables,50,100,kg,Fresh red tomatoes from farm,10
Example Carrot,Vegetables,30,200,kg,Organic carrots,5`;
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="crop-upload-template.csv"');
    res.send(csvTemplate);
  } catch (error) {
    next(error);
  }
}

interface BulkUploadError {
  row: number;
  error: string;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  const maxLineLen = Math.min(line.length, 4096);
  for (let i = 0; i < maxLineLen; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && i + 1 < maxLineLen && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export async function bulkUploadCrops(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const farmerId = req.user!._id;

    if (!req.file) {
      sendError(res, 'No file uploaded', 400);
      return;
    }

    const csvContent = req.file.buffer.toString('utf-8');
    const lines = csvContent.split('\n').filter((line) => line.trim());

    if (lines.length < 2) {
      sendError(res, 'CSV must have headers and at least one data row', 400);
      return;
    }

    const dataRowCount = lines.length - 1;
    if (dataRowCount > 1000) {
      sendError(res, 'File exceeds maximum limit of 1000 rows', 400);
      return;
    }

    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const requiredHeaders = ['cropname', 'category', 'price', 'quantity', 'description'];
    const missingHeaders = requiredHeaders.filter((h) => !headers.includes(h));
    if (missingHeaders.length > 0) {
      sendError(res, `Missing required headers: ${missingHeaders.join(', ')}`, 400);
      return;
    }

    const crops: Record<string, unknown>[] = [];
    const errors: BulkUploadError[] = [];

    const user = await User.findById(farmerId);
    if (!user) {
      sendError(res, 'User not found', 404);
      return;
    }

    for (let i = 1; i < Math.min(lines.length, 1001); i++) {
      const values = parseCsvLine(lines[i]);
      if (values.length < requiredHeaders.length) {
        errors.push({ row: i + 1, error: 'Insufficient columns' });
        continue;
      }
      const rowData: Record<string, string> = {};
      headers.forEach((header, index) => { rowData[header] = values[index] ?? ''; });

      if (!rowData.cropname || !rowData.category || !rowData.price || !rowData.quantity) {
        errors.push({ row: i + 1, error: 'Missing required fields' });
        continue;
      }

      const price = parseFloat(rowData.price);
      const quantity = parseInt(rowData.quantity, 10);
      const discount = rowData.discount !== undefined && rowData.discount !== '' ? parseFloat(rowData.discount) : 0;
      const normalizedCategory = rowData.category.toLowerCase().trim() as CropCategory;

      if (isNaN(price) || price <= 0) {
        errors.push({ row: i + 1, error: 'Price must be a positive number greater than 0' });
        continue;
      }
      if (isNaN(quantity) || quantity < 1) {
        errors.push({ row: i + 1, error: 'Quantity must be at least 1' });
        continue;
      }
      if (!Object.values(CropCategory).includes(normalizedCategory)) {
        errors.push({ row: i + 1, error: `Invalid category: ${rowData.category}. Allowed: ${Object.values(CropCategory).join(', ')}` });
        continue;
      }
      if (isNaN(discount) || discount < 0 || discount > 100) {
        errors.push({ row: i + 1, error: 'Discount must be between 0 and 100' });
        continue;
      }

      crops.push({
        farmerId,
        cropName: rowData.cropname,
        cropType: rowData.croptype || 'vegetables',
        category: normalizedCategory,
        price,
        quantity,
        description: rowData.description || 'No description provided',
        unit: rowData.unit || 'kg',
        discount,
        pickupLocation: rowData.pickuplocation || user.address || 'Location not provided',
        contactNumber: rowData.contactnumber || user.phone || 'Phone not provided',
        status: CropStatus.Active,
        listingApprovalStatus: ListingApprovalStatus.Pending,
      });
      if (crops.length >= 1000) break;
    }

    let insertedCount = 0;
    if (crops.length > 0) {
      const result = await CropListing.insertMany(crops, { ordered: false });
      insertedCount = result.length;
    }

    res.status(200).json({
      success: true,
      message: 'Bulk upload completed',
      summary: { total: lines.length - 1, inserted: insertedCount, failed: errors.length },
      errors: errors.slice(0, 50),
    });
  } catch (error) {
    const err = error as { name?: string; message?: string };
    if (err.name === 'MongoBulkWriteError') {
      sendError(res, 'Some crops failed to insert. Please check your data for duplicates or invalid values.', 400);
      return;
    }
    next(error);
  }
}
