import { Router } from 'express';
import {
  sendMessage, getConversation, getConversations, markMessageAsRead,
  markConversationAsRead, deleteMessage, getUnreadCount, searchMessages, toggleBlockUser,
} from '../controllers/messageController.js';
import { protect, requireKYC } from '../middleware/auth.js';
import validateRequest, { validateObjectId } from '../middleware/validator.js';
import { sendMessageSchema } from '../schemas/messageSchemas.js';

const router = Router();

router.use(protect);

router.post('/', requireKYC, validateRequest({ body: sendMessageSchema }), sendMessage);
router.get('/conversations', getConversations);
router.get('/unread/count', getUnreadCount);
router.get('/conversation/:receiverId', validateObjectId('receiverId'), requireKYC, getConversation);
router.get('/search', searchMessages);
router.patch('/:messageId/read', validateObjectId('messageId'), markMessageAsRead);
router.patch('/conversation/:receiverId/read-all', validateObjectId('receiverId'), markConversationAsRead);
router.delete('/:messageId', validateObjectId('messageId'), deleteMessage);
router.post('/:userId/block', validateObjectId('userId'), toggleBlockUser);

export default router;
