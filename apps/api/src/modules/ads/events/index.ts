/**
 * Ads · events/index.ts
 * The typed, versioned events this module emits. Other modules consume these
 * through contracts/ and never reach into the campaign tables (§14.4).
 *
 * Both were already declared in `ads.manifest.ts` and emitted by name as string
 * literals, which is how the module passed review while missing this folder —
 * the events were real, the constants naming them were not.
 * Layer: events.
 */

export const AD_EVENTS = {
  campaignSubmitted: 'ads.campaign.submitted',
  campaignDecided: 'ads.campaign.decided',
} as const;

export type AdEventType = (typeof AD_EVENTS)[keyof typeof AD_EVENTS];
