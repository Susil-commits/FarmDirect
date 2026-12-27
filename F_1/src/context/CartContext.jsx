
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

export const CartContext = createContext();

export function CartProvider({ children }) {
  const [cart, setCart] = useState(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('farm-cart') : null;
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map(item => ({
            ...item,
            _id: item._id || item.id,
            id: item._id || item.id,
            stockQuantity: item.stockQuantity ?? 1000,
          }));
        }
      }
    } catch (e) {
      console.error('Failed to load cart:', e);
    }
    return [];
  });
  const [appliedCoupon, setAppliedCoupon] = useState(null);

  useEffect(() => {
    try {
      localStorage.setItem('farm-cart', JSON.stringify(cart));
    } catch (e) {
      console.error('Failed to save cart to localStorage:', e);
    }
  }, [cart]);

  useEffect(() => {
    const handleCropDeleted = (e) => {
      const deletedId = e.detail?.cropId;
      if (!deletedId) return;
      setCart(prev => prev.filter(item => (item._id || item.id) !== deletedId));
    };

    const handleCropUpdated = (e) => {
      const updated = e.detail?.crop;
      if (!updated?._id) return;
      setCart(prev => prev.map(item => {
        if ((item._id || item.id) === updated._id) {
          return {
            ...item,
            name: updated.cropName || updated.name || item.name,
            cropName: updated.cropName || item.cropName,
            price: updated.price ?? item.price,
            images: updated.images || item.images,
            image: updated.images?.[0] || item.image,
            quantity: item.quantity,
            unit: updated.unit || item.unit,
            pickupLocation: updated.pickupLocation || item.pickupLocation,
            description: updated.description || item.description,
          };
        }
        return item;
      }));
    };

    window.addEventListener('crop-deleted', handleCropDeleted);
    window.addEventListener('crop-updated', handleCropUpdated);
    return () => {
      window.removeEventListener('crop-deleted', handleCropDeleted);
      window.removeEventListener('crop-updated', handleCropUpdated);
    };
  }, []);

  const addToCart = useCallback((product, quantity = 1) => {
    setCart(prev => {
      const productId = product._id || product.id;
      const existing = prev.find(item => (item._id || item.id) === productId);
      
      const stockQty = product.stockQuantity ?? product.quantity ?? 1000;
      if (existing) {
        const maxQty = existing.stockQuantity ?? stockQty;
        const newQty = Math.min(existing.quantity + quantity, maxQty);
        return prev.map(item =>
          (item._id || item.id) === productId
            ? { ...item, quantity: newQty, stockQuantity: maxQty }
            : item
        );
      }
      return [...prev, {
        ...product,
        _id: productId,
        id: productId,
        stockQuantity: stockQty,
        quantity: Math.min(quantity, stockQty),
      }];
    });
  }, []);

  const removeFromCart = useCallback((productId) => {
    setCart(prev => prev.filter(item => (item._id || item.id) !== productId));
  }, []);

  const updateQuantity = useCallback((productId, quantity) => {
    if (quantity <= 0) {
      setCart(prev => prev.filter(item => (item._id || item.id) !== productId));
    } else {
      setCart(prev =>
        prev.map(item => {
          if ((item._id || item.id) !== productId) return item;
          
          const maxQty = item.stockQuantity ?? 1000;
          return { ...item, quantity: Math.min(quantity, maxQty) };
        })
      );
    }
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    setAppliedCoupon(null);
    localStorage.removeItem('farm-cart');
  }, []);

  const applyCoupon = useCallback((coupon) => {
    setAppliedCoupon(coupon);
  }, []);

  const removeCoupon = useCallback(() => {
    setAppliedCoupon(null);
  }, []);

  const getTotalPrice = useCallback(() => {
    return cart.reduce((total, item) => total + ((item.price || 0) * (item.quantity || 0)), 0);
  }, [cart]);

  const getDiscountedTotal = useCallback(() => {
    const subtotal = getTotalPrice();
    if (!appliedCoupon) return subtotal;
    return Math.max(0, subtotal - (appliedCoupon.discountAmount || 0));
  }, [getTotalPrice, appliedCoupon]);

  const getTotalItems = useCallback(() => {
    return cart.reduce((total, item) => total + (item.quantity || 0), 0);
  }, [cart]);

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        getTotalPrice,
        getTotalItems,
        appliedCoupon,
        applyCoupon,
        removeCoupon,
        getDiscountedTotal,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within CartProvider');
  }
  return context;
}
