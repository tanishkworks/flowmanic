/** Loading placeholders shown by Suspense / loading.tsx while data streams in. */
export function IntegrationsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading integrations">
      <div className="int-grid">
        {Array.from({ length: count }, (_, i) => (
          <div className="sk-card" key={i}>
            <div className="sk sk-line" style={{ width: '38%' }} />
            <div className="sk sk-title" />
            <div className="sk sk-line" />
            <div className="sk sk-line" style={{ width: '80%' }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div className="wrap" aria-busy="true" aria-label="Loading" style={{ paddingTop: 140, paddingBottom: 120 }}>
      <div className="sk sk-line" style={{ width: 140, marginBottom: 24 }} />
      <div className="sk sk-title" style={{ height: 64, width: '70%', marginBottom: 40 }} />
      <div className="detail-grid">
        <div className="sk sk-block" />
        <div className="sk sk-block" style={{ height: 260 }} />
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading leads" style={{ display: 'grid', gap: 10 }}>
      {Array.from({ length: rows }, (_, i) => (
        <div className="sk sk-line" key={i} style={{ height: 44 }} />
      ))}
    </div>
  );
}

const Lines = ({ widths, height = 16 }: { widths: string[]; height?: number }) => (
  <>
    {widths.map((width, i) => (
      <div className="sk sk-line" key={i} style={{ width, height }} />
    ))}
  </>
);

/** The customer dashboard: same head, tabs and sheet as the real page, so nothing jumps when it arrives. */
export function DashboardSkeleton() {
  return (
    <div className="portal-page" role="status">
      <span className="sr-only">Loading your dashboard</span>
      <div className="wrap">
        <div className="pt" aria-hidden="true">
          <div className="pt-title pt-band">
            <div className="sk sk-on-desk" style={{ width: 'min(340px, 70%)', height: 58 }} />
          </div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 28 }}>
            <Lines widths={['110px', '96px', '120px']} height={46} />
          </div>
          <div className="sk-sheet">
            <Lines widths={['45%', '90%', '78%', '84%']} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** The right side of the owner's dashboard. The menu stays where it is. */
export function OwnerSkeleton() {
  return (
    <div role="status" style={{ display: 'grid', gap: 20 }}>
      <span className="sr-only">Loading</span>
      <div className="sk sk-on-desk" aria-hidden="true" style={{ width: 'min(240px, 60%)', height: 36 }} />
      <div className="sk-sheet" aria-hidden="true">
        <Lines widths={['30%', '100%', '100%', '100%', '100%', '100%']} height={28} />
      </div>
    </div>
  );
}

export function CheckoutSkeleton() {
  return (
    <div className="portal-page" role="status">
      <span className="sr-only">Loading the checkout</span>
      <div className="wrap" aria-hidden="true">
        <div className="sk sk-on-desk" style={{ width: 'min(420px, 80%)', height: 58, marginBottom: 18 }} />
        <div className="sk sk-on-desk" style={{ width: 'min(520px, 95%)', height: 24, marginBottom: 40 }} />
        <div className="checkout-grid">
          <div className="sk-sheet">
            <Lines widths={['35%', '100%', '35%', '100%', '35%', '100%']} height={30} />
          </div>
          <div className="sk-sheet">
            <Lines widths={['50%', '70%', '90%', '85%', '80%']} />
          </div>
        </div>
      </div>
    </div>
  );
}
