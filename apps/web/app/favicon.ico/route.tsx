/**
 * Web · app/favicon.ico/route.tsx
 * The browser tab's icon: the same mark the top bar shows.
 *
 * Drawn from the configured name, once, when the admin is built, so renaming
 * the platform renames this too. A PNG inside an ICO, which every browser reads.
 * Layer: web.
 */

import { ImageResponse } from 'next/og';

import { branding } from '@deservefirst/config';

export const dynamic = 'force-static';

const SIZE = 48;

export async function GET(): Promise<Response> {
  const drawn = new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 10,
          background: 'linear-gradient(135deg, #5bbf7a, #2f8f57)',
          color: '#ffffff',
          fontSize: 32,
          fontWeight: 700,
        }}
      >
        {branding.platformName.slice(0, 1).toUpperCase()}
      </div>
    ),
    { width: SIZE, height: SIZE },
  );
  const png = Buffer.from(await drawn.arrayBuffer());

  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2); // an icon
  header.writeUInt16LE(1, 4); // holding one picture
  header.writeUInt8(SIZE, 6);
  header.writeUInt8(SIZE, 7);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.byteLength, 14);
  header.writeUInt32LE(header.byteLength, 18);
  return new Response(Buffer.concat([header, png]), {
    headers: { 'content-type': 'image/x-icon', 'cache-control': 'public, max-age=86400' },
  });
}
