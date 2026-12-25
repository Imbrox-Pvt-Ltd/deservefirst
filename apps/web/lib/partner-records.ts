/**
 * Web · lib/partner-records.ts
 * What the partner area's lists are made of, and one page of any of them.
 *
 * These answers carry their own page inside `data`: a partner's endpoint has no
 * other place for it. The figures and rows are the API's; nothing is added here.
 * Layer: web/lib.
 */

import type {
  AppHistoryKind, Connection, PartnerLeadAnswers, PartnerLeadKind, PartnerLeadStatus, PartnerNoticeKind,
} from '@deservefirst/contracts';

export interface PartnerLeadDto extends PartnerLeadAnswers {
  readonly id: string;
  readonly kind: PartnerLeadKind;
  readonly status: PartnerLeadStatus;
  /** What the operator wrote back. */
  readonly answer: string | null;
  readonly createdAt: string;
  readonly decidedAt: string | null;
}

/** The same lead as an operator reads it. */
export interface PlatformLeadDto extends PartnerLeadDto {
  readonly partnerName: string | null;
}

export interface PartnerReferralDto {
  readonly id: string;
  readonly storeName: string | null;
  readonly storeHandle: string | null;
  readonly storeStatus: string | null;
  readonly referredAt: string;
  readonly transferredAt: string | null;
}

export interface PartnerFiguresDto {
  readonly leads: { readonly total: number; readonly thisYear: number };
  readonly referrals: { readonly active: number; readonly thisYear: number };
}

export interface PartnerNoticeDto {
  readonly id: string;
  readonly at: string;
  readonly kind: PartnerNoticeKind;
  readonly subject: string;
  readonly appId?: string;
  readonly scope?: string;
  readonly detail: string | null;
}

export interface PartnerAppAboutDto {
  readonly id: string;
  readonly name: string;
  readonly status: 'draft' | 'published' | 'suspended';
  readonly distribution: 'public' | 'custom';
  readonly suspendedReason: string | null;
  readonly navigationIcon: string | null;
}

export interface AppHistoryDto {
  readonly id: string;
  readonly kind: AppHistoryKind;
  readonly detail: string | null;
  readonly at: string;
  readonly storeId: string | null;
  readonly storeName: string | null;
  readonly storeHandle: string | null;
}

export type RecordPage<T> = Connection<T>;

/** A drawing as the address of a picture. In an `<img>` nothing in it runs. */
export const iconAddress = (svg: string): string => `data:image/svg+xml,${encodeURIComponent(svg)}`;
