import { ImageResponse } from 'next/og';
import { isCareersMode } from '@/config/siteMode';

export const alt = isCareersMode()
  ? 'Flowmanic: we rewrite your resume so hiring software can read it'
  : 'Flowmanic — AI & n8n Workflow Automation Agency | flowmanic.tech';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

function Line({ w, mark }: { w: number; mark?: boolean }) {
  return <div style={{ display: 'flex', width: w, height: 14, background: mark ? '#ffb71b' : '#c2d0c8', marginTop: 16 }} />;
}

export default function OpengraphImage() {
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
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#ffb71b', color: '#0b3d2e' }}>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', width: 720, paddingLeft: 72 }}>
          <div style={{ display: 'flex', fontSize: 34, marginBottom: 28 }}>Flowmanic</div>
          <div style={{ display: 'flex', fontSize: 70, lineHeight: 1.06, letterSpacing: -2 }}>We rewrite your resume so hiring software can read it.</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', width: 350, height: 495, marginTop: 70, marginLeft: 40, padding: 36, background: '#fff', transform: 'rotate(-7deg)', boxShadow: '26px 30px 0 #cf7d00' }}>
          <div style={{ display: 'flex', width: 190, height: 28, background: '#0b3d2e' }} />
          <Line w={270} />
          <div style={{ display: 'flex', width: 120, height: 18, background: '#0b3d2e', marginTop: 44 }} />
          <Line w={278} />
          <Line w={150} mark />
          <Line w={250} />
          <Line w={200} mark />
          <div style={{ display: 'flex', width: 90, height: 18, background: '#0b3d2e', marginTop: 44 }} />
          <Line w={270} />
          <Line w={130} mark />
        </div>
        <div style={{ display: 'flex', position: 'absolute', left: 1010, top: 424, width: 230, height: 118, background: '#ff8fb0', transform: 'rotate(8deg)', boxShadow: '14px 16px 0 #cf7d00' }}>
          <div style={{ display: 'flex', marginTop: 26, marginLeft: 26, width: 120, height: 14, background: '#0b3d2e' }} />
        </div>
      </div>
    ),
    size,
  );
}
