type SidebarView =
  | "Overview"
  | "Parties"
  | "Purchase"
  | "Purchases"
  | "Sales"
  | "SalesOrders"
  | "Payments"
  | "ExcelMaker"
  | "GoodsWarrants"
  | "Ledger"
  | "Stock"
  | "Products"
  | string;

export function SidebarVectorIcon({ view }: { view: SidebarView }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (view) {
    case "Search":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle {...common} cx="10.5" cy="10.5" r="6.5"/><path {...common} d="m15.3 15.3 5.2 5.2"/></svg></span>;
    case "Scan":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M2 7V4a2 2 0 0 1 2-2h3m10 0h3a2 2 0 0 1 2 2v3m0 10v3a2 2 0 0 1-2 2h-3M7 22H4a2 2 0 0 1-2-2v-3"/><path {...common} d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5z"/><path stroke="currentColor" strokeWidth="2" d="M7.5 6.5v2m9-2v2m-9 7v2M14 13v3h3v3h3m0-6v3m-6 2v2M11 12h-1m-4 0H4m8-7v2m0 3v3m0 3v2"/></svg></span>;
    case "UatTester":
    case "WorkflowTracker":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M5 4v6a3 3 0 0 0 3 3h8a3 3 0 0 1 3 3v4"/><circle {...common} cx="5" cy="4" r="2"/><circle {...common} cx="12" cy="13" r="2"/><circle {...common} cx="19" cy="20" r="2"/></svg></span>;
    case "ErrorLog":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M6 3h12v18H6zM9 7h6M9 11h6M9 15h3M15 15v2M15 19h.01" /></svg></span>;
    case "WarehouseAnalysis":
    case "CollectionAnalysis":
    case "DeliveryAnalysis":
    case "SalesAnalytics":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M4 4v16h17M8 15v-4M13 15V7M18 15V4" /></svg></span>;
    case "Overview":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M3 11.5 12 4l9 7.5" /><path {...common} d="M5.5 10.5V20h13V10.5" /></svg></span>;
    case "Parties":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" /><path {...common} d="M3.5 19a4.5 4.5 0 0 1 9 0" /><path {...common} d="M16.5 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" /><path {...common} d="M14.5 19a4 4 0 0 1 6 0" /></svg></span>;
    case "StockApprovals":
    case "Demand":
    case "Purchase":
    case "Purchases":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M4 7h16l-1.2 10.2A2 2 0 0 1 16.8 19H7.2a2 2 0 0 1-1.98-1.8L4 7Z" /><path {...common} d="M9 10h6" /><path {...common} d="M9 13h4" /><path {...common} d="M8 7V5.5A1.5 1.5 0 0 1 9.5 4h5A1.5 1.5 0 0 1 16 5.5V7" /></svg></span>;
    case "WarehouseDispatch":
    case "Sales":
    case "SalesOrders":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M5 6.5h14v11H5z" /><path {...common} d="M8 10h8" /><path {...common} d="M8 13.5h5" /><path {...common} d="M15.5 4.5 19 8" /></svg></span>;
    case "ReturnReceiving":
    case "SalesReturns":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M9 7H5V3M5 7a8 8 0 1 1-1 9M8 12h8M12 9l-3 3 3 3" /></svg></span>;
    case "Payments":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect {...common} x="3.5" y="6" width="17" height="12" rx="2" /><path {...common} d="M3.5 10.5h17" /><path {...common} d="M8 15h2.5" /></svg></span>;
    case "WhatsApp":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M19.2 17.2A8.5 8.5 0 1 0 5.6 18.5L4 21l3-.9a8.5 8.5 0 0 0 12.2-2.9Z" /><path {...common} d="M8.5 7.8c.4 3.5 2.2 5.4 5.8 6.2l1.2-1.5-2.2-1.1-.8 1c-1.3-.6-2.3-1.5-2.9-2.8l1-.8-1.1-2.2-1 .7v.5Z" /></svg></span>;
    case "ExcelMaker":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect {...common} x="4" y="4.5" width="16" height="15" rx="2" /><path {...common} d="M8 8.5h8" /><path {...common} d="M8 12h3" /><path {...common} d="M14 12h2" /><path {...common} d="M8 15.5h2" /><path {...common} d="M13.5 14.5l3 3" /><path {...common} d="m16.5 14.5-3 3" /></svg></span>;
    case "GoodsWarrants":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M6 4.5h12A1.5 1.5 0 0 1 19.5 6v12A1.5 1.5 0 0 1 18 19.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5Z" /><path {...common} d="M8 8h8" /><path {...common} d="M8 12h8" /><path {...common} d="M8 16h4" /><path {...common} d="M15.5 15.5h2.5" /></svg></span>;
    case "Ledger":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M6 4.5h12A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5Z" /><path {...common} d="M8 9h8" /><path {...common} d="M8 12h8" /><path {...common} d="M8 15h5" /></svg></span>;
    case "Stock":
    case "Products":
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M12 3.8 4.5 7.5 12 11.2l7.5-3.7L12 3.8Z" /><path {...common} d="M4.5 12 12 15.7 19.5 12" /><path {...common} d="M4.5 16.5 12 20.2l7.5-3.7" /></svg></span>;
    default:
      return <span className="sidebar-vector-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle {...common} cx="12" cy="12" r="8" /></svg></span>;
  }
}
