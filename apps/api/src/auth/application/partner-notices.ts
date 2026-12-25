/**
 * Auth · application/partner-notices.ts
 * What a partner organization is told: what others decided about its things.
 *
 * Nothing is kept for it. Each line is read off the record of the decision, so
 * it says what is true now and cannot be told twice or forgotten. What a seat
 * may not open, or what belongs to a module that is off, is left out: its line
 * would lead to a screen that refuses.
 * Layer: application.
 */

import type { PartnerNoticeKind } from '@deservefirst/contracts';

import { mergedPage, type MergeWindow } from '../../core/list-engine/merged-page';

export interface PartnerNotice {
  readonly id: string;
  readonly at: Date;
  readonly kind: PartnerNoticeKind;
  /** What it is about: the business in a lead, an app, a campaign or a store. */
  readonly subject: string;
  /** Set where the subject is an app with a screen of its own. */
  readonly appId?: string;
  readonly scope?: string;
  /** What was written with the decision. */
  readonly detail: string | null;
}

export interface PartnerNoticeSource {
  readonly name: string;
  /** What a seat has to hold to read these records on their own screen. */
  readonly permission: string;
  readonly modules: readonly string[];
  read(partnerId: string, window: MergeWindow): Promise<readonly PartnerNotice[]>;
}

export class PartnerNoticeService {
  constructor(
    private readonly sources: readonly PartnerNoticeSource[],
    private readonly isOn: (moduleId: string) => Promise<boolean>,
  ) {}

  async list(
    partnerId: string,
    held: readonly string[],
    request: { readonly after: string | null; readonly before: string | null; readonly limit: number },
  ) {
    const open: PartnerNoticeSource[] = [];
    for (const source of this.sources) {
      if (!held.includes(source.permission)) continue;
      const on = await Promise.all(source.modules.map((id) => this.isOn(id)));
      if (on.every(Boolean)) open.push(source);
    }
    return mergedPage(
      open.map((source) => ({ name: source.name, read: (window: MergeWindow) => source.read(partnerId, window) })),
      request,
    );
  }
}
