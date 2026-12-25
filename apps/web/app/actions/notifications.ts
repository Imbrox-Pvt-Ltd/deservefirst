'use server';

/**
 * Web · app/actions/notifications.ts
 * The emails a store sends: on or off, who gets them, and their words.
 * Layer: web/actions.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { revalidatePath } from 'next/cache';

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';
import type { EmailPreviewDto, EmailTemplateDto } from '../../lib/types';

const templatePath = (name: string) => `/storefront/notifications/${encodeURIComponent(name)}/template`;

async function write<T>(path: string, method: string, body?: unknown): Promise<ContentResult<T>> {
  try {
    const { data } = await apiFetch<T>(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}

/** The list says who is told and what was reworded, so a change is read again there. */
async function change<T>(handle: string, ...asked: Parameters<typeof write>): Promise<ContentResult<T>> {
  const result = await write<T>(...asked);
  if (result.ok) revalidatePath(settingsPaths.staffNotifications(handle));
  return result;
}

export const switchNotification = async (handle: string, name: string, enabled: boolean) =>
  change<unknown>(handle, `/storefront/notifications/${encodeURIComponent(name)}`, 'PATCH', { enabled });

export const addRecipient = async (handle: string, userId: string) =>
  change<unknown>(handle, '/storefront/notification-recipients', 'POST', { userId });

export const removeRecipient = async (handle: string, userId: string) =>
  change<unknown>(handle, `/storefront/notification-recipients/${encodeURIComponent(userId)}`, 'DELETE');

export const saveEmailTemplate = async (
  handle: string, name: string, template: { subject: string; body: string; version: number },
) => change<EmailTemplateDto>(handle, templatePath(name), 'PUT', template);

export const revertEmailTemplate = async (handle: string, name: string, version: number) =>
  change<EmailTemplateDto>(handle, `${templatePath(name)}/revert`, 'POST', { version });

/** Keeps nothing. */
export const previewEmailTemplate = async (name: string, template: { subject: string; body: string }) =>
  write<EmailPreviewDto>(`${templatePath(name)}/preview`, 'POST', template);
