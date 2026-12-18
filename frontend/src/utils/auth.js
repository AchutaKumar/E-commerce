const DEFAULT_STAFF_PERMISSIONS = {
    can_manage_products: true,
    can_manage_orders: true,
    can_manage_customers: true,
    can_manage_marketing: true,
    can_view_analytics: true,
    can_manage_settings: true,
};

export const saveAdminPermissions = (permissions) => {
    if (permissions && typeof permissions === 'object') {
        localStorage.setItem('admin_permissions', JSON.stringify(permissions));
    }
};

export const getAdminPermissions = () => {
    try {
        const raw = localStorage.getItem('admin_permissions');
        if (raw) {
            return JSON.parse(raw);
        }
    } catch {
        // Fallback to full permissions only for legacy tokens before re-sync
    }
    return isAdminUser() ? DEFAULT_STAFF_PERMISSIONS : {};
};

export const AUTH_CHANGED_EVENT = 'loyalkart-auth-changed';

export const saveToken = (token) => {
    if (token && token.access) {
        localStorage.setItem('access_token', token.access);
    }
    if (token && token.refresh) {
        localStorage.setItem('refresh_token', token.refresh);
    }
    if (token && token.is_staff !== undefined) {
        localStorage.setItem('is_staff', token.is_staff ? 'true' : 'false');
    }
    if (token && token.is_seller !== undefined) {
        localStorage.setItem('is_seller', token.is_seller ? 'true' : 'false');
    }
    if (token && token.permissions !== undefined) {
        saveAdminPermissions(token.permissions);
    }
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
};

export const clearToken = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('is_staff');
    localStorage.removeItem('is_seller');
    localStorage.removeItem('admin_permissions');
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
};

export const getAccessToken = () => {
    const token = localStorage.getItem('access_token');
    if (!token || token === 'undefined' || token === 'null') {
        return null;
    }
    return token;
};

export const isTokenExpired = (token) => {
    if (!token) return true;
    try {
        const payloadBase64 = token.split('.')[1];
        const decodedJson = atob(payloadBase64);
        const decoded = JSON.parse(decodedJson);
        const exp = decoded.exp;
        const now = Date.now() / 1000;
        return exp < now;
    } catch {
        return true;
    }
};

export const isAuthenticated = () => {
    const token = getAccessToken();
    if (token) {
        if (isTokenExpired(token)) {
            clearToken();
            return false;
        }
        return true;
    }
    return false;
};

export const isAdminUser = () => {
    return localStorage.getItem('is_staff') === 'true';
};

export const isSellerUser = () => {
    return localStorage.getItem('is_seller') === 'true';
};

export const isSellerOnlyUser = () => {
    return isAuthenticated() && isSellerUser() && !isAdminUser();
};

export const isAdminSession = () => {
    return isAuthenticated() && isAdminUser();
};

export const getPostLoginRoute = (authData) => {
    if (authData?.is_staff) return '/admin';
    if (authData?.is_seller && !authData?.is_staff) return '/seller';
    return '/';
};

export const authFetch = async (url, options = {}) => {
    const token = getAccessToken();
    const headers = options.headers ? { ...options.headers } : {};
    
    if (token) headers['Authorization'] = `Bearer ${token}`;

    if (!(options.body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
    }

    return fetch(url, { ...options, headers });
}
