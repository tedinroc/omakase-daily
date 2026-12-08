/**
 * Bespoke Kyoto lacquer UI SVG icons (zero raw OS emojis in app chrome).
 * Crisp at all Retina DPRs and consistent across iOS, Android, macOS, and Windows.
 */

export function iconLantern(lit: boolean, size = 20): string {
  if (lit) {
    return `<svg class="ui-icon lantern-lit" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 2v2M9 4h6M9 20h6M12 20v2" stroke="#f0c869" stroke-width="1.8" stroke-linecap="round"/>
      <rect x="6" y="5" width="12" height="14" rx="5.5" fill="#df4932" stroke="#f7cb75" stroke-width="1.6"/>
      <path d="M6.4 9.5h11.2M6.4 14.5h11.2" stroke="#8f2114" stroke-width="1.1"/>
      <ellipse cx="10.5" cy="11.5" rx="2.4" ry="4" fill="#ffdf8a" opacity="0.65"/>
    </svg>`;
  }
  return `<svg class="ui-icon lantern-off" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 2v2M9 4h6M9 20h6" stroke="#5d4f43" stroke-width="1.6" stroke-linecap="round"/>
    <rect x="6" y="5" width="12" height="14" rx="5.5" fill="#231c18" stroke="#5d4f43" stroke-width="1.5"/>
    <path d="M6.6 9.5h10.8M6.6 14.5h10.8" stroke="#3c322b" stroke-width="1"/>
  </svg>`;
}

export function iconLanternRow(count: number, size = 24): string {
  let out = '';
  for (let i = 0; i < 3; i++) {
    out += iconLantern(i < count, size);
  }
  return out;
}

export function iconFlame(size = 13): string {
  return `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12.5 2.5C15.8 6.4 18 9.2 18 13.4a6 6 0 1 1-12 0c0-2.7 1.4-5.1 3.3-7.1.3 1.8 1.2 2.9 2.3 3.2-.4-2.4-.1-4.8.9-7z" fill="#f06e35" stroke="#ffd478" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M12 18.2a2.5 2.5 0 0 1-2.5-2.5c0-1.3.9-2.5 2.2-3.4.9 1 1.8 2 1.8 3.4a2.5 2.5 0 0 1-1.5 2.5z" fill="#ffe694"/>
  </svg>`;
}

export function iconSound(muted: boolean, size = 16): string {
  if (muted) {
    return `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" opacity="0.28"/>
      <line x1="22" y1="9" x2="16" y2="15"/>
      <line x1="16" y1="9" x2="22" y2="15"/>
    </svg>`;
  }
  return `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" opacity="0.28"/>
    <path d="M15.5 8.5a5 5 0 0 1 0 7"/>
    <path d="M18.8 5.5a9.2 9.2 0 0 1 0 13"/>
  </svg>`;
}

export function iconLock(size = 9): string {
  return `<svg class="ui-icon lock-ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="5" y="11" width="14" height="10" rx="2"/>
    <path d="M8 11V7a4 4 0 0 1 8 0v4"/>
  </svg>`;
}
