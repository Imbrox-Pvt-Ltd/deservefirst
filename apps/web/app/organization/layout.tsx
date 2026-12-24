/**
 * Web · app/organization/layout.tsx
 * The organisation, under what still has to be done about the account.
 * Layer: web.
 */

import type { ReactNode } from 'react';

import { AccountNotices } from '../../components/account/AccountNotices';

export default function OrganizationLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AccountNotices />
      {children}
    </>
  );
}
