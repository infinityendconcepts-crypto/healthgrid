import axios from "axios";

export const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export const api = axios.create({ baseURL: API });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("hg_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Sessions live in the demo API's in-memory store, so a backend restart
// invalidates tokens. Send the user back to sign in instead of leaving a
// broken page full of silent 401 failures.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const path = window.location.pathname;
      const hadSession = Boolean(localStorage.getItem("hg_token"));
      clearAuth();
      if (hadSession && path.startsWith("/app") && path !== "/login") {
        window.location.assign("/login");
      }
    }
    return Promise.reject(error);
  }
);

export const setToken = (t) => {
  if (t) localStorage.setItem("hg_token", t);
  else localStorage.removeItem("hg_token");
};

export const getToken = () => localStorage.getItem("hg_token");

export const saveUser = (u) => localStorage.setItem("hg_user", JSON.stringify(u));
export const getUser = () => {
  try {
    return JSON.parse(localStorage.getItem("hg_user"));
  } catch {
    return null;
  }
};
export const clearAuth = () => {
  localStorage.removeItem("hg_token");
  localStorage.removeItem("hg_user");
};
