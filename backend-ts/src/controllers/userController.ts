import User from '../models/User.js';
import CropListing from '../models/CropListing.js';
import Order from '../models/Order.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendError } from '../utils/apiResponse.js';
import { OrderStatus, UserRole, KycStatus } from '../types/enums.js';
import mongoose from 'mongoose';
import type { Request, Response } from 'express';
import { parsePagination } from '../utils/pagination.js';

export const getUserProfile = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!._id).select('-password').lean();
  if (!user) return sendError(res, 'User not found', 404);
  res.status(200).json({ success: true, data: user });
});

export const updateUserProfile = asyncHandler(async (req: Request, res: Response) => {
  const { name, firstName, lastName, phone, bio, profilePicture, address, location, city, state, pincode, farmName } = req.body as Record<string, unknown>;
  const updateData: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof name === 'string' && name.trim()) {
    updateData.name = name.trim();
    const parts = name.trim().split(' ');
    updateData.firstName = parts[0];
    updateData.lastName = parts.slice(1).join(' ') || parts[0];
  }
  if (typeof firstName === 'string' && firstName.trim()) updateData.firstName = firstName.trim();
  if (typeof lastName === 'string') updateData.lastName = lastName.trim();
  if (typeof phone === 'string') updateData.phone = phone.trim();
  if (typeof bio === 'string') updateData.bio = bio.trim();
  if (typeof address === 'string') updateData.address = address.trim();
  if (typeof location === 'string') updateData.location = location.trim();
  if (typeof city === 'string') updateData.city = city.trim();
  if (typeof state === 'string') updateData.state = state.trim();
  if (typeof pincode === 'string') updateData.pincode = pincode.trim();
  if (typeof farmName === 'string') updateData.farmName = farmName.trim();
  if (typeof profilePicture === 'string') {
    const trimmedPic = profilePicture.trim();
    if (trimmedPic && !/^https:\/\/res\.cloudinary\.com\//.test(trimmedPic)) {
      return sendError(res, 'Profile picture must be a valid Cloudinary URL', 400);
    }
    updateData.profilePicture = trimmedPic;
  }

  const user = await User.findByIdAndUpdate(
    req.user!._id,
    { $set: updateData },
    { new: true, runValidators: true },
  ).select('-password');
  if (!user) return sendError(res, 'User not found', 404);
  res.status(200).json({ success: true, message: 'Profile updated successfully', data: user });
});

export const updateProfilePicture = asyncHandler(async (req: Request, res: Response) => {
  if (!req.uploadedFile) return sendError(res, 'No file uploaded', 400);
  const user = await User.findByIdAndUpdate(
    req.user!._id,
    { profilePicture: req.uploadedFile.url, updatedAt: new Date() },
    { new: true },
  ).select('-password');
  if (!user) return sendError(res, 'User not found', 404);
  res.status(200).json({ success: true, message: 'Profile picture updated', url: req.uploadedFile.url, data: user });
});

export const addAddress = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as {
    streetAddress?: string; street?: string; area?: string; city?: string; state?: string;
    pincode?: string; latitude?: number; longitude?: number; isDefault?: boolean;
  };
  const user = await User.findById(req.user!._id);
  if (!user) { sendError(res, 'User not found', 404); return; }

  const streetAddress = (body.streetAddress || body.street || '').trim();
  if (!streetAddress) { sendError(res, 'Street address is required', 400); return; }

  if (!user.addresses) user.addresses = [];
  if (body.isDefault) user.addresses.forEach((addr) => (addr.isDefault = false));

  user.addresses.push({
    streetAddress,
    area: body.area,
    city: body.city,
    state: body.state,
    pincode: body.pincode,
    latitude: body.latitude,
    longitude: body.longitude,
    isDefault: body.isDefault || user.addresses.length === 0,
  });
  await user.save();
  res.status(201).json({ success: true, message: 'Address added successfully', data: user.addresses });
});

export const getAddresses = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!._id);
  if (!user) return sendError(res, 'User not found', 404);
  res.status(200).json({ success: true, data: user.addresses || [] });
});

export const deleteAddress = asyncHandler(async (req: Request, res: Response) => {
  const { addressId } = req.params;
  const user = await User.findById(req.user!._id);
  if (!user) return sendError(res, 'User not found', 404);
  user.addresses = (user.addresses || []).filter((addr) => addr._id?.toString() !== addressId);
  await user.save();
  res.status(200).json({ success: true, message: 'Address deleted successfully' });
});

export const getFarmerProfile = asyncHandler(async (req: Request, res: Response) => {
  const { farmerId } = req.params;
  if (!farmerId || !mongoose.isValidObjectId(farmerId)) {
    return sendError(res, 'Valid farmer ID is required', 400);
  }
  const farmer = await User.findById(farmerId).lean().select('firstName lastName farmName rating totalReviews profilePicture bio address cropsGrown kycStatus city state createdAt');
  if (!farmer || farmer.role !== UserRole.Farmer) return sendError(res, 'Farmer not found', 404);

  const totalListings = await CropListing.countDocuments({ farmerId: farmer._id });
  const totalSales = await Order.countDocuments({ farmerId: farmer._id, orderStatus: OrderStatus.Completed });

  res.status(200).json({
    success: true,
    data: { ...farmer, totalListings, totalSales },
  });
});

export const getAllBuyers = asyncHandler(async (req: Request, res: Response) => {
  const { search } = req.query as Record<string, string>;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const query: Record<string, unknown> = { role: UserRole.Buyer };
  if (typeof search === 'string' && search.trim()) {
    const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 100);
    query.$or = [
      { firstName: { $regex: escaped, $options: 'i' } },
      { lastName: { $regex: escaped, $options: 'i' } },
      { email: { $regex: escaped, $options: 'i' } },
    ];
  }
  const [buyers, total] = await Promise.all([
    User.find(query).lean().select('-password').skip(skip).limit(limit).sort({ createdAt: -1 }),
    User.countDocuments(query),
  ]);
  res.status(200).json({
    success: true, data: buyers,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

export const getAllFarmers = asyncHandler(async (req: Request, res: Response) => {
  const { search, kycStatus } = req.query as Record<string, string>;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const query: Record<string, unknown> = { role: UserRole.Farmer };
  if (typeof search === 'string' && search.trim()) {
    const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 100);
    query.$or = [
      { firstName: { $regex: escaped, $options: 'i' } },
      { farmName: { $regex: escaped, $options: 'i' } },
      { email: { $regex: escaped, $options: 'i' } },
    ];
  }
  if (typeof kycStatus === 'string') {
    const normKyc = kycStatus === 'approved' ? KycStatus.Verified : kycStatus;
    if ([KycStatus.NotSubmitted, KycStatus.Pending, KycStatus.Verified, KycStatus.Rejected].includes(normKyc as KycStatus)) {
      query.kycStatus = normKyc;
    }
  }
  const [farmers, total] = await Promise.all([
    User.find(query).lean().select('-password').skip(skip).limit(limit).sort({ createdAt: -1 }),
    User.countDocuments(query),
  ]);
  res.status(200).json({
    success: true, data: farmers,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});
