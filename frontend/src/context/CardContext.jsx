import { createContext, useState, useContext, useEffect, useRef, useCallback } from "react";
import { authFetch, getAccessToken, isAdminUser, isAuthenticated } from "../utils/auth";
import { apiUrl } from "../utils/api";
import { useNavigate } from "react-router-dom";
import { useToast } from "./ToastContext";

const CartContext = createContext();

export const CartProvider = ({ children }) => {
    const navigate = useNavigate();
    const { showToast } = useToast();
    const requestCounter = useRef(0);
    const [cartItems, setCartItems] = useState(() => {
        try {
            const saved = localStorage.getItem('cartItems');
            return saved ? JSON.parse(saved) : [];
        } catch {
            return [];
        }
    });
    const cartItemsRef = useRef(cartItems);
    useEffect(() => {
        cartItemsRef.current = cartItems;
    }, [cartItems]);
    const cartLoadedRef = useRef(false);
    const [total, setTotal] = useState(() => {
        try {
            const saved = localStorage.getItem('cartTotal');
            return saved ? parseFloat(saved) : 0;
        } catch {
            return 0;
        }
    });

    const handleAuthError = (status) => {
        if (status === 401 || status === 403) {
            showToast("Please sign in or register first.", "info");
            navigate('/login');
            return true;
        }
        return false;
    };

    const updateCartState = useCallback((data) => {
        const items = data.item || [];
        const t = parseFloat(data.total) || 0;
        cartItemsRef.current = items;
        setCartItems(items);
        setTotal(t);
        localStorage.setItem('cartItems', JSON.stringify(items));
        localStorage.setItem('cartTotal', t.toString());
    }, []);

    const fetchCart = useCallback(async () => {
        try {
            const res = await authFetch(apiUrl('/api/cart/'));
            if (res.status === 401 || res.status === 403) {
                return false;
            }
            const data = await res.json();
            updateCartState(data);
            return true;
        } catch (error) {
            console.error('Error fetching cart:', error);
            return false;
        } finally {
            cartLoadedRef.current = true;
        }
    }, [updateCartState]);

    const clearCart = useCallback(() => {
        cartItemsRef.current = [];
        setCartItems([]);
        setTotal(0);
        localStorage.removeItem('cartItems');
        localStorage.removeItem('cartTotal');
    }, []);

    const token = getAccessToken();
    useEffect(() => {
        let cancelled = false;
        if (isAuthenticated() && !isAdminUser()) {
            cartLoadedRef.current = false;
            (async () => {
                if (!cancelled) {
                    await fetchCart();
                }
            })();
        } else {
            cartLoadedRef.current = true;
            Promise.resolve().then(() => {
                if (!cancelled) clearCart();
            });
        }
        return () => {
            cancelled = true;
        };
    }, [token, fetchCart, clearCart]);

    const addToCart = async (product, quantity = 1) => {
        if (!cartLoadedRef.current) {
            await fetchCart();
        }

        const product_id = typeof product === 'object' ? product.id : product;
        const product_name = typeof product === 'object' ? product.name : 'Item';
        const currentCartItems = cartItemsRef.current || cartItems;
        const existingItem = currentCartItems.find(
            item => String(item.product) === String(product_id)
        );
        if (existingItem) {
            showToast(`${product_name} is already in your bag.`, "info");
            return false;
        }

        if (typeof product === 'object') {
            const newItem = {
                id: `temp-${Date.now()}`,
                product: product.id,
                quantity: quantity,
                product_name: product.name,
                product_price: product.price,
                product_image: product.image
            };
            const newCartItems = [...currentCartItems, newItem];
            const newTotal = newCartItems.reduce((acc, item) => acc + (parseFloat(item.product_price) * item.quantity), 0);
            cartItemsRef.current = newCartItems;
            setCartItems(newCartItems);
            setTotal(newTotal);
        }

        const currentReq = ++requestCounter.current;
        try {
            const res = await authFetch(apiUrl('/api/cart/add/'), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ product_id: product_id, quantity: quantity })
            });
            if (handleAuthError(res.status)) return false;
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data?.error || `Failed to add to cart: ${res.status}`);
            }
            if (currentReq === requestCounter.current) {
                updateCartState(data);
            }
            showToast(`Added ${product_name} to your bag.`, "success");
            return true;
        } catch (error) {
            console.error('Error adding to cart:', error);
            if (currentReq === requestCounter.current) {
                await fetchCart();
            }
            showToast(error?.message?.includes('Failed to add') ? "Could not add item to bag. Please try again." : (error?.message || "Could not add item to bag. Please try again."), "error");
            return false;
        }
    };

    const removeFromCart = async (itemId) => {
        const removedItem = cartItems.find(item => item.id === itemId);
        const newCartItems = cartItems.filter(item => item.id !== itemId);
        const newTotal = newCartItems.reduce((acc, item) => acc + (parseFloat(item.product_price) * item.quantity), 0);

        cartItemsRef.current = newCartItems;
        setCartItems(newCartItems);
        setTotal(newTotal);

        if (typeof itemId === 'string' && itemId.startsWith('temp-')) {
            return;
        }

        const currentReq = ++requestCounter.current;
        try {
            const res = await authFetch(apiUrl('/api/cart/remove/'), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ item_id: itemId })
            });
            if (!res.ok) throw new Error(`Failed to remove from cart: ${res.status}`);
            const data = await res.json();
            if (currentReq === requestCounter.current) {
                updateCartState(data);
            }
            showToast(
                removedItem?.product_name
                    ? `Removed ${removedItem.product_name} from your bag.`
                    : "Item removed from your bag.",
                "info"
            );
        } catch (error) {
            console.error('Error removing from cart:', error);
            if (currentReq === requestCounter.current) {
                await fetchCart();
            }
            showToast("Failed to remove item. Please try again.", "error");
        }
    };

    const updateQuantity = async (itemId, quantity) => {
        if (quantity < 1) {
            await removeFromCart(itemId);
            return;
        }

        const newCartItems = cartItems.map(item =>
            item.id === itemId ? { ...item, quantity } : item
        );
        const newTotal = newCartItems.reduce((acc, item) => acc + (parseFloat(item.product_price) * item.quantity), 0);

        cartItemsRef.current = newCartItems;
        setCartItems(newCartItems);
        setTotal(newTotal);

        if (typeof itemId === 'string' && itemId.startsWith('temp-')) {
            return;
        }

        const currentReq = ++requestCounter.current;
        try {
            const res = await authFetch(apiUrl('/api/cart/update/'), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ item_id: itemId, quantity })
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data?.error || `Failed to update quantity: ${res.status}`);
            }
            if (currentReq === requestCounter.current) {
                updateCartState(data);
            }
        } catch (error) {
            console.error('Error updating cart quantity:', error);
            if (currentReq === requestCounter.current) {
                await fetchCart();
            }
            showToast(error?.message?.includes('Failed to update') ? "Could not update quantity. Please try again." : (error?.message || "Could not update quantity. Please try again."), "error");
        }
    };

    return (
        <CartContext.Provider
            value={{ cartItems, total, addToCart, removeFromCart, updateQuantity, clearCart }}>
            {children}
        </CartContext.Provider>
    );
};

export const useCart = () => {
    return useContext(CartContext);
};
