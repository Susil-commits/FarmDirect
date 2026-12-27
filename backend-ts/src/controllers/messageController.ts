import Message, { type MessageModel } from '../models/Message.js';
import User from '../models/User.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendError } from '../utils/apiResponse.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { notifyNewMessage } from '../socket/eventHandlers.js';
import type { Request, Response } from 'express';
import { parsePagination } from '../utils/pagination.js';
import mongoose, { Types } from 'mongoose';

export const sendMessage = asyncHandler(async (req: Request, res: Response) => {
  const { receiverId, content, cropId, orderId, type = 'text', attachments = [] } = req.body as {
    receiverId: string; content: string; cropId?: string; orderId?: string;
    type?: string; attachments?: unknown[];
  };
  const senderId = req.user!._id;

  if (!receiverId || typeof receiverId !== 'string' || !mongoose.isValidObjectId(receiverId)) {
    return sendError(res, 'Valid receiver ID is required', 400);
  }
  const safeReceiverId = new mongoose.Types.ObjectId(receiverId);

  if (!content || content.trim().length === 0) return sendError(res, 'Message content cannot be empty', 400);
  if (content.trim().length > 5000) return sendError(res, 'Message content cannot exceed 5000 characters', 400);
  if (senderId.toString() === safeReceiverId.toString()) return sendError(res, 'Cannot send message to yourself', 400);

  const [sender, receiver] = await Promise.all([
    User.findById(senderId),
    User.findById(safeReceiverId),
  ]);
  if (!receiver) return sendError(res, 'Receiver not found', 404);
  if (!sender) return sendError(res, 'Sender not found', 404);

  const senderBlockedReceiver = sender.blockedUsers?.some((id) => id.toString() === safeReceiverId.toString());
  const receiverBlockedSender = receiver.blockedUsers?.some((id) => id.toString() === senderId.toString());
  if (senderBlockedReceiver || receiverBlockedSender) {
    return sendError(res, 'Cannot send message: communication is blocked between these users', 403);
  }

  const conversationId = (Message as unknown as MessageModel).generateConversationId(senderId.toString(), safeReceiverId.toString());

  const safeCropId = (cropId && mongoose.isValidObjectId(cropId)) ? new mongoose.Types.ObjectId(cropId) : null;
  const safeOrderId = (orderId && mongoose.isValidObjectId(orderId)) ? new mongoose.Types.ObjectId(orderId) : null;

  const message = await Message.create({
    senderId, receiverId: safeReceiverId, content: content.trim(),
    cropId: safeCropId, orderId: safeOrderId, type, attachments, conversationId,
    metadata: { deviceType: req.headers['user-agent']?.includes('Mobile') ? 'mobile' : 'desktop' },
  });

  const populatedMessage = await message.populate([
    { path: 'senderId', select: 'firstName lastName profilePicture role' },
    { path: 'receiverId', select: 'firstName lastName profilePicture role' },
  ]);

  notifyNewMessage(populatedMessage as never);
  res.status(201).json({ success: true, message: 'Message sent successfully', data: populatedMessage });
});

export const getConversation = asyncHandler(async (req: Request, res: Response) => {
  const { receiverId } = req.params;
  if (!receiverId || !mongoose.isValidObjectId(receiverId)) {
    return sendError(res, 'Valid receiver ID is required', 400);
  }
  const safeReceiverId = new mongoose.Types.ObjectId(receiverId);
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const userId = req.user!._id;

  const receiver = await User.findById(safeReceiverId);
  if (!receiver) return sendError(res, 'User not found', 404);

  const conversationId = (Message as unknown as MessageModel).generateConversationId(userId.toString(), String(safeReceiverId));

  const [messages, totalCount] = await Promise.all([
    Message.find({ conversationId, isDeleted: false }).lean().sort({ createdAt: -1 }).skip(skip).limit(limit),
    Message.countDocuments({ conversationId, isDeleted: false }),
  ]);

  await Message.updateMany({ conversationId, receiverId: userId, isRead: false }, { isRead: true, readAt: new Date() });

  res.status(200).json({
    success: true, data: messages.reverse(),
    pagination: { currentPage: page, totalPages: Math.ceil(totalCount / limit), totalCount },
  });
});

export const getConversations = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!._id;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 50 });

  const pipeline = [
    { $match: { $or: [{ senderId: new Types.ObjectId(String(userId)) }, { receiverId: new Types.ObjectId(String(userId)) }], isDeleted: false } },
    { $sort: { createdAt: -1 as const } },
    {
      $group: {
        _id: '$conversationId',
        lastMessage: { $first: '$$ROOT' },
        unreadCount: {
          $sum: {
            $cond: [{ $and: [{ $eq: ['$receiverId', new Types.ObjectId(String(userId))] }, { $eq: ['$isRead', false] }] }, 1, 0],
          },
        },
        otherUserId: {
          $first: {
            $cond: [{ $eq: ['$senderId', new Types.ObjectId(String(userId))] }, '$receiverId', '$senderId'],
          },
        },
      },
    },
    { $sort: { 'lastMessage.createdAt': -1 as const } },
    { $skip: skip },
    { $limit: limit },
    {
      $lookup: {
        from: 'users',
        localField: 'otherUserId',
        foreignField: '_id',
        as: 'otherUser',
        pipeline: [{ $project: { firstName: 1, lastName: 1, profilePicture: 1, role: 1 } }],
      },
    },
    { $addFields: { otherUser: { $arrayElemAt: ['$otherUser', 0] }, conversationId: '$_id' } },
    { $project: { _id: 0 } },
  ];

  const conversations = await (Message as any).aggregate(pipeline);

  const totalCountResult = await (Message as any).aggregate([
    { $match: { $or: [{ senderId: new Types.ObjectId(String(userId)) }, { receiverId: new Types.ObjectId(String(userId)) }], isDeleted: false } },
    { $group: { _id: '$conversationId' } },
    { $count: 'total' },
  ]);
  const totalCount = totalCountResult[0]?.total || 0;

  res.status(200).json({
    success: true, data: conversations,
    pagination: { currentPage: page, totalCount, totalPages: Math.ceil(totalCount / limit) },
  });
});

export const markMessageAsRead = asyncHandler(async (req: Request, res: Response) => {
  const { messageId } = req.params;
  const userId = req.user!._id;
  const message = await Message.findById(messageId);
  if (!message) return sendError(res, 'Message not found', 404);
  if (message.receiverId.toString() !== userId.toString()) return sendError(res, 'Only receiver can mark message as read', 403);
  message.isRead = true;
  message.readAt = new Date();
  await message.save();
  res.status(200).json({ success: true, message: 'Message marked as read', data: message });
});

export const markConversationAsRead = asyncHandler(async (req: Request, res: Response) => {
  const { receiverId } = req.params;
  const userId = req.user!._id;
  const conversationId = (Message as unknown as MessageModel).generateConversationId(userId.toString(), receiverId);
  await Message.updateMany({ conversationId, receiverId: userId, isRead: false }, { isRead: true, readAt: new Date() });
  res.status(200).json({ success: true, message: 'All messages marked as read' });
});

export const deleteMessage = asyncHandler(async (req: Request, res: Response) => {
  const { messageId } = req.params;
  const userId = req.user!._id;
  const message = await Message.findById(messageId);
  if (!message) return sendError(res, 'Message not found', 404);
  if (message.senderId.toString() !== userId.toString()) return sendError(res, 'Only sender can delete this message', 403);
  message.isDeleted = true;
  await message.save();
  res.status(200).json({ success: true, message: 'Message deleted successfully' });
});

export const getUnreadCount = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!._id;

  // Single aggregate: total count + per-conversation breakdown
  const result = await (Message as any).aggregate([
    { $match: { receiverId: new Types.ObjectId(String(userId)), isRead: false, isDeleted: false } },
    {
      $group: {
        _id: '$conversationId',
        count: { $sum: 1 },
      },
    },
  ]);

  const conversationUnread: Record<string, number> = {};
  let unreadCount = 0;
  for (const entry of result) {
    conversationUnread[entry._id] = entry.count;
    unreadCount += entry.count;
  }

  res.status(200).json({ success: true, totalUnread: unreadCount, byConversation: conversationUnread });
});

export const searchMessages = asyncHandler(async (req: Request, res: Response) => {
  const { q, receiverId } = req.query as { q?: string; receiverId?: string };
  const userId = req.user!._id;
  if (!q || typeof q !== 'string' || q.trim().length === 0) return sendError(res, 'Search query is required', 400);
  if (!receiverId || typeof receiverId !== 'string' || !mongoose.isValidObjectId(receiverId)) {
    return sendError(res, 'Valid receiverId is required', 400);
  }
  const safeQuery = escapeRegex(q.trim().slice(0, 100));
  const conversationId = (Message as unknown as MessageModel).generateConversationId(userId.toString(), receiverId);
  const results = await Message.find({ conversationId, content: { $regex: safeQuery, $options: 'i' }, isDeleted: false })
    .lean().sort({ createdAt: -1 }).limit(50);
  res.status(200).json({ success: true, data: results });
});

export const toggleBlockUser = asyncHandler(async (req: Request, res: Response) => {
  const { userId } = req.params;
  const currentUserId = req.user!._id;
  if (!userId || !mongoose.isValidObjectId(userId)) return sendError(res, 'Valid userId is required', 400);
  if (userId === currentUserId.toString()) return sendError(res, 'Cannot block yourself', 400);

  const targetObjId = new mongoose.Types.ObjectId(userId);
  const currentUser = await User.findById(currentUserId).select('blockedUsers').lean();
  if (!currentUser) return sendError(res, 'User not found', 404);

  const isBlocked = (currentUser.blockedUsers || []).some((id) => id.toString() === userId);
  if (isBlocked) {
    await User.findByIdAndUpdate(currentUserId, { $pull: { blockedUsers: targetObjId } });
  } else {
    await User.findByIdAndUpdate(currentUserId, { $addToSet: { blockedUsers: targetObjId } });
  }
  res.status(200).json({ success: true, message: isBlocked ? 'User unblocked' : 'User blocked', blocked: !isBlocked });
});
