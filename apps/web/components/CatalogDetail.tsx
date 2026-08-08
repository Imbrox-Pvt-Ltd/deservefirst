'use client';

/**
 * Web · components/CatalogDetail.tsx
 * One catalog: its name, its state, and the moves it can actually make.
 *
 * Only the ALLOWED transitions are offered. The domain declares a state machine
 * — draft ⇄ published, either to archived, archived back to draft — and this
 * screen reads it rather than drawing three buttons and letting the server
 * refuse two of them. A control that exists and then says no is the fake
 * affordance R5 is about.
 *
 * What is deliberately absent: anything about products, buyers or prices. The
 * catalog ITEMS model is not built, and a panel collecting them into a void
 * would be worse than saying so.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  InlineStack,
  Page,
  Text,
  TextField,
} from '@deservefirst/ui';
import { developerPaths } from '@deservefirst/contracts';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { deleteCatalog, renameCatalog, setCatalogStatus } from '../app/actions/catalogs';
import type { CatalogDto } from '../lib/types';

/**
 * The same table the domain declares, mirrored for the buttons.
 *
 * Two copies of one rule is a real cost; it is paid here because the server is
 * the authority and the client still has to know what to draw. The API refuses
 * anything this gets wrong, so the failure mode is a missing button rather than
 * a broken write — and `catalogs-transitions.test.mjs` fails if they drift.
 */
const NEXT: Record<CatalogDto['status'], readonly CatalogDto['status'][]> = {
  draft: ['published', 'archived'],
  published: ['draft', 'archived'],
  archived: ['draft'],
};

const LABEL: Record<CatalogDto['status'], string> = {
  draft: 'Move back to draft',
  published: 'Publish',
  archived: 'Archive',
};

const TONE: Record<CatalogDto['status'], 'success' | 'info' | undefined> = {
  published: 'success',
  draft: 'info',
  archived: undefined,
};

export interface CatalogDetailProps {
  readonly orgId: string;
  readonly catalog: CatalogDto;
  readonly canManage: boolean;
}

export function CatalogDetail({ orgId, catalog, canManage }: CatalogDetailProps) {
  const router = useRouter();
  const [name, setName] = useState(catalog.name);
  const [description, setDescription] = useState(catalog.description);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const dirty = name !== catalog.name || description !== catalog.description;

  const run = (action: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? 'That did not work.');
        return;
      }
      if (after) after();
      else router.refresh();
    });
  };

  return (
    <Page
      title={catalog.name}
      titleMetadata={<Badge tone={TONE[catalog.status]}>{catalog.status}</Badge>}
      backAction={{ content: 'Catalogs', url: developerPaths.catalogs(orgId) }}
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title="That did not work">
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <Card>
          <Box padding="200">
            <BlockStack gap="400">
              <TextField
                label="Name"
                value={name}
                autoComplete="off"
                disabled={pending || !canManage}
                onChange={setName}
              />
              <TextField
                label="Description"
                value={description}
                multiline={4}
                autoComplete="off"
                disabled={pending || !canManage}
                onChange={setDescription}
              />
              {canManage ? (
                <InlineStack gap="200">
                  <Button
                    variant="primary"
                    loading={pending}
                    disabled={!dirty}
                    onClick={() => run(() => renameCatalog(orgId, catalog.id, { name, description }))}
                  >
                    Save
                  </Button>
                </InlineStack>
              ) : null}
            </BlockStack>
          </Box>
        </Card>

        <Card>
          <Box padding="200">
            <BlockStack gap="300">
              <Text as="h2" variant="headingSm">
                Address
              </Text>
              <Text as="p" breakWord>
                {catalog.handle}
              </Text>
              <Text as="p" tone="subdued" variant="bodySm">
                Fixed when the catalog was created. Renaming it above does not change this,
                so anything already pointing at this catalog keeps working.
              </Text>
            </BlockStack>
          </Box>
        </Card>

        {canManage ? (
          <Card>
            <Box padding="200">
              <BlockStack gap="300">
                <Text as="h2" variant="headingSm">
                  State
                </Text>
                <InlineStack gap="200">
                  {NEXT[catalog.status].map((next) => (
                    <Button
                      key={next}
                      loading={pending}
                      tone={next === 'archived' ? 'critical' : undefined}
                      onClick={() => run(() => setCatalogStatus(orgId, catalog.id, next))}
                    >
                      {LABEL[next]}
                    </Button>
                  ))}
                </InlineStack>
                <Text as="p" tone="subdued" variant="bodySm">
                  Publishing offers this catalog to the merchants it was built for.
                  Archiving takes it out of use and keeps it; an archived catalog comes
                  back as a draft so it is looked at before it is offered again.
                </Text>
              </BlockStack>
            </Box>
          </Card>
        ) : null}

        <Card>
          <Box padding="200">
            <BlockStack gap="200">
              <Text as="h2" variant="headingSm">
                What is in it
              </Text>
              <Text as="p" tone="subdued">
                Nothing yet. Choosing the products, the buyers and the prices a catalog
                carries is a separate model, and this install does not have it — so this
                page does not offer a picker that would throw your choices away.
              </Text>
              {canManage ? (
                <Box>
                  <Button
                    tone="critical"
                    loading={pending}
                    onClick={() =>
                      run(
                        () => deleteCatalog(orgId, catalog.id),
                        () => router.push(developerPaths.catalogs(orgId)),
                      )
                    }
                  >
                    Delete catalog
                  </Button>
                </Box>
              ) : null}
            </BlockStack>
          </Box>
        </Card>
      </BlockStack>
    </Page>
  );
}
