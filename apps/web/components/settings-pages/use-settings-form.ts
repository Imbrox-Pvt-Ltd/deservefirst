'use client';

/**
 * Web · components/settings-pages/use-settings-form.ts
 * One settings form: what is saved, what is typed, and the save.
 *
 * A refusal leaves what was typed where it is, and names the field it is about.
 * Layer: web.
 */

import { toast, useTranslate } from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import type { ContentResult } from '../../lib/content-admin';
import { attempt } from '../../lib/content-attempt';
import { useRefusalText, type Refusal } from '../content/SaveFrame';
import { useUnsavedChanges } from '../platform/UnsavedGuard';

export function useSettingsForm<Form, Answer>({ given, send, formOf }: {
  readonly given: Form;
  /** Sends what differs. */
  readonly send: (form: Form, saved: Form) => Promise<ContentResult<Answer>>;
  /** What was saved, as the form holds it. */
  readonly formOf: (answer: Answer, typed: Form) => Form;
}) {
  const t = useTranslate();
  const router = useRouter();
  const refusalText = useRefusalText();
  const [saved, setSaved] = useState(given);
  const [form, setForm] = useState(given);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [saving, startTransition] = useTransition();
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  useUnsavedChanges(dirty);

  const save = () => {
    if (!dirty || saving) return;
    startTransition(async () => {
      const result = await attempt(() => send(form, saved));
      if (!result.ok || result.data === undefined) return setRefusal(result);
      const stored = formOf(result.data, form);
      setRefusal(null);
      setSaved(stored);
      setForm(stored);
      toast(t('state.saved'));
      router.refresh();
    });
  };
  const discard = () => {
    setForm(saved);
    setRefusal(null);
  };

  return {
    form,
    set: (change: Partial<Form>) => setForm((current) => ({ ...current, ...change })),
    errorFor: (field: string) => (refusal?.field === field && !refusal.conflict ? refusalText(refusal) : undefined),
    save,
    frame: {
      dirty, saving, refusal, onSave: save, onDiscard: discard,
      onReload: () => {
        discard();
        setTimeout(() => window.location.reload());
      },
    },
  };
}

/** Keeps only what differs. */
export const changed = <T extends Readonly<Record<string, unknown>>>(form: T, saved: T): Partial<T> =>
  Object.fromEntries(Object.entries(form).filter(([key, value]) => value !== saved[key])) as Partial<T>;
