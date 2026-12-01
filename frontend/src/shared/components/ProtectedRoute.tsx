import React, { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../api/httpClient';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';
import { AuthUser } from '../types/volleyball.types';
import { BrandLoaderPill } from './LoadingUI';

type UserRole = AuthUser['role'];

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
}

function isJwtExpiredOrMalformed(token: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const payload = JSON.parse(atob(padded)) as { exp?: number; sub?: number };
    if (!payload.sub) return true;
    if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  allowedRoles,
}) => {
  const location = useLocation();
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);
  const logout = useAuthStore((s) => s.logout);

  const hasLocalSession = Boolean(token && user);
  const isTokenInvalid = !token || isJwtExpiredOrMalformed(token);

  const {
    data: verifiedUser,
    isLoading,
    isError,
  } = useQuery<AuthUser>({
    queryKey: ['auth-me', token],
    queryFn: () => apiFetch<AuthUser>('/auth/me'),
    enabled: hasLocalSession && !isTokenInvalid,
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (hasLocalSession && isTokenInvalid) {
      logout();
    }
  }, [hasLocalSession, isTokenInvalid, logout]);

  useEffect(() => {
    if (isError && token) {
      logout();
    }
  }, [isError, token, logout]);

  useEffect(() => {
    if (
      verifiedUser &&
      token &&
      (!user ||
        user.id !== verifiedUser.id ||
        user.role !== verifiedUser.role ||
        user.email !== verifiedUser.email ||
        user.name !== verifiedUser.name)
    ) {
      setSession(token, verifiedUser);
    }
  }, [verifiedUser, token, user, setSession]);

  const effectiveUser = verifiedUser ?? user;
  const isRoleDenied = Boolean(
    effectiveUser &&
      allowedRoles &&
      allowedRoles.length > 0 &&
      !allowedRoles.includes(effectiveUser.role),
  );

  useEffect(() => {
    if (!isLoading && !isError && isRoleDenied) {
      useToastStore
        .getState()
        .error('No tienes permisos suficientes para acceder a esa sección.');
    }
  }, [isLoading, isError, isRoleDenied]);

  if (!hasLocalSession || isTokenInvalid || isError) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (isLoading && !verifiedUser) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <BrandLoaderPill label="Verificando sesión y permisos..." />
      </div>
    );
  }

  if (!effectiveUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (isRoleDenied) {
    const fallbackRoute =
      effectiveUser.role === 'REFEREE' ? '/referee/matches' : '/tournaments';
    return <Navigate to={fallbackRoute} replace />;
  }

  return <Outlet />;
};
