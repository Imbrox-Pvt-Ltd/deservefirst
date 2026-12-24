/**
 * Web · app/account/layout.tsx
 * A person’s own account, under what still has to be done about the account.
 * Layer: web.
 */

import type { ReactNode } from 'react';

import { AccountNotices } from '../../components/account/AccountNotices';

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AccountNotices />
      {children}
    </>
  );
}
