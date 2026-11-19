import { z } from 'zod';

export const updateUserProfileSchema = z.object({
  name: z.string().max(100).optional(),
  firstName: z.string().min(1, 'First name cannot be empty').max(50).optional(),
  lastName: z.string().max(50).optional(),
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Must be a valid 10-digit Indian phone number').optional().or(z.literal('')),
  bio: z.string().max(500).optional(),
  address: z.string().max(200).optional(),
  location: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
  pincode: z.string().regex(/^\d{6}$/, 'Must be a valid 6-digit Indian PIN code').optional().or(z.literal('')),
  farmName: z.string().max(100).optional(),
  photo: z.string().optional().or(z.null()),
  profilePicture: z.string().url('Invalid URL').optional().or(z.literal('')).or(z.null()),
});

export const addAddressSchema = z.object({
  streetAddress: z.string().max(200).optional(),
  street: z.string().max(200).optional(),
  label: z.string().max(50).optional(),
  area: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
  pincode: z.string().regex(/^\d{6}$/, 'Must be a valid 6-digit Indian PIN code').optional().or(z.literal('')),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  isDefault: z.boolean().optional(),
}).refine((data) => (data.streetAddress && data.streetAddress.trim().length > 0) || (data.street && data.street.trim().length > 0), {
  message: 'Street address is required',
  path: ['streetAddress'],
});
