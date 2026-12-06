import { API_BASE_URL, request, json, setCsrfToken } from "./api";
export interface AuthUser { id: string; email: string; display_name: string | null }
export interface AuthResponse { user: AuthUser; csrf_token: string }
async function accept(promise: Promise<AuthResponse>) {
  const data = await promise; setCsrfToken(data.csrf_token); return data.user;
}
export const authApi = {
  githubStart: (destination: string, register: boolean) => {
    const query = new URLSearchParams({ origin: window.location.origin, next: destination, page: register ? "register" : "login" });
    return `${API_BASE_URL}/api/v1/auth/github/start?${query}`;
  },
  me: () => request<AuthResponse>("/api/v1/auth/me"),
  login: (email: string, password: string) => accept(request<AuthResponse>("/api/v1/auth/login", json({ email, password }))),
  register: (email: string, password: string, display_name: string) => accept(request<AuthResponse>("/api/v1/auth/register", json({ email, password, display_name }))),
  updateProfile: (display_name: string) => accept(request<AuthResponse>("/api/v1/auth/me", {
    ...json({ display_name }), method: "PATCH",
  })),
  logout: async () => { await request<void>("/api/v1/auth/logout", { method: "POST" }); setCsrfToken(""); },
};
