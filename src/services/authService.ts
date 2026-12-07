import apiClient, { extractData, type ApiError } from './apiClient';
import type { User, UserRole, UserStatus } from './usersService';

/**
 * Sign-in, registration and the signed-in user's own account (dash-api /api/auth).
 * Types mirror dash-api src/routes/auth.ts.
 */

/** The short user record sent with a token. */
export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  status: UserStatus;
}

export interface AuthResponse {
  token: string;
  refreshToken: string;
  user: AuthUser;
}

/** Self-registered staff (agent, shop manager) wait for an admin: no token yet. */
export interface PendingRegistration {
  pending_approval: true;
  user: AuthUser;
}

export interface RegisterInput {
  email: string;
  password: string;
  full_name: string;
  phone?: string;
  role?: UserRole;
  /** Role-specific profile fields (farm details, shopName, province …). */
  [field: string]: unknown;
}

export interface LoginCredentials {
  /** Email, or a phone number. */
  email: string;
  password: string;
}

export interface ProfileUpdate {
  full_name?: string;
  phone?: string;
  /** Merged into the stored JSON profile (farmers: farmer profile keys at the top level instead). */
  profile?: Record<string, unknown>;
  [field: string]: unknown;
}

export interface PasswordChange {
  currentPassword: string;
  newPassword: string;
}

/** The token's claims, as GET /auth/verify returns them. */
export interface TokenUser {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}

// Register a new user
export async function register(userData: RegisterInput): Promise<AuthResponse | PendingRegistration> {
  // Validate input data
  if (!userData || !userData.email || !userData.password || !userData.full_name) {
    throw new Error("Email, password, and full name are required");
  }
  
  if (userData.password.length < 8) {
    throw new Error("Password must be at least 8 characters long");
  }
  
  const response = await apiClient.post('/auth/register', userData);
  return extractData<AuthResponse | PendingRegistration>(response);
}

// Login user
export async function login(credentials: LoginCredentials): Promise<AuthResponse> {
  // Validate input credentials
  if (!credentials || !credentials.email || !credentials.password) {
    throw new Error("Email and password are required");
  }
  
  const response = await apiClient.post('/auth/login', credentials);
  const data = extractData<AuthResponse | undefined>(response);
  
  // Validate response structure according to API documentation
  if (!data || !data.token || !data.user) {
    throw new Error("Invalid response format from server");
  }
  
  // Store tokens and user data in localStorage
  localStorage.setItem('token', data.token);
  if (data.refreshToken) {
    localStorage.setItem('refreshToken', data.refreshToken);
  }
  
  // Store user information
  localStorage.setItem('user', JSON.stringify(data.user));
  localStorage.setItem('role', data.user.role);
  localStorage.setItem('id', data.user.id);
  
  return data;
}

// Logout user
export async function logout(): Promise<null | { success: true; message: string }> {
  try {
    const response = await apiClient.post('/auth/logout');
    
    // Clear all user-related data from localStorage
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    localStorage.removeItem('role');
    localStorage.removeItem('id');
    localStorage.removeItem('username');

    return extractData<null>(response);
  } catch (error) {
    // Even if logout fails on the server, we should clear local data
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    localStorage.removeItem('role');
    localStorage.removeItem('id');
    localStorage.removeItem('username');
    
    // If it's a network error, we still consider logout successful locally
    if ((error as Error).message.includes('Network error')) {
      return { success: true, message: 'Logged out successfully' };
    }
    
    throw error;
  }
}

// Get current user profile - role-based endpoint selection
export async function getProfile(): Promise<User> {
  try {
    // Get user role from localStorage
    const userRole = localStorage.getItem('role');
    
    let endpoint: string;
    if (userRole === 'farmer') {
      // Farmers use the enhanced profile endpoint with flattened data
      endpoint = '/users/me';
    } else {
      // Other roles use the standard auth profile endpoint
      endpoint = '/auth/profile';
    }
    
    const response = await apiClient.get(endpoint);
    return extractData<User>(response);
  } catch (error) {
    console.error('Error fetching profile:', error);
    console.error('Error response:', (error as ApiError).response?.data);
    throw error;
  }
}

// Update current user profile - role-based endpoint selection
export async function updateProfile(profileData: ProfileUpdate): Promise<User> {
  // Validate input data
  if (!profileData || typeof profileData !== 'object') {
    throw new Error("Valid profile data is required");
  }
  
  try {
    // Get user role from localStorage
    const userRole = localStorage.getItem('role');
    
    let endpoint: string;
    if (userRole === 'farmer') {
      // Farmers use the enhanced profile endpoint with flattened data structure
      endpoint = '/users/me';
    } else {
      // Other roles use the standard auth profile endpoint
      endpoint = '/auth/profile';
    }
    
    const response = await apiClient.put(endpoint, profileData);
    
    const updatedUser = extractData<User>(response);
    
    // Update user data in localStorage
    if (updatedUser) {
      localStorage.setItem('user', JSON.stringify(updatedUser));
      // Update role if it changed
      if (updatedUser.role) {
        localStorage.setItem('role', updatedUser.role);
      }
      // Update id if it changed
      if (updatedUser.id) {
        localStorage.setItem('id', updatedUser.id);
      }
    }
    
    return updatedUser;
  } catch (error) {
    console.error('Error updating profile:', error);
    console.error('Error response:', (error as ApiError).response?.data);
    throw error;
  }
}

// Change user password
export async function changePassword(passwordData: PasswordChange): Promise<null> {
  // Validate input data
  if (!passwordData || !passwordData.currentPassword || !passwordData.newPassword) {
    throw new Error("Current password and new password are required");
  }
  
  if (passwordData.newPassword.length < 8) {
    throw new Error("New password must be at least 8 characters long");
  }
  
  const response = await apiClient.put('/auth/password', passwordData);
  return extractData<null>(response);
}

// Verify token validity
export async function verifyToken(): Promise<{ user: TokenUser }> {
  try {
    const response = await apiClient.get('/auth/verify');
    return extractData<{ user: TokenUser }>(response);
  } catch (error) {
    const err = error as ApiError;
    throw new Error(err.response?.data?.message || err.message || 'Failed to verify token');
  }
}

// Request a password reset email
export async function forgotPassword(email: string): Promise<{ token?: string } | null> {
  if (!email) {
    throw new Error("Email is required");
  }

  try {
    const response = await apiClient.post('/auth/forgot-password', { email });
    return extractData<{ token?: string } | null>(response);
  } catch (error) {
    const err = error as ApiError;
    throw new Error(err.response?.data?.message || err.message || 'Failed to request password reset');
  }
}

// Reset password with a valid token
export async function resetPassword(token: string, newPassword: string): Promise<null> {
  if (!token || !newPassword) {
    throw new Error("Token and new password are required");
  }

  if (newPassword.length < 8) {
    throw new Error("New password must be at least 8 characters long");
  }

  try {
    const response = await apiClient.post('/auth/reset-password', { token, newPassword });
    return extractData<null>(response);
  } catch (error) {
    const err = error as ApiError;
    throw new Error(err.response?.data?.message || err.message || 'Failed to reset password');
  }
}

// Refresh token
export async function refreshToken(): Promise<{ token: string; user?: AuthUser }> {
  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) {
    throw new Error("No refresh token available");
  }
  
  const response = await apiClient.post('/auth/refresh', { refreshToken });
  const data = extractData<{ token: string; user?: AuthUser } | undefined>(response);
  
  if (data && data.token) {
    localStorage.setItem('token', data.token);
    // Update user data if provided
    if (data.user) {
      localStorage.setItem('user', JSON.stringify(data.user));
      localStorage.setItem('role', data.user.role);
      localStorage.setItem('id', data.user.id);
    }
    return data;
  } else {
    throw new Error("Failed to refresh token");
  }
}