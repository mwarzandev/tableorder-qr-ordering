'use client';
import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { getStoredUser, getToken } from './api';

export const HOME_FOR_ROLE = { ADMIN: '/admin', KITCHEN: '/kitchen', WAITER: '/admin/orders' };

// Protects a page: redirects to /login if not logged in or the role is not allowed.
export function useRequireAuth(roles) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState(null);
  const key = roles?.join(',');

  useEffect(() => {
    const u = getStoredUser();
    if (!getToken() || !u) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (key && !key.split(',').includes(u.role)) {
      router.replace(HOME_FOR_ROLE[u.role] || '/login');
      return;
    }
    setUser(u);
  }, [router, pathname, key]);

  return user;
}
