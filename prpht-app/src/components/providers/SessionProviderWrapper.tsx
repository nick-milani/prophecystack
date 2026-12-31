'use client';

import { SessionProvider } from 'next-auth/react';
import { UserDataGuard } from '@/components/UserDataGuard';

export function SessionProviderWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionProvider>
      <UserDataGuard />
      {children}
    </SessionProvider>
  );
}

