import { Router } from 'express';
import {
  createCrop, getCrops, getCropById, updateCrop, deleteCrop, getCropsByFarmer,
  getMyListings, toggleInterest, getInterestedBuyers, getMyInterestedCrops,
  getTrendingCrops, getSimilarCrops, getRecommendedCrops, searchCrops, uploadImagesHandler,
} from '../controllers/cropController.js';
import { protect, authorize, requireKYC, optionalProtect } from '../middleware/auth.js';
import { uploadCropImages } from '../middleware/localUpload.js';
import validateRequest, { validateObjectId } from '../middleware/validator.js';
import { createCropSchema, updateCropSchema } from '../schemas/cropSchemas.js';
import { UserRole } from '../types/enums.js';

import { cacheRoute } from '../middleware/cacheRoute.js';

const router = Router();

router.post('/upload-images', protect, authorize(UserRole.Farmer, UserRole.Admin), requireKYC, uploadCropImages(), uploadImagesHandler);
router.post('/with-images', protect, authorize(UserRole.Farmer, UserRole.Admin), requireKYC, uploadCropImages(), uploadImagesHandler);

router.get('/', cacheRoute(60), getCrops);
router.get('/trending', cacheRoute(300), getTrendingCrops);
router.get('/search', searchCrops);

router.get('/buyer/recommended', protect, authorize(UserRole.Buyer), getRecommendedCrops);
router.get('/my-listings', protect, authorize(UserRole.Farmer), getMyListings);
router.get('/buyer/interested', protect, authorize(UserRole.Buyer), getMyInterestedCrops);

router.get('/farmer/:farmerId', validateObjectId('farmerId'), getCropsByFarmer);
router.get('/:id', validateObjectId(), optionalProtect, getCropById);
router.get('/:id/similar', validateObjectId(), getSimilarCrops);
router.get('/:id/interested-buyers', validateObjectId(), protect, authorize(UserRole.Farmer, UserRole.Admin), getInterestedBuyers);

router.post('/', protect, authorize(UserRole.Farmer, UserRole.Admin), requireKYC, uploadCropImages(), validateRequest({ body: createCropSchema }), createCrop);
router.put('/:id', validateObjectId(), protect, authorize(UserRole.Farmer, UserRole.Admin), requireKYC, uploadCropImages(), validateRequest({ body: updateCropSchema }), updateCrop);
router.delete('/:id', validateObjectId(), protect, authorize(UserRole.Farmer, UserRole.Admin), requireKYC, deleteCrop);

router.post('/:id/interest', validateObjectId(), protect, authorize(UserRole.Buyer), requireKYC, toggleInterest);

export default router;
