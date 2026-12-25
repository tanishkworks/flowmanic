import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import LogoArt from '@/components/LogoArt';
import { isCareersMode } from '@/config/siteMode';

export const alt = isCareersMode()
  ? 'Flowmanic: we rewrite your resume so hiring software can read it'
  : 'Flowmanic — AI & n8n Workflow Automation Agency | flowmanic.tech';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpengraphImage() {
  if (!isCareersMode()) {
    return new ImageResponse(
      (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', background: '#ffffff', color: '#000000' }}>
          <div style={{ display: 'flex', fontSize: 146, fontWeight: 900, letterSpacing: -6, lineHeight: 1 }}>AGENCY</div>
          <div style={{ display: 'flex', fontSize: 146, fontWeight: 900, letterSpacing: -6, lineHeight: 1, color: '#0B54F7' }}>AUTOPILOT</div>
          <div style={{ display: 'flex', marginTop: 48, fontSize: 26, fontWeight: 700, letterSpacing: 5 }}>FLOWMANIC · AI AUTOMATION FOR MARKETING AGENCIES</div>
        </div>
      ),
      size,
    );
  }
  const [photo, font] = await Promise.all([
    readFile(join(process.cwd(), 'public/film/preview.jpg'), 'base64'),
    readFile(join(process.cwd(), 'src/app/_fonts/HankenGrotesk-Bold.ttf')),
  ]);
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', color: '#111111', fontFamily: 'Hanken' }}>
        <img src={`data:image/jpeg;base64,${photo}`} alt="" width={1200} height={630} style={{ position: 'absolute', left: 0, top: 0 }} />
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: 580, padding: '56px 0 62px 60px' }}>
          <LogoArt height={46} color="#111111" />
          <div style={{ display: 'flex', fontSize: 61, lineHeight: 1.03, letterSpacing: -2.7 }}>We rewrite your resume so hiring software can read it.</div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: 'Hanken', data: font, weight: 700 }] },
  );
}
