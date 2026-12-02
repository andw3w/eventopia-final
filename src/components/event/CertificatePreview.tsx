import type { CertificateData } from '@/lib/pdf';
import { QR } from '@/components/ui/QR';
import { LogoMark } from '@/components/brand/Logo';
import { BRAND } from '@/lib/brand';
import { cn } from '@/lib/utils';

/** On-screen certificate preview mirroring the generated PDF layout. */
export function CertificatePreview({ d, className }: { d: CertificateData; className?: string }) {
  const serif = d.style === 'minimal' ? 'font-sans' : 'font-display';
  return (
    <div className={cn('@container relative aspect-[297/210] w-full overflow-hidden rounded-xl bg-[#F2EDEB] text-[#151717] shadow-lift', className)} style={{ containerType: 'inline-size' }} aria-label={`Certificate preview for ${d.participant}`} role="img">
      {d.style === 'modern' ? (
        <div className="absolute inset-y-0 left-0 w-[23.5%] bg-[#1F2526]">
          <div className="absolute left-1/2 top-[71%] aspect-square w-[130%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#A8A098]" />
          <div className="absolute left-1/2 top-[71%] aspect-square w-[85%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#1F2526]" />
          <div className="absolute left-1/2 top-[71%] aspect-square w-[22%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#CFB68F]" />
          <div className="absolute left-1/2 top-[9%] -translate-x-1/2 rounded-full bg-[#F2EDEB] p-[3%]"><LogoMark size={36} /></div>
        </div>
      ) : (
        <>
          <div className="absolute inset-[3%] border-[2px] border-[#1F2526]" />
          {d.style === 'classic' && <div className="absolute inset-[4.5%] border border-[#CFB68F]" />}
        </>
      )}
      <div className={cn('absolute inset-y-0 flex flex-col items-center px-[4%] text-center', d.style === 'modern' ? 'left-[23.5%] right-0 pt-[7%]' : 'inset-x-0 pt-[6%]')}>
        {d.style !== 'modern' && <LogoMark size={30} />}
        <p className="mt-[1.5%] font-sans font-bold uppercase text-[#1F2526]" style={{ fontSize: 'clamp(5px, 1.35cqw, 11px)', letterSpacing: '0.2em' }}>{BRAND.name}</p>
        <p className={cn(serif, 'mt-[2%] font-bold leading-none')} style={{ fontSize: 'clamp(12px, 5.2cqw, 44px)' }}>{d.title}</p>
        <p className={cn(serif, 'mt-[1.8%] italic text-[#5B5A58]')} style={{ fontSize: 'clamp(7px, 2cqw, 16px)' }}>{d.subtitle}</p>
        <p className={cn(serif, 'mt-[1.5%] border-b border-[#CFB68F] px-[6%] pb-[0.8%] font-bold italic text-[#1F2526]')} style={{ fontSize: 'clamp(13px, 5cqw, 42px)' }}>{d.participant}</p>
        <p className="mt-[2.5%] max-w-[80%] font-sans leading-relaxed" style={{ fontSize: 'clamp(6px, 1.7cqw, 14px)' }}>{d.body}, held on {d.eventDate} at the {d.venue}.</p>
        <div className="absolute bottom-[13%] flex w-[78%] justify-between gap-[6%]">
          {[[d.signatory1, d.signatory1Title], [d.signatory2, d.signatory2Title]].map(([n, t], i) => n ? (
            <div key={i} className="flex-1">
              <p className={cn(serif, 'italic text-[#1F2526]')} style={{ fontSize: 'clamp(7px, 2.2cqw, 18px)' }}>{n}</p>
              <div className="mx-auto my-[2%] h-px w-[85%] bg-[#151717]/60" />
              <p className="font-sans font-semibold" style={{ fontSize: 'clamp(5px, 1.3cqw, 11px)' }}>{n}</p>
              <p className="font-sans text-[#5B5A58]" style={{ fontSize: 'clamp(4px, 1.1cqw, 9px)' }}>{t}</p>
            </div>
          ) : <div key={i} className="flex-1" />)}
        </div>
      </div>
      <div className="absolute bottom-[7%] right-[5%] flex flex-col items-center">
        <div className="w-[9cqw] min-w-[30px]"><QR value={`EVENTOPIA-CERT|${d.verifyCode}`} size={100} fg="#1F2526" className="h-auto w-full" label="Verification QR" /></div>
        <p className="font-mono text-[#5B5A58]" style={{ fontSize: 'clamp(4px, 0.9cqw, 8px)' }}>{d.verifyCode}</p>
      </div>
      <p className="absolute bottom-[4.2%] left-0 right-0 text-center font-sans text-[#5B5A58]" style={{ fontSize: 'clamp(4px, 0.95cqw, 8px)' }}>Issued with Eventopia · verify with the code shown</p>
    </div>
  );
}

export const verifyCodeFor = (regId: string, eventId: string) => {
  let h = 0;
  for (const c of regId + eventId) h = (h * 33 + c.charCodeAt(0)) >>> 0;
  return `CERT-${h.toString(36).toUpperCase().padStart(7, '0').slice(0, 7)}`;
};
