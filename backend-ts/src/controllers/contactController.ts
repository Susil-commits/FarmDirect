import ContactQuery from '../models/ContactQuery.js';
import Notification from '../models/Notification.js';
import sendEmail, {
  generateContactConfirmation, generateAdminNotification, generateAdminResponse,
} from '../utils/emailService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendError } from '../utils/apiResponse.js';
import { ContactQueryStatus, InquiryType, ContactQueryPriority } from '../types/enums.js';
import { env } from '../config/env.js';
import type { Request, Response } from 'express';
import mongoose, { type PipelineStage, type Types } from 'mongoose';
import { parsePagination } from '../utils/pagination.js';
import logger from '../utils/logger.js';

export const submitContactQuery = asyncHandler(async (req: Request, res: Response) => {
  const { name, email, phone, inquiryType, message } = req.body as {
    name: string; email: string; phone?: string; inquiryType: InquiryType; message: string;
  };

  if (!name || !email || !inquiryType || !message) return sendError(res, 'Please fill in all required fields', 400);
  if (message.length < 10) return sendError(res, 'Message must be at least 10 characters long', 400);
  // [FIX M-8] Validate inquiryType against enum to prevent arbitrary strings stored in DB
  if (!Object.values(InquiryType).includes(inquiryType as InquiryType)) {
    return sendError(res, `Invalid inquiry type. Must be one of: ${Object.values(InquiryType).join(', ')}`, 400);
  }

  const userId = (req.user as { _id?: Types.ObjectId } | undefined)?._id?.toString()
    ?? (req.user as { id?: string; _id?: Types.ObjectId } | undefined)?.id
    ?? null;

  const contactQuery = await ContactQuery.create({
    userId: userId ?? undefined,
    name: name.trim(),
    email: email.toLowerCase().trim(),
    phone: phone?.trim() || undefined,
    inquiryType,
    message: message.trim(),
    status: ContactQueryStatus.New,
    priority: inquiryType === InquiryType.FarmerPartnership ? ContactQueryPriority.High : ContactQueryPriority.Medium,
  });

  try {
    const confirmationEmail = generateContactConfirmation(name, inquiryType, message);
    await sendEmail({ to: email, ...confirmationEmail });
  } catch (emailError) {
    logger.error({ err: emailError }, 'Error sending confirmation email');
  }

  try {
    const adminNotification = generateAdminNotification(name, email, phone || null, inquiryType, message, contactQuery._id);
    await sendEmail({ to: env.adminEmail, ...adminNotification });
  } catch (emailError) {
    logger.error({ err: emailError }, 'Error sending admin notification');
  }

  if (userId) {
    try {
      await Notification.create({
        userId,
        title: 'Contact Query Submitted',
        message: `Your "${inquiryType}" inquiry has been submitted. Admin will respond within 24 hours.`,
        type: 'general',
        relatedId: String(contactQuery._id),
        actionUrl: null,
        priority: 'medium',
      });
    } catch (notifError) {
      logger.error({ err: notifError }, 'Error creating notification for contact query');
    }
  }

  res.status(201).json({
    success: true, message: 'Your inquiry has been submitted successfully!',
    data: { id: contactQuery._id, status: contactQuery.status },
  });
});

export const getAllContactQueries = asyncHandler(async (req: Request, res: Response) => {
  const { status, inquiryType, kycStatus, sortBy = 'createdAt', order = '-1' } = req.query as Record<string, string>;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const filter: Record<string, unknown> = { isDeleted: false };
  const safeStatus = Object.values(ContactQueryStatus).find((s) => s === status);
  if (safeStatus) filter.status = safeStatus;

  const safeInquiryType = Object.values(InquiryType).find((t) => t === inquiryType);
  if (safeInquiryType) filter.inquiryType = safeInquiryType;

  const sortField = typeof sortBy === 'string' && ['createdAt', 'updatedAt', 'priority', 'status'].includes(sortBy) ? sortBy : 'createdAt';
  const sortDirection = order === '1' ? 1 : -1;
  const sortOption: Record<string, 1 | -1> = { [sortField]: sortDirection };

  const safeFilter = mongoose.sanitizeFilter(filter);

  let queries: unknown[];
  let total: number;

  if (kycStatus === 'not_verified' || kycStatus === 'verified' || kycStatus === 'pending') {
    // Use $lookup instead of loading all user _ids into a huge $in array (prevents BSON 16MB limit & OOM)
    const kycMatch = kycStatus === 'not_verified'
      ? { $or: [{ userDoc: null }, { 'userDoc.kycStatus': { $ne: 'verified' } }] }
      : { 'userDoc.kycStatus': kycStatus };

    const pipeline: PipelineStage[] = [
      { $match: safeFilter },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          pipeline: [{ $project: { name: 1, email: 1, kycStatus: 1, role: 1 } }],
          as: 'userDoc',
        },
      },
      { $unwind: { path: '$userDoc', preserveNullAndEmptyArrays: true } },
      { $match: kycMatch },
      { $sort: sortOption },
      {
        $facet: {
          data: [
            { $skip: skip },
            { $limit: limit },
            {
              $lookup: {
                from: 'users',
                localField: 'adminResponse.respondedBy',
                foreignField: '_id',
                pipeline: [{ $project: { name: 1, email: 1 } }],
                as: 'respondedByDoc',
              },
            },
            {
              $addFields: {
                userId: '$userDoc',
                'adminResponse.respondedBy': { $arrayElemAt: ['$respondedByDoc', 0] },
              },
            },
            { $project: { userDoc: 0, respondedByDoc: 0 } },
          ],
          meta: [{ $count: 'total' }],
        },
      },
    ];

    const [aggResult] = await ContactQuery.aggregate(pipeline);
    queries = aggResult?.data ?? [];
    total = aggResult?.meta?.[0]?.total ?? 0;
  } else {
    [queries, total] = await Promise.all([
      ContactQuery.find(safeFilter).sort(sortOption).skip(skip).limit(limit)
        .populate('adminResponse.respondedBy', 'name email').populate('userId', 'name email kycStatus role').lean(),
      ContactQuery.countDocuments(safeFilter),
    ]);
  }

  res.status(200).json({
    success: true, data: queries,
    pagination: { total, page, limit, pages: Math.ceil(total / limit) },
  });
});

export const getContactQuery = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id || !mongoose.isValidObjectId(req.params.id)) {
    return sendError(res, 'Invalid query ID', 400);
  }
  const safeId = new mongoose.Types.ObjectId(req.params.id);
  const query = await ContactQuery.findOne({ _id: safeId, isDeleted: false }).populate('adminResponse.respondedBy', 'name email');
  if (!query) return sendError(res, 'Query not found', 404);
  if (query.status === ContactQueryStatus.New) {
    query.status = ContactQueryStatus.Read;
    await query.save();
  }
  res.status(200).json({ success: true, data: query });
});

export const updateContactQuery = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id || !mongoose.isValidObjectId(req.params.id)) {
    return sendError(res, 'Invalid query ID', 400);
  }
  const safeId = new mongoose.Types.ObjectId(req.params.id);
  const { status, adminResponse, internalNotes, priority } = req.body as {
    status?: ContactQueryStatus; adminResponse?: string; internalNotes?: string; priority?: ContactQueryPriority;
  };
  const adminId = (req.user as { _id?: Types.ObjectId } | undefined)?._id?.toString()
    ?? (req.user as { id?: string; _id?: Types.ObjectId } | undefined)?.id;
  const query = await ContactQuery.findById(safeId);
  if (!query) { sendError(res, 'Query not found', 404); return; }

  if (status && Object.values(ContactQueryStatus).includes(status)) query.status = status;
  if (typeof internalNotes === 'string') query.internalNotes = internalNotes.trim();
  if (priority && Object.values(ContactQueryPriority).includes(priority)) query.priority = priority;

  if (adminResponse && typeof adminResponse === 'string') {
    query.adminResponse = { respondedBy: adminId as unknown as Types.ObjectId, responseMessage: String(adminResponse).trim(), respondedAt: new Date() };
    query.status = ContactQueryStatus.Resolved;
  }

  await query.save();

  if (adminResponse) {
    try {
      const responseEmail = generateAdminResponse(query.name, query.inquiryType, String(adminResponse));
      await sendEmail({ to: query.email, ...responseEmail });
    } catch (emailError) {
      logger.error({ err: emailError }, 'Error sending response email');
    }

    if (query.userId) {
      try {
        await Notification.create({
          userId: query.userId,
          title: 'Admin Response Received',
          message: `Admin has replied to your "${query.inquiryType}" inquiry: "${String(adminResponse).substring(0, 100)}${String(adminResponse).length > 100 ? '...' : ''}"`,
          type: 'general',
          relatedId: String(query._id),
          actionUrl: null,
          priority: 'high',
        });
      } catch (notifError) {
        logger.error({ err: notifError }, 'Error creating notification for admin response');
      }
    }
  }

  res.status(200).json({ success: true, message: 'Query updated successfully', data: query });
});

export const deleteContactQuery = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id || !mongoose.isValidObjectId(req.params.id)) {
    return sendError(res, 'Invalid query ID', 400);
  }
  const safeId = new mongoose.Types.ObjectId(req.params.id);
  const query = await ContactQuery.findByIdAndUpdate(safeId, { $set: { isDeleted: true } }, { new: true });
  if (!query) return sendError(res, 'Query not found', 404);
  res.status(200).json({ success: true, message: 'Query deleted successfully' });
});

export const searchContactQueries = asyncHandler(async (req: Request, res: Response) => {
  const { q, type } = req.query as { q?: string; type?: string };
  if (!q || typeof q !== 'string') return sendError(res, 'Search query is required', 400);
  const safeQ = q.trim().slice(0, 100);
  const searchFilter: Record<string, unknown> = { isDeleted: false, $text: { $search: safeQ } };
  if (type && typeof type === 'string' && Object.values(InquiryType).includes(type as InquiryType)) {
    searchFilter.inquiryType = type;
  }
  const results = await ContactQuery.find(searchFilter).sort({ score: { $meta: 'textScore' } }).limit(50).populate('adminResponse.respondedBy', 'name email');
  res.status(200).json({ success: true, data: results, count: results.length });
});

export const getContactQueryStats = asyncHandler(async (_req: Request, res: Response) => {
  // Single $facet aggregation instead of 5 separate collection scans
  const [agg] = await ContactQuery.aggregate([
    { $match: { isDeleted: false } },
    {
      $facet: {
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        byType: [{ $group: { _id: '$inquiryType', count: { $sum: 1 } } }],
        total: [{ $count: 'count' }],
      },
    },
  ]);

  const statusCounts = Object.fromEntries((agg?.byStatus ?? []).map((s: any) => [s._id, s.count]));
  const typeCounts = Object.fromEntries((agg?.byType ?? []).map((t: any) => [t._id, t.count]));
  const total = agg?.total?.[0]?.count ?? 0;

  res.status(200).json({
    success: true,
    data: {
      total,
      newQueries: statusCounts[ContactQueryStatus.New] ?? 0,
      resolved: statusCounts[ContactQueryStatus.Resolved] ?? 0,
      statusCounts,
      typeCounts,
    },
  });
});
