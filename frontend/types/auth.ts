export interface AuthUser {
  id: number;
  email: string;
  role: string;
  fullName?: string;
  firstName?: string | null;
  lastName?: string | null;
  nickname?: string | null;
  isActive?: boolean;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: AuthUser;
}

export interface RegisterInput {
  firstName: string;
  lastName: string;
  nickname?: string;
  email: string;
  password: string;
}

export interface UserProfile {
  id: number;
  fullName: string;
  firstName: string | null;
  lastName: string | null;
  nickname: string | null;
  studentId: string | null;
  program: string | null;
  yearLevel: string | null;
  bio: string | null;
  contactNumber: string | null;
  address: string | null;
  email: string;
}
