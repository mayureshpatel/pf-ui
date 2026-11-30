export interface AuthRequest {
  username: string;
  password: string;
}

export interface RegistrationRequest {
  username: string;
  email: string;
  password: string;
  website: string;
}

export interface AuthResponse {
  token: string;
}

export interface User {
  id: number;
  username: string;
  email: string;
}

export interface JwtPayload {
  sub: string;
  userId: number;
  email: string;
  iat: number;
  exp: number;
}
