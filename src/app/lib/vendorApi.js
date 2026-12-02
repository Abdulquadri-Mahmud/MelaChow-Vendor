import axios from "axios";
import { TokenManager } from "./auth-token";

const BASE_URL = "/api";

const API = axios.create({
  baseURL: BASE_URL,
  withCredentials: true, // ✅ Important: Send cookies with every request
});

// Add request interceptor to attach vendor token
API.interceptors.request.use(
  (config) => {
    const token = TokenManager.getToken('vendor');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let vendorRefreshPromise = null;

export const refreshVendorAccessToken = async () => {
  if (!vendorRefreshPromise) {
    vendorRefreshPromise = axios
      .post("/api/vendor/auth/refresh", {}, { withCredentials: true })
      .then((res) => {
        const refreshed = res.data?.accessToken || res.data?.token;
        if (refreshed) {
          TokenManager.setToken(refreshed, "vendor");
        }
        return refreshed || true;
      })
      .finally(() => {
        vendorRefreshPromise = null;
      });
  }
  return vendorRefreshPromise;
};

// Interceptor to refresh expired vendor access token once, then handle 401 globally
API.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const requestUrl = originalRequest?.url || "";
    const isAuthRequest = requestUrl.includes("/vendor/auth/");

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._vendorRetry &&
      !isAuthRequest
    ) {
      originalRequest._vendorRetry = true;
      try {
        const refreshed = await refreshVendorAccessToken();
        if (typeof refreshed === "string" && refreshed) {
          originalRequest.headers = originalRequest.headers || {};
          originalRequest.headers.Authorization = `Bearer ${refreshed}`;
        }
        return API(originalRequest);
      } catch {
        // Fall through to unauthorized handling
      }
    }

    if (error.response && error.response.status === 401) {
      if (!error.config?.metadata?.suppressUnauthorized && typeof window !== "undefined") {
        window.dispatchEvent(new Event("vendor:unauthorized"));
      }
    }
    return Promise.reject(error);
  }
);

export const getVendorDetails = async () => {
  try {
    const response = await API.get(`/vendors/get-vendor`, {
      metadata: { suppressUnauthorized: true },
    });
    
    return response.data;
  } catch (error) {
    if (error.response && error.response.status === 401) return null;
    throw error;
  }
};

export const getVendorWallet = async () => {
    const response = await API.get(`/vendors/get-wallet`);
    return response.data;
};

export const setVendorLiveStatus = async (isLive) => {
  const response = await API.patch('/vendors/live-status', { isLive });
  return response.data;
};

export const updateVendorAvailability = async (payload, currentOpeningHours = null) => {
  try {
    const response = await API.patch('/vendors/availability', payload);
    return response.data;
  } catch (error) {
    // Graceful fallback if hitting a staging API build that doesn't yet expose PATCH /vendors/availability
    if (error?.response?.status === 404 && currentOpeningHours !== undefined) {
      const mergedOpeningHours = {
        ...(currentOpeningHours || {}),
        availability: {
          ...(currentOpeningHours?.availability || {}),
          ...payload,
        },
      };
      const fallback = await API.patch('/vendors/update-vendor', {
        openingHours: mergedOpeningHours,
      });
      return fallback.data;
    }
    throw error;
  }
};

export const getVendorAnalytics = async (timeframe = "30d") => {
  const response = await API.get(`/vendors/analytics`, {
    params: { timeframe },
    metadata: { suppressUnauthorized: true },
  });
  return response.data;
};

// --- PAYOUT & BANK MANAGEMENT ---
export const getBankList = async () => {
    const response = await API.get('/wallet/banks');
    return response.data;
};

export const resolveBankAccount = async (account_number, bank_code) => {
    const response = await API.get(`/wallet/resolve-account?account_number=${account_number}&bank_code=${bank_code}`);
    return response.data;
};

export const saveVendorBankAccount = async (data) => {
    const response = await API.post('/wallet/bank-account', data);
    return response.data;
};

export const removeVendorBankAccount = async () => {
    const response = await API.delete('/wallet/bank-account');
    return response.data;
};

export const initiateWithdrawal = async (amount) => {
    const response = await API.post('/wallet/withdraw', { amount });
    return response.data;
};

export const getVendorPayoutDetails = async () => {
    const response = await API.get('/vendors/payout-details');
    return response.data; // Returns { success: true, payoutDetails: {...} | null }
};

export const getWithdrawalHistory = async () => {
    const response = await API.get('/wallet/withdrawals');
    return response.data;
};

export const getVendorOrders = async () => {
  const response = await API.get(`/vendors/orders`);
  return response.data;
};

export const getVendorOrderById = async (orderId) => {
  const response = await API.get(`/vendors/orders/${orderId}`);
  return response.data;
};

export const isValidOrderId = (value) =>
  typeof value === "string" && (
    /^[0-9a-fA-F]{24}$/.test(value) ||
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/.test(value)
  );

export const updateOrderStatus = async (vendorOrderId, status) => {
  // ✅ Validate vendorOrderId format (MongoDB ObjectId = 24 hex characters)
  if (!isValidOrderId(vendorOrderId)) {
    console.error('❌ Invalid vendorOrderId format:', vendorOrderId);
    throw new Error('Invalid order ID format. Please refresh the page and try again.');
  }

  try {
    const response = await API.patch(`/vendors/orders/${vendorOrderId}/update`, { 
      status,
      notify: false // 🔕 Suppress push notification to user
    });
    return response.data;
  } catch (error) {
    console.error(`❌ API: Status update failed`, {
      vendorOrderId,
      status,
      error: error.response?.data || error.message
    });
    throw error;
  }
};

export const completeOrder = async (vendorOrderId) => {
  // ✅ Validate vendorOrderId format
  if (!isValidOrderId(vendorOrderId)) {
    console.error('❌ Invalid vendorOrderId format for completion:', vendorOrderId);
    throw new Error('Invalid order ID format.');
  }

  try {
    const response = await API.patch(`/vendors/orders/${vendorOrderId}/complete`, {
      notify: false // 🔕 Suppress push notification to user
    });
    return response.data;
  } catch (error) {
    console.error(`❌ API: Order completion failed`, {
      vendorOrderId,
      error: error.response?.data || error.message
    });
    throw error;
  }
};

export const getVendorReviews = async () => {
  const response = await API.get('/vendors/reviews');
  return response.data;
};

// Rider Management
export const getVendorRiders = async (vendorId) => {
  const response = await API.get(`/vendors/${vendorId}/riders`);
  // console.log(response);
  return response.data;
};

export const createVendorRider = async (vendorId, riderData) => {
  const response = await API.post(`/vendors/${vendorId}/riders`, riderData);
  return response.data;
};

export const getAvailableRiders = async (vendorId) => {
  const response = await API.get(`/vendors/${vendorId}/riders/available`);
  return response.data;
};

export const assignRiderToOrder = async (vendorId, orderId, riderId) => {
  const response = await API.post(`/vendors/${vendorId}/orders/${orderId}/assign-rider`, { 
    riderId,
    notify: false // 🔕 Suppress push notification to user
  });
  return response.data;
};

export const updateVendorRider = async (vendorId, riderId, riderData) => {
  const response = await API.patch(`/vendors/${vendorId}/riders/${riderId}`, riderData);
  return response.data;
};

export const deactivateVendorRider = async (vendorId, riderId) => {
  const response = await API.delete(`/vendors/${vendorId}/riders/${riderId}`);
  return response.data;
};

// ── Disputed Delivery — Vendor Remake Response ─────────────────────────────────
/**
 * Respond YES or NO to a "Can you remake this order?" notification.
 *
 * POST /vendors/orders/:vendorOrderId/remake-response
 * Body: { decision: 'yes' | 'no' }
 *
 * @param {string} vendorOrderId - MongoDB _id of the VendorOrder (from notification.orderDatabaseId)
 * @param {'yes'|'no'} decision
 */
export const respondToRemakeRequest = async (vendorOrderId, decision) => {
  const response = await API.post(`/vendors/orders/${vendorOrderId}/remake-response`, { decision });
  return response.data;
};

export default API;
export const requestVendorPickupCode = async (orderId) => (await API.post(`/vendors/orders/${orderId}/pickup-code`, {})).data;
