import axios from 'axios';

// Set REACT_APP_API_URL in production. In development the API is on port 5000 of whichever
// host served the page, so a phone on the same Wi-Fi reaches the computer, not itself.
const API_URL = process.env.REACT_APP_API_URL || `http://${window.location.hostname}:5000/api`;

const api = axios.create({ baseURL: API_URL, timeout: 20000 });

// Called when the server rejects our token, so the app can return to the login screen
let onUnauthorized = () => {};
export const setUnauthorizedHandler = (handler) => {
  onUnauthorized = handler;
};

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers['x-auth-token'] = token;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) onUnauthorized();
    return Promise.reject(error);
  }
);

const data = (request) => request.then((response) => response.data);
const enc = encodeURIComponent;

export const register = (userData) => data(api.post('/auth/register', userData));
export const login = (credentials) => data(api.post('/auth/login', credentials));

export const forgotPassword = (identifier) => data(api.post('/auth/forgot-password', { identifier }));
export const resetPassword = (token, password) => data(api.post('/auth/reset-password', { token, password }));

export const updateProfile = (name) => data(api.put('/auth/profile', { name }));
// proof is { password } or { biometric } (a signed fingerprint / Face ID check)
export const verifyPassword = (password) => data(api.post('/auth/verify-password', { password }));
export const verifyIdentity = (proof) => data(api.post('/auth/verify-password', proof));

// Fingerprint / Face ID (WebAuthn passkeys)
export const biometricDevices = () => data(api.get('/auth/biometric'));
export const biometricRegisterOptions = (password) => data(api.post('/auth/biometric/register/options', { password }));
export const biometricRegister = (details) => data(api.post('/auth/biometric/register', details));
export const biometricRemove = (id) => data(api.delete(`/auth/biometric/${encodeURIComponent(id)}`));
export const biometricLoginOptions = () => data(api.post('/auth/biometric/login/options'));
export const biometricLogin = (details) => data(api.post('/auth/biometric/login', details));
export const biometricConfirmOptions = () => data(api.post('/auth/biometric/confirm/options'));
export const updateEmail = (email, password) => data(api.put('/auth/email', { email, password }));
export const changePassword = (currentPassword, newPassword) =>
  data(api.put('/auth/password', { currentPassword, newPassword }));

export const getBalance = (userId) => data(api.get(`/balance/${userId}`));
export const getTransactions = (userId) => data(api.get(`/transactions/history/${userId}`));
export const getSingleTransaction = (id) => data(api.get(`/transactions/${id}`));
export const addTransactionMessage = (id, senderId, message) =>
  data(api.post(`/transactions/message/${id}`, { senderId, message }));

export const lookupRecipient = (identifier) => data(api.get('/lookup', { params: { identifier } }));
export const sendMoney = (transactionData) => data(api.post('/send', transactionData));

export const addCategory = (userId, categoryData) => data(api.post(`/categories/${userId}`, categoryData));
export const deleteCategory = (userId, name) => data(api.delete(`/categories/${userId}/${enc(name)}`));
export const setCategoryLimit = (userId, name, limit) =>
  data(api.put(`/categories/${userId}/${enc(name)}/set-limit`, { limit }));

export const getReminders = () => data(api.get('/reminders'));
export const addReminder = (reminder) => data(api.post('/reminders', reminder));
// proof is the password, or { password } / { biometric }
export const setAutopay = (id, enabled, proof) =>
  data(api.put(`/reminders/${enc(id)}/autopay`, { enabled, ...(typeof proof === 'object' ? proof : { password: proof }) }));
export const deleteReminder = (id) => data(api.delete(`/reminders/${enc(id)}`));

export default api;
