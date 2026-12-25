'use client';

/**
 * UI · kit/Switch.tsx
 * On or off, and it happens at once. A checkbox waits for Save; this does not.
 *
 * A native button with the switch role: Space and Enter press it, and it is
 * read out as on or off. What it is for is said by whatever stands beside it,
 * so `label` is for assistive technology.
 * Layer: ui.
 */

export interface SwitchProps {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
}

export function Switch({ label, checked, onChange, disabled }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      className="df-switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}
