export interface AuthenticatedUser {
  id: number;
  email: string;
  role: string;
}

export interface AccessTokenPayload {
  sub: number;
  email: string;
  role: string;
  iat: number;
  exp: number;
  jti: string;
}
