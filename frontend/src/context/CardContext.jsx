import { createContext, useState, useContext, useEffect, useRef, useCallback } from "react";
import { AUTH_CHANGED_EVENT, authFetch, isAdminUser, isAuthenticated } from "../utils/auth";
import { apiUrl } from "../utils/api";
import { useNavigate } from "react-router-dom";
import { useToast } from "./ToastContext";

const CartContext = createContext();
const GUEST_CART_KEY = "guestCartItems";

function readGuestCart() {
    try {
        const raw = localStorage.getItem(GUEST_CART_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writeGuestCart(items) {
    try {
        if (!items || items.length === 0) {
            localStorage.removeItem(GUEST_CART_KEY);
        } else {
            localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
        }
    } catch {
        // ignore storage quota errors
    }
}

function computeTotal(items) {
    return (items || []).reduce(
        (acc, item) => acc + (parseFloat(item.product_price) || 0) * (Number(item.quantity) || 0),
        0
    );
}

export const CartProvider = ({ children }) => {
    const navigate = useNavigate();
    const { showToast } = useToast();
    const requestCounter = useRef(0);
    const [cartItems, setCartItems] = useState(() => {
        if (isAuthenticated()) {
            try {
                const saved = localStorage.getItem('cartItems');
                return saved ? JSON.parse(saved) : [];
            } catch {
                return [];
            }
        }
        return readGuestCart();
    });
    const cartItemsRef = useRef(cartItems);
    useEffect(() => {
        cartItemsRef.current = cartItems;
    }, [cartItems]);
    const cartLoadedRef = useRef(false);
    const [total, setTotal] = useState(() => {
        if (isAuthenticated()) {
            try {
                const saved = localStorage.getItem('cartTotal');
                return saved ? parseFloat(saved) : 0;
            } catch {
                return 0;
            }
        }
        return computeTotal(readGuestCart());
    });
    const [authEpoch, setAuthEpoch] = useState(0);

    useEffect(() => {
        const onAuthChanged = () => setAuthEpoch((v) => v + 1);
        window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
        return () => window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    }, []);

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
        localStorage.removeItem(GUEST_CART_KEY);
    }, []);

    useEffect(() => {
        let cancelled = false;
        if (isAuthenticated() && !isAdminUser()) {
            cartLoadedRef.current = false;
            (async () => {
                const guestItems = readGuestCart();
                if (guestItems.length > 0) {
                    for (const gItem of guestItems) {
                        if (cancelled) break;
                        try {
                            await authFetch(apiUrl('/api/cart/add/'), {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    product_id: gItem.product,
                                    quantity: gItem.quantity || 1,
                                }),
                            });
                        } catch {
                            // continue syncing remaining items
                        }
                    }
                    localStorage.removeItem(GUEST_CART_KEY);
                }
                if (!cancelled) {
                    await fetchCart();
                }
            })();
        } else {
            cartLoadedRef.current = true;
            Promise.resolve().then(() => {
                if (!cancelled) {
                    const guestItems = isAdminUser() ? [] : readGuestCart();
                    cartItemsRef.current = guestItems;
                    setCartItems(guestItems);
                    setTotal(computeTotal(guestItems));
                }
            });
        }
        return () => {
            cancelled = true;
        };
    }, [authEpoch, fetchCart]);

    const addToCart = async (product, quantity = 1) => {
        const loggedIn = isAuthenticated();
        if (loggedIn && !cartLoadedRef.current) {
            await fetchCart();
        }

        const product_id = typeof product === 'object' ? product.id : product;
        const product_name = typeof product === 'object' ? product.name : 'Item';
        const productStock = typeof product === 'object' && product.stock !== undefined ? Number(product.stock) : null;
        if (productStock !== null && productStock <= 0) {
            showToast(`${product_name} is currently out of stock.`, "error");
            return false;
        }

        const currentCartItems = cartItemsRef.current || cartItems;
        const existingItem = currentCartItems.find(
            item => String(item.product) === String(product_id)
        );
        if (existingItem) {
            showToast(`${product_name} is already in your bag.`, "info");
            return false;
        }

        if (!loggedIn) {
            const newItem = {
                id: `guest-${product_id}`,
                product: product_id,
                quantity: quantity,
                product_name: typeof product === 'object' ? product.name : 'Item',
                product_price: typeof product === 'object' ? product.price : 0,
                product_image: typeof product === 'object' ? product.image : null,
                product_stock: productStock,
            };
            const newCartItems = [...currentCartItems, newItem];
            cartItemsRef.current = newCartItems;
            setCartItems(newCartItems);
            setTotal(computeTotal(newCartItems));
            writeGuestCart(newCartItems);
            showToast(`Added ${product_name} to your bag.`, "success");
            return true;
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
            const newTotal = computeTotal(newCartItems);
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
        const current = cartItemsRef.current || cartItems;
        const removedItem = current.find(item => item.id === itemId);
        const newCartItems = current.filter(item => item.id !== itemId);
        const newTotal = computeTotal(newCartItems);

        cartItemsRef.current = newCartItems;
        setCartItems(newCartItems);
        setTotal(newTotal);

        if (!isAuthenticated() || String(itemId).startsWith('guest-')) {
            writeGuestCart(newCartItems);
            showToast(
                removedItem?.product_name
                    ? `Removed ${removedItem.product_name} from your bag.`
                    : "Item removed from your bag.",
                "info"
            );
            return;
        }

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

        const current = cartItemsRef.current || cartItems;
        const target = current.find(item => item.id === itemId);
        if (!isAuthenticated() || String(itemId).startsWith('guest-')) {
            const maxStock = target?.product_stock;
            const cappedQty = typeof maxStock === 'number' && maxStock > 0 ? Math.min(quantity, maxStock) : quantity;
            if (typeof maxStock === 'number' && maxStock > 0 && quantity > maxStock) {
                showToast(`Only ${maxStock} left in stock.`, "info");
            }
            const newCartItems = current.map(item =>
                item.id === itemId ? { ...item, quantity: cappedQty } : item
            );
            cartItemsRef.current = newCartItems;
            setCartItems(newCartItems);
            setTotal(computeTotal(newCartItems));
            writeGuestCart(newCartItems);
            return;
        }

        const newCartItems = current.map(item =>
            item.id === itemId ? { ...item, quantity } : item
        );
        const newTotal = computeTotal(newCartItems);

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
