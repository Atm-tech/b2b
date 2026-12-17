import { lazy, Suspense, useState, type ReactNode } from 'react';
import './ana-owner.css';
const Ledger = lazy(() => import('./OwnerLedger'));
const Daily = lazy(() => import('./DailyLedger'));
type Page = 'Daily upload' | 'Statements' | 'home' | 'B-B' | 'Payment Tracker' | 'Party' | 'Statutory';

export function AnaOwnerHome({
  enabled,
  token,
  logout,
  children,
}: {
  enabled: boolean;
  token: string;
  logout: () => void;
  children: ReactNode;
}) {
  const [page, setPage] = useState<Page>('home');
  if (!enabled) return <>{children}</>;
  if (page === 'B-B')
    return (
      <>
        <div className="ao-return">
          <button onClick={() => setPage('home')}>← ANA home</button>
          <span>B-B · Operations</span>
        </div>
        {children}
      </>
    );
  if (page === 'Party' || page === 'Daily upload')
    return (
      <main className="ao-shell ana-theme">
        <Suspense fallback={<p>Opening ledger...</p>}>
          <Daily token={token} upload={page === 'Daily upload'} go={setPage} />
        </Suspense>
      </main>
    );
  if (page === 'Statements' || page === 'Statutory')
    return (
      <main className="ao-shell ana-theme">
        <Suspense fallback={<p>Opening Payment Tracker…</p>}>
          <Ledger
            key={page}
            section={page === 'Statements' ? 'Party' : page}
            token={token}
            close={() => setPage('Payment Tracker')}
          />
        </Suspense>
      </main>
    );
  const home = page === 'home';
  const choices: [Page, string, string][] = home
    ? [
        ['B-B', 'Operations', 'Sales, purchasing, stock and team performance'],
        ['Payment Tracker', 'Finance', 'Statutory and party payments, receipts and statements'],
      ]
    : [
        ['Statutory', '01', 'Track payments by statutory category and month'],
        ['Party', '02', 'Review payments, purchases and sales by vertical and party'],
        ['Daily upload', '03', 'Preview and reconcile Excel reports before saving'],
        ['Statements', '04', 'Manual statements, party directory and product analysis'],
      ];
  return (
    <main className="ao-shell">
      <div className="ao-wrap">
        <header>
          <span>
            <b>ANA</b> / Owner workspace
          </span>
          <button onClick={logout}>Log out</button>
        </header>
        {!home && (
          <button className="ao-back" onClick={() => setPage('home')}>
            ← ANA home
          </button>
        )}
        <h1>{home ? 'Owner home' : 'Payment Tracker'}</h1>
        <div className="ao-grid">
          {choices.map(([name, tag, desc], i) => (
            <button key={name} aria-label={name} onClick={() => setPage(name)}>
              <span className="ao-tag">
                <svg
                  width="31"
                  height="31"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path
                    d={
                      home
                        ? i
                          ? 'M3 5h18v14H3zM3 10h18M7 15h3M15 15h2'
                          : 'M3 21V8l9-5 9 5v13H3zm5 0V11h8v10M8 15h8'
                        : i
                          ? 'M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0'
                          : 'M2 9l10-6 10 6H2zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20'
                    }
                  />
                </svg>
                {tag}
              </span>
              <strong>
                {name}
                <span aria-hidden="true">↗</span>
              </strong>
              <span>{desc}</span>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
