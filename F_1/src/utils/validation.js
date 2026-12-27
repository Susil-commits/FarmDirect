export const validateEmail = (email) => {
  if (!email || typeof email !== 'string') return false;
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email.trim());
};

export const validatePhone = (phone) => {
  if (phone === null || phone === undefined || phone === '') return false;
  const re = /^[6-9]\d{9}$/;
  return re.test(String(phone).replace(/\D/g, ''));
};

export const validateName = (name) => {
  if (typeof name !== 'string') return false;
  const trimmed = name.trim();
  return trimmed.length >= 2 && trimmed.length <= 50;
};

export const validatePassword = (password) => {
  if (!password || typeof password !== 'string') return { valid: false, message: 'Password is required' };
  if (password.length < 8) return { valid: false, message: 'Password must be at least 8 characters' };
  if (!/[A-Z]/.test(password)) return { valid: false, message: 'Password must contain at least one uppercase letter' };
  if (!/[a-z]/.test(password)) return { valid: false, message: 'Password must contain at least one lowercase letter' };
  if (!/[0-9]/.test(password)) return { valid: false, message: 'Password must contain at least one number' };
  return { valid: true, message: 'Password meets requirements' };
};

export const isValidPassword = (password) => validatePassword(password).valid;

export const validatePincode = (pincode) => {
  return /^\d{6}$/.test(String(pincode ?? '').trim());
};

export const validateURL = (url) => {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

export const validateAmount = (amount) => {
  if (amount === null || amount === undefined || amount === '') return false;
  const n = Number(amount);
  return Number.isFinite(n) && n > 0;
};

export const validateQuantity = (quantity) => {
  const n = Number(quantity);
  return Number.isInteger(n) && n > 0;
};

export const validateRating = (rating) => {
  const n = Number(rating);
  return Number.isInteger(n) && n >= 1 && n <= 5;
};

export const validateAadhar = (aadhar) => {
  if (!aadhar) return false;
  const digits = String(aadhar).replace(/\D/g, '');
  return digits.length === 12 && !/^0+$/.test(digits);
};

export const validateGST = (gst) => {
  if (!gst || typeof gst !== 'string') return false;
  return /^\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}Z[A-Z\d]{1}$/.test(gst.toUpperCase().trim());
};

export const validateIFSC = (ifsc) => {
  if (!ifsc || typeof ifsc !== 'string') return false;
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc.toUpperCase().trim());
};

export const validateCropPrice = (price) => {
  const n = Number(price);
  if (!Number.isFinite(n) || n <= 0) return { valid: false, message: 'Price must be a positive number' };
  if (n > 1_000_000) return { valid: false, message: 'Price cannot exceed ₹10,00,000' };
  return { valid: true };
};

export const validateCropQuantity = (qty) => {
  const n = Number(qty);
  if (!Number.isInteger(n) || n <= 0) return { valid: false, message: 'Quantity must be a positive whole number' };
  if (n > 100_000) return { valid: false, message: 'Quantity cannot exceed 1,00,000' };
  return { valid: true };
};

export const validateFile = (file, maxSize = 5242880, allowedTypes = ['image/jpeg', 'image/png', 'image/webp']) => {
  if (!file) return { valid: false, error: 'File is required' };

  if (file.size > maxSize) {
    return { valid: false, error: `File size must be less than ${(maxSize / 1024 / 1024).toFixed(0)} MB` };
  }

  if (!allowedTypes.includes(file.type)) {
    const allowed = allowedTypes.map((t) => t.split('/')[1]?.toUpperCase() || t).join(', ');
    return { valid: false, error: `Invalid file type. Allowed: ${allowed}` };
  }

  return { valid: true };
};

export const validateForm = (values = {}, rules = {}) => {
  const errors = {};

  Object.keys(rules).forEach((field) => {
    const rule = rules[field];
    const value = values[field];
    const isEmpty = value === null || value === undefined || String(value).trim() === '';

    if (rule.required && isEmpty) {
      errors[field] = `${rule.label || field} is required`;
      return;
    }

    if (isEmpty) return;

    if (rule.type === 'email' && !validateEmail(value)) {
      errors[field] = 'Invalid email address';
    } else if (rule.type === 'phone' && !validatePhone(value)) {
      errors[field] = 'Invalid phone number (must be 10-digit Indian mobile)';
    } else if (rule.type === 'password') {
      const result = validatePassword(value);
      if (!result.valid) errors[field] = result.message;
    } else if (rule.type === 'pincode' && !validatePincode(value)) {
      errors[field] = 'Pincode must be 6 digits';
    } else if (rule.type === 'aadhar' && !validateAadhar(value)) {
      errors[field] = 'Aadhar number must be 12 digits';
    } else if (rule.type === 'url' && !validateURL(value)) {
      errors[field] = 'Invalid URL';
    }

    const strVal = String(value);
    if (rule.minLength && strVal.length < rule.minLength) {
      errors[field] = `${rule.label || field} must be at least ${rule.minLength} characters`;
    }

    if (rule.maxLength && strVal.length > rule.maxLength) {
      errors[field] = `${rule.label || field} must be less than ${rule.maxLength} characters`;
    }

    if (rule.pattern && !rule.pattern.test(strVal)) {
      errors[field] = rule.message || `${rule.label || field} is invalid`;
    }
  });

  return errors;
};

export const hasErrors = (errors) => {
  return Object.keys(errors || {}).length > 0;
};

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const sanitizeInput = (input) => {
  if (typeof input !== 'string') return '';
  return input.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);
};

export const validateCropListing = (cropData = {}) => {
  const errors = {};

  if (!cropData.cropName || String(cropData.cropName).trim().length === 0) {
    errors.cropName = 'Crop name is required';
  } else if (String(cropData.cropName).trim().length < 2) {
    errors.cropName = 'Crop name must be at least 2 characters';
  }

  if (!cropData.category) {
    errors.category = 'Category is required';
  }

  const priceResult = validateCropPrice(cropData.price);
  if (!priceResult.valid) errors.price = priceResult.message;

  const qtyResult = validateCropQuantity(cropData.quantity);
  if (!qtyResult.valid) errors.quantity = qtyResult.message;

  if (!cropData.description || String(cropData.description).trim().length < 10) {
    errors.description = 'Description must be at least 10 characters';
  }

  if (!cropData.pickupLocation || String(cropData.pickupLocation).trim().length < 5) {
    errors.pickupLocation = 'Pickup location is required (at least 5 characters)';
  }

  if (cropData.contactNumber && !validatePhone(cropData.contactNumber)) {
    errors.contactNumber = 'Invalid contact number (10-digit Indian mobile)';
  }

  return errors;
};

export const validateAddress = (address = {}) => {
  const errors = {};

  if (!address.streetAddress || String(address.streetAddress).trim().length === 0) {
    errors.streetAddress = 'Street address is required';
  }

  if (!address.city || String(address.city).trim().length === 0) {
    errors.city = 'City is required';
  }

  if (!address.state || String(address.state).trim().length === 0) {
    errors.state = 'State is required';
  }

  if (!validatePincode(address.pincode)) {
    errors.pincode = 'Valid 6-digit pincode is required';
  }

  return errors;
};
