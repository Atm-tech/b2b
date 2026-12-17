import { useState } from 'react';
type Row = { key: string; title: string; paid: number; received: number; count: number };
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const amount = (paise: number) => currency.format(paise / 100);
export function PaymentVisuals({
  rows,
  qty,
  view,
  select, labels,
}: {
  rows: Row[];
  view: string;qty:boolean;
  labels?:string[];
  select: (key: string) => void;
}) {
  const [limit, setLimit] = useState(8);
  const total = rows.reduce((sum, row) => sum + row.paid + row.received, 0);
  const max = Math.max(1, ...rows.map((row) => row.paid + row.received));
  const display=qty?(n:number)=>n.toLocaleString('en-IN',{maximumFractionDigits:6})+' units':amount;
   const dials = view === 'Dials';
  return (
    <div>
      <div className="pv-legend">
        <span>{labels?.[0]??'Paid out'}</span>
        <span>{labels?.[1]??'Received'}</span>
        <small>
          {dials?'Centre shows share of total ':'Bar length shows total '}{qty?'units':'money moved'}
        </small>
      </div>
      <div className={dials ? 'pv-dials' : 'pv-graph'}>
        {rows.slice(0, limit).map((row) => {
          const volume = row.paid + row.received;
          const pct = total ? (100 * volume) / total : 0;
          return (
            <button key={row.key} onClick={() => select(row.key)} className="pv-card">
              <strong>{row.title}</strong>
              {dials ? (
                <div className="pv-ring">
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <circle cx="50" cy="50" r="42" stroke="#29495a" />
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      stroke="#f5af78"
                      pathLength="100"
                      strokeDasharray={(100 * row.paid) / total + ' 100'}
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      stroke="#52e1b6"
                      pathLength="100"
                      strokeDashoffset={(-100 * row.paid) / total}
                      strokeDasharray={(100 * row.received) / total + ' 100'}
                    />
                  </svg>
                  <b>{pct.toLocaleString('en-IN', { maximumFractionDigits: 1 })}%</b>
                </div>
              ) : (
                <div className="ol-bar">
                  <i style={{ width: (100 * row.paid) / max + '%' }} />
                  <b style={{ width: (100 * row.received) / max + '%' }} />
                </div>
              )}
              <div className="pv-values">
                <span>{display(row.paid)}</span>
                <span>{display(row.received)}</span>
              </div>
              <small>
                {row.count} {row.count === 1 ? 'entry' : 'entries'}
              </small>
            </button>
          );
        })}
      </div>
      {limit < rows.length && (
        <button onClick={() => setLimit(limit + 8)}>Show more ({rows.length - limit})</button>
      )}
    </div>
  );
}
