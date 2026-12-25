'use client';

/**
 * Web · components/EmailTemplateEditor.tsx
 * The words of one email the store sends: its subject, its body, what may be
 * put in them, and how it will look.
 *
 * The preview is drawn by the API with the code that sends the email, in a
 * frame where nothing may run or lead anywhere.
 * Layer: web.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { Badge, Banner, BlockStack, Button, Modal, Page, SettingsCard, Text, TextField, toast, useTranslate } from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { previewEmailTemplate, revertEmailTemplate, saveEmailTemplate } from '../app/actions/notifications';
import type { ContentResult } from '../lib/content-admin';
import type { EmailTemplateDto } from '../lib/types';
import { SaveFrame, useRefusalText, type Refusal } from './content/SaveFrame';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

/** As the API allows them. */
const SUBJECT_MAX = 200;
const BODY_MAX = 20_000;

/** The email, with nothing fetched for it: a picture's address would learn who is looking. First, so that it holds for all of it. */
const offline = (html: string): string =>
  `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">${html}`;

export function EmailTemplateEditor({ handle, template: given, canManage }: {
  readonly handle: string;
  readonly template: EmailTemplateDto;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const go = useGuardedPush();
  const say = useRefusalText();
  const [saved, setSaved] = useState(given);
  const [subject, setSubject] = useState(given.subject);
  const [body, setBody] = useState(given.body);
  const [preview, setPreview] = useState(given.preview);
  /** What the preview was drawn from. */
  const [drawn, setDrawn] = useState({ subject: given.subject, body: given.body });
  const [refused, setRefused] = useState<Refusal | null>(null);
  const [reverting, setReverting] = useState(false);
  const [pending, run] = useFormWork((error) => setRefused({ error }));

  const dirty = subject !== saved.subject || body !== saved.body;
  useUnsavedChanges(dirty);
  const list = settingsPaths.staffNotifications(handle);
  const title = t(`notifications.name.${given.name}`);

  const show = (template: EmailTemplateDto) => {
    setSaved(template);
    setSubject(template.subject);
    setBody(template.body);
    setPreview(template.preview);
    setDrawn({ subject: template.subject, body: template.body });
  };
  const store = (send: () => Promise<ContentResult<EmailTemplateDto>>, words: string) =>
    run(async () => {
      setRefused(null);
      const result = await send();
      if (!result.ok || !result.data) return setRefused(result);
      show(result.data);
      toast(words);
      router.refresh();
    });
  const save = () => store(() => saveEmailTemplate(handle, given.name, { subject, body, version: saved.version }), t('state.saved'));
  const revert = () => {
    setReverting(false);
    store(() => revertEmailTemplate(handle, given.name, saved.version), t('emailTemplate.reverted'));
  };
  const draw = () =>
    run(async () => {
      setRefused(null);
      const result = await previewEmailTemplate(given.name, { subject, body });
      if (!result.ok || !result.data) return setRefused({ ...result, again: draw });
      setPreview(result.data);
      setDrawn({ subject, body });
    });

  const wrong = (field: string) => (refused?.field === field ? say(refused) : undefined);
  const stale = drawn.subject !== subject || drawn.body !== body;

  return (
    <Page
      title={title}
      narrowWidth
      titleMetadata={saved.changed ? <Badge>{t('notifications.changed')}</Badge> : undefined}
      backAction={{ content: t('notifications.staff'), url: list, onAction: () => go(list) }}
      secondaryActions={canManage && saved.changed
        ? [{ content: t('emailTemplate.revert'), disabled: pending, onAction: () => setReverting(true) }]
        : []}
    >
      <SaveFrame
        dirty={dirty && canManage}
        saving={pending}
        refusal={refused}
        onSave={save}
        onDiscard={() => { setSubject(saved.subject); setBody(saved.body); setRefused(null); }}
        onReload={() => window.location.reload()}
      >
        {canManage ? null : <Banner tone="info">{t('settings.general.readOnly')}</Banner>}
        {saved.unconfirmed.length > 0 ? (
          <Banner tone="warning" title={t('emailTemplate.unconfirmed')}>
            <Text as="p" breakWord>{t('emailTemplate.unconfirmed.body', { emails: saved.unconfirmed.join(', ') })}</Text>
          </Banner>
        ) : null}
        <SettingsCard>
          <TextField
            label={t('emailTemplate.subject')}
            value={subject}
            onChange={setSubject}
            maxLength={SUBJECT_MAX}
            autoComplete="off"
            disabled={!canManage || pending}
            error={wrong('subject')}
          />
          <TextField
            label={t('emailTemplate.body')}
            value={body}
            onChange={setBody}
            multiline={16}
            monospaced
            maxLength={BODY_MAX}
            autoComplete="off"
            disabled={!canManage || pending}
            helpText={t('emailTemplate.body.help')}
            error={wrong('body')}
          />
        </SettingsCard>

        <SettingsCard
          title={t('emailTemplate.preview')}
          description={t('emailTemplate.preview.help')}
          actions={canManage ? <Button size="slim" disabled={!stale || pending} onClick={draw}>{t('emailTemplate.preview.update')}</Button> : undefined}
        >
          {preview ? (
            <BlockStack gap="300">
              {stale ? <Text as="p" tone="subdued">{t('emailTemplate.preview.stale')}</Text> : null}
              {preview.removed.length > 0 ? (
                <Banner tone="warning">{t('emailTemplate.removed', { removed: preview.removed.join(', ') })}</Banner>
              ) : null}
              <Text as="p" fontWeight="medium" breakWord>{preview.subject}</Text>
              <iframe className="df-emailpreview" title={t('emailTemplate.preview')} sandbox="" referrerPolicy="no-referrer" srcDoc={offline(preview.html)} />
            </BlockStack>
          ) : (
            <Banner tone="warning">{t('emailTemplate.preview.none')}</Banner>
          )}
        </SettingsCard>

        <SettingsCard title={t('emailTemplate.values')} description={t('emailTemplate.values.help')}>
          <dl className="df-emailvalues">
            {saved.values.map((name) => (
              <div key={name}>
                <dt><code>{`{{ ${name} }}`}</code></dt>
                <dd>
                  {t(`emailTemplate.value.${name}`)}
                  {saved.subjectValues.includes(name) ? '' : ` ${t('emailTemplate.values.bodyOnly')}`}
                </dd>
              </div>
            ))}
          </dl>
        </SettingsCard>
      </SaveFrame>

      {reverting ? (
        <Modal
          open
          destructive
          title={t('emailTemplate.revert.title')}
          onClose={() => setReverting(false)}
          primaryAction={{ content: t('emailTemplate.revert'), onAction: revert }}
        >
          <Text as="p">{t('emailTemplate.revert.body')}</Text>
        </Modal>
      ) : null}
    </Page>
  );
}
