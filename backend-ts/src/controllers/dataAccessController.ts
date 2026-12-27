import { asyncHandler } from '../utils/asyncHandler.js';
import { sendError } from '../utils/apiResponse.js';
import CropListing from '../models/CropListing.js';
import Order from '../models/Order.js';
import User from '../models/User.js';
import Wishlist from '../models/Wishlist.js';
import type { Request, Response } from 'express';
import mongoose, { type PipelineStage } from 'mongoose';
import { parsePagination } from '../utils/pagination.js';
import { getOrSetCache, CACHE_KEYS } from '../utils/cache.js';

function searchRegex(term: string): string {
  if (typeof term !== 'string') return '';
  return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 100);
}

export const getFarmerCrops = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const filter = { farmerId: req.user!._id };
  const [crops, total] = await Promise.all([
    CropListing.find(filter)
      .populate('farmerId', 'name email kycStatus')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    CropListing.countDocuments(filter),
  ]);
  res.status(200).json({
    success: true,
    count: crops.length,
    data: crops,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

export const getFarmerOrders = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const farmerId = req.user!._id;
  const filter = { farmerId };

  const [orders, total, statsAgg] = await Promise.all([
    Order.find(filter)
      .populate('buyerId', 'name email phone')
      .populate('cropId', 'cropName price')
      .populate('farmerId', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
    Order.aggregate([
      { $match: { farmerId: new mongoose.Types.ObjectId(String(farmerId)) } },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          completedOrders: { $sum: { $cond: [{ $eq: ['$orderStatus', 'completed'] }, 1, 0] } },
          pendingOrders: {
            $sum: {
              $cond: [
                { $in: ['$orderStatus', ['confirmed', 'preparing', 'ready_for_pickup', 'picked_up']] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
  ]);

  const s = statsAgg[0] ?? { totalOrders: 0, completedOrders: 0, pendingOrders: 0 };
  res.status(200).json({
    success: true,
    count: orders.length,
    data: orders,
    stats: {
      totalOrders: s.totalOrders,
      completedOrders: s.completedOrders,
      pendingOrders: s.pendingOrders,
    },
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

export const getFarmerEarnings = asyncHandler(async (req: Request, res: Response) => {
  const farmerId = new mongoose.Types.ObjectId(String(req.user!._id));
  const agg = await Order.aggregate([
    { $match: { farmerId, orderStatus: 'completed' } },
    {
      $group: {
        _id: null,
        totalEarnings: { $sum: { $ifNull: ['$totalAmount', 0] } },
        orderCount: { $sum: 1 },
      },
    },
  ]);

  const { totalEarnings = 0, orderCount = 0 } = agg[0] ?? {};
  res.status(200).json({
    success: true,
    data: {
      totalEarnings,
      orderCount,
      averagePerOrder: orderCount > 0 ? Math.round(totalEarnings / orderCount) : 0,
    },
  });
});

export const getBuyerApprovedCrops = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const pipeline: PipelineStage[] = [
    { $match: { listingApprovalStatus: 'approved' } },
    {
      $lookup: {
        from: 'users',
        localField: 'farmerId',
        foreignField: '_id',
        pipeline: [
          { $match: { kycStatus: 'verified' } },
          { $project: { name: 1, rating: 1, city: 1, state: 1, farmName: 1, profilePicture: 1 } },
        ],
        as: 'farmerDoc',
      },
    },
    { $unwind: '$farmerDoc' },
    { $addFields: { farmerId: '$farmerDoc' } },
    { $project: { farmerDoc: 0 } },
    { $sort: { createdAt: -1 } },
    {
      $facet: {
        data: [{ $skip: skip }, { $limit: limit }],
        meta: [{ $count: 'total' }],
      },
    },
  ];

  const [result] = await CropListing.aggregate(pipeline);
  const validCrops = result?.data ?? [];
  const total = result?.meta?.[0]?.total ?? 0;

  res.status(200).json({
    success: true,
    count: validCrops.length,
    total,
    pages: Math.ceil(total / limit),
    currentPage: page,
    data: validCrops,
  });
});

export const getBuyerOrders = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const buyerId = req.user!._id;
  const filter = { buyerId };

  const [orders, total, statsAgg] = await Promise.all([
    Order.find(filter)
      .populate('farmerId', 'name email phone rating')
      .populate('cropId', 'cropName price description')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
    Order.aggregate([
      { $match: { buyerId: new mongoose.Types.ObjectId(String(buyerId)) } },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          totalSpent: { $sum: { $ifNull: ['$totalAmount', 0] } },
          completedOrders: { $sum: { $cond: [{ $eq: ['$orderStatus', 'completed'] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const s = statsAgg[0] ?? { totalOrders: 0, totalSpent: 0, completedOrders: 0 };
  res.status(200).json({
    success: true,
    count: orders.length,
    data: orders,
    stats: {
      totalOrders: s.totalOrders,
      totalSpent: s.totalSpent,
      completedOrders: s.completedOrders,
    },
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

export const getBuyerWishlist = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const filter = { userId: req.user!._id };
  const [wishlist, total] = await Promise.all([
    Wishlist.find(filter).populate('cropId').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Wishlist.countDocuments(filter),
  ]);
  res.status(200).json({
    success: true,
    count: wishlist.length,
    data: wishlist,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

export const getPublicApprovedCrops = asyncHandler(async (req: Request, res: Response) => {
  const { search = '', category = '' } = req.query as Record<string, string>;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 50 });
  const match: Record<string, unknown> = { listingApprovalStatus: 'approved' };

  if (search && typeof search === 'string') {
    const cleanSearch = searchRegex(search);
    if (cleanSearch) {
      match.$or = [
        { cropName: { $regex: cleanSearch, $options: 'i' } },
        { description: { $regex: cleanSearch, $options: 'i' } },
      ];
    }
  }
  if (category && typeof category === 'string' && category.trim()) {
    match.category = category.trim().slice(0, 50);
  }

  const fetchCropsPage = async () => {
    const pipeline: PipelineStage[] = [
      { $match: match },
      {
        $lookup: {
          from: 'users',
          localField: 'farmerId',
          foreignField: '_id',
          pipeline: [
            { $match: { kycStatus: 'verified' } },
            { $project: { name: 1, rating: 1, city: 1, state: 1, farmName: 1, profilePicture: 1 } },
          ],
          as: 'farmerDoc',
        },
      },
      { $unwind: '$farmerDoc' },
      { $addFields: { farmerId: '$farmerDoc' } },
      { $project: { farmerDoc: 0 } },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          data: [{ $skip: skip }, { $limit: limit }],
          meta: [{ $count: 'total' }],
        },
      },
    ];

    const [result] = await CropListing.aggregate(pipeline);
    const validCrops = result?.data ?? [];
    const total = result?.meta?.[0]?.total ?? 0;

    return {
      success: true,
      count: validCrops.length,
      total,
      pages: Math.ceil(total / limit),
      currentPage: page,
      data: validCrops,
    };
  };

  // Use shared Redis singleflight cache for default page-1 queries so invalidation strategies work across replicas
  const isCacheable = !search && !category && page === 1 && limit === 20;
  const responseData = isCacheable
    ? await getOrSetCache(CACHE_KEYS.ALL_CROPS, fetchCropsPage, 120)
    : await fetchCropsPage();

  return res.status(200).json(responseData);
});

export const getPublicFarmerProfile = asyncHandler(async (req: Request, res: Response) => {
  const { farmerId } = req.params;
  if (!farmerId || !mongoose.isValidObjectId(farmerId)) return sendError(res, 'Invalid farmer ID', 400);
  const safeFarmerId = new mongoose.Types.ObjectId(farmerId);
  const farmer = await User.findOne({ _id: safeFarmerId, kycStatus: 'verified' })
    .select('name rating city state farmName profilePicture')
    .lean();
  if (!farmer) return sendError(res, 'Farmer not found or not verified', 404);

  const cropFilter = { farmerId: safeFarmerId, listingApprovalStatus: 'approved' };
  const [crops, cropCount] = await Promise.all([
    CropListing.find(cropFilter)
      .select('cropName price description quantity images')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    CropListing.countDocuments(cropFilter),
  ]);

  res.status(200).json({ success: true, data: { farmer, cropCount, crops } });
});

export const searchCrops = asyncHandler(async (req: Request, res: Response) => {
  const { q, sortBy = 'newest', priceMin = '0', priceMax = '10000' } = req.query as Record<string, string>;
  const { limit } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });

  const parsedMin = Number(priceMin);
  const parsedMax = Number(priceMax);
  const safeMin = Number.isFinite(parsedMin) && parsedMin >= 0 ? parsedMin : 0;
  const safeMax = Number.isFinite(parsedMax) && parsedMax >= safeMin ? parsedMax : Math.max(10000, safeMin);

  const match: Record<string, unknown> = {
    listingApprovalStatus: 'approved',
    price: { $gte: safeMin, $lte: safeMax },
  };
  if (q && typeof q === 'string') {
    const escaped = searchRegex(q);
    if (escaped) {
      match.$or = [
        { cropName: { $regex: escaped, $options: 'i' } },
        { description: { $regex: escaped, $options: 'i' } },
      ];
    }
  }

  let sort: Record<string, 1 | -1> = { createdAt: -1 };
  if (sortBy === 'price-low') sort = { price: 1 };
  if (sortBy === 'price-high') sort = { price: -1 };
  if (sortBy === 'popular') sort = { sold: -1 };

  const pipeline: PipelineStage[] = [
    { $match: match },
    {
      $lookup: {
        from: 'users',
        localField: 'farmerId',
        foreignField: '_id',
        pipeline: [
          { $match: { kycStatus: 'verified' } },
          { $project: { name: 1, rating: 1 } },
        ],
        as: 'farmerDoc',
      },
    },
    { $unwind: '$farmerDoc' },
    { $addFields: { farmerId: '$farmerDoc' } },
    { $project: { farmerDoc: 0 } },
    { $sort: sort },
    { $limit: limit },
  ];

  const validCrops = await CropListing.aggregate(pipeline);
  res.status(200).json({ success: true, count: validCrops.length, data: validCrops });
});

export const getAdminAllCrops = asyncHandler(async (req: Request, res: Response) => {
  const { status = 'all' } = req.query as Record<string, string>;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 250 });

  const query: Record<string, unknown> = {};
  if (status === 'approved' || status === 'pending' || status === 'rejected') {
    query.listingApprovalStatus = status;
  }
  const safeQuery = mongoose.sanitizeFilter(query);

  const [crops, statsAgg] = await Promise.all([
    CropListing.find(safeQuery)
      .populate('farmerId', 'name email kycStatus')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    CropListing.aggregate([
      {
        $group: {
          _id: '$listingApprovalStatus',
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const byStatus = new Map<string, number>(statsAgg.map((s) => [String(s._id), s.count]));
  const approved = byStatus.get('approved') ?? 0;
  const pending = byStatus.get('pending') ?? 0;
  const rejected = byStatus.get('rejected') ?? 0;
  const total = approved + pending + rejected;

  res.status(200).json({
    success: true,
    stats: { total, approved, pending, rejected },
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    data: crops,
  });
});

export const getAdminAllOrders = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 250 });

  const [orders, statsAgg] = await Promise.all([
    Order.find()
      .populate('buyerId', 'name email phone')
      .populate('farmerId', 'name email')
      .populate('cropId', 'cropName price')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Order.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          pending: {
            $sum: {
              $cond: [
                { $in: ['$orderStatus', ['confirmed', 'preparing', 'ready_for_pickup', 'picked_up']] },
                1,
                0,
              ],
            },
          },
          completed: { $sum: { $cond: [{ $eq: ['$orderStatus', 'completed'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$orderStatus', 'cancelled'] }, 1, 0] } },
          totalRevenue: {
            $sum: {
              $cond: [{ $eq: ['$orderStatus', 'completed'] }, { $ifNull: ['$totalAmount', 0] }, 0],
            },
          },
        },
      },
    ]),
  ]);

  const s = statsAgg[0] ?? { total: 0, pending: 0, completed: 0, cancelled: 0, totalRevenue: 0 };
  res.status(200).json({
    success: true,
    stats: {
      total: s.total,
      pending: s.pending,
      completed: s.completed,
      cancelled: s.cancelled,
      totalRevenue: s.totalRevenue,
    },
    pagination: { page, limit, total: s.total, pages: Math.ceil(s.total / limit) },
    data: orders,
  });
});

export const getAdminUsersByRole = asyncHandler(async (req: Request, res: Response) => {
  const { role } = req.params;
  if (!['farmer', 'buyer', 'admin'].includes(role)) return sendError(res, 'Invalid role', 400);
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 250 });

  const [users, statsAgg] = await Promise.all([
    User.find({ role })
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    User.aggregate([
      { $match: { role } },
      {
        $group: {
          _id: '$kycStatus',
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const byStatus = new Map<string, number>(statsAgg.map((s) => [String(s._id), s.count]));
  const total = statsAgg.reduce((sum, s) => sum + s.count, 0);

  res.status(200).json({
    success: true,
    role,
    stats: {
      total,
      verified: byStatus.get('verified') ?? 0,
      pending: byStatus.get('pending') ?? 0,
      rejected: byStatus.get('rejected') ?? 0,
    },
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    data: users,
  });
});
