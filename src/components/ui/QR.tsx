import { useMemo } from 'react';
import QRCode from 'qrcode';

/** Pure-SVG QR renderer (offline, synchronous) using the `qrcode` encoder. */
export function QR({ value, size = 160, fg = 'currentColor', bg = 'transparent', className, label }: { value: string; size?: number; fg?: string; bg?: string; className?: string; label?: string }) {
  const { path, n } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    let d = '';
    for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) if (qr.modules.get(x, y)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
    return { path: d, n: count + 4 };
  }, [value]);
  return (
    <svg viewBox={`0 0 ${n} ${n}`} width={size} height={size} className={className} role="img" aria-label={label ?? 'QR code'} shapeRendering="crispEdges">
      <rect width={n} height={n} fill={bg} />
      <path d={path} fill={fg} />
    </svg>
  );
}

export const ticketPayload = (regId: string, code: string) => `EVENTOPIA|${regId}|${code}`;
