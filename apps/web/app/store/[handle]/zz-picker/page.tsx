'use client';
import { useState } from 'react';
import { FilePicker } from '../../../../components/FilePicker';
export default function P() {
  const [open, setOpen] = useState(false);
  const [got, setGot] = useState<unknown[]>([]);
  return <><button id="go" onClick={() => setOpen(true)}>go</button><pre id="got">{JSON.stringify(got)}</pre>
    <FilePicker open={open} multiple accept="image/*" onClose={() => setOpen(false)} onSelect={(f) => setGot((a) => [...a, f])} /></>;
}
