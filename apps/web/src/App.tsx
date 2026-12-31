import { restoreSnapshot, type RefreshReply } from "./refreshSnapshot";
import {ActionLoader} from "./components/ActionLoader";
import {PendingModule,useBusyAction} from "./app/pending";
import './features/operations/picking-game.css';
import {StockRequestHome} from './features/sales/StockRequestHome';
import type {StockBookingResume} from './features/sales/stockRequestTypes';
import {PaginatedList} from './components/PaginatedList';
import {BillWorkProgress} from './components/BillWorkProgress';
import {HeaderBillScanner} from './components/HeaderBillScanner';
import {BillActionScope} from './components/BillActionScope';
import {BillQrOverlay} from './components/BillQrOverlay';
import {focusBillSnapshot,type BillQrResult} from '@aapoorti-b2b/domain';
import {RoleAnalysis} from './features/analytics/RoleAnalysis';
import {AnalystWorkspace} from './features/analytics/AnalystWorkspace';
import {FirstLoginPassword} from "./components/FirstLoginPassword";
import {AnaOwnerHome} from './features/analytics/AnaOwnerHome';
import {VersionWorkspace} from "./features/stock-v2/VersionWorkspace";
import {useLegacyVersionDraft} from "./features/stock-v2/useLegacyVersionDraft";
import {browserTerminal,useTerminalSession,type SessionConflict} from './app/terminalSession';
import {TerminalLoginDialog} from './components/TerminalLoginDialog';
import {SMApprovalNotifications,type SMApproval} from './features/sales/SMApprovalNotifications';
import {OwnerDashboard} from "./features/owner/OwnerDashboard";
import {isOwnerAccount,emptyGenesisB2bSnapshot} from "@aapoorti-b2b/domain";
import {UatTester,UatGuideBanner} from "./features/admin/UatTester";
import {isNativeApp} from "./app/nativeRuntime";
import {clearWorkflowSelections} from "./app/workflowChannel";
import {WorkflowBlockedDialog,WorkflowItem} from "./components/WorkflowItem";
import {CollectionDesk} from "./features/operations/CollectionDesk";
import {ReturnTransferNotifications} from "./features/sales/ReturnTransferNotifications";
import { SalesTeamDashboard } from "./features/sales/SalesTeamDashboard";
import { StockWorkspace } from "./features/operations/StockWorkspace";
import { SalesStatusPage } from "./features/sales/SalesStatusPage";
import { SpecialPricesManager } from "./features/sales/SpecialPricesManager";
import { FeatureCatalogue } from "./components/FeatureCatalogue";
import { SalesControlCenter } from "./features/sales/SalesControlCenter";
import { isManagedSalesAccount,isStockControlledSalesAccount,isSalesTeamManager,isFieldReturnUser } from "@aapoorti-b2b/domain";
import { SalesAnalyticsPage } from "./features/sales/SalesAnalyticsPage";
import { useFeedbackState } from "./app/feedback";
import { isGenesisOperator } from "@aapoorti-b2b/domain";
import { GenesisBackup } from "./features/genesis/GenesisBackup";
import {RetailerFinance} from './features/whatsapp/RetailerFinance';
import { PackingRegister } from "./features/whatsapp/PackingRegister";
import { DeliveryExceptionRegister } from "./features/operations/DeliveryExceptionRegister";
import { ShortageRegister } from "./features/whatsapp/ShortageRegister";
import { ACTIVE_VIEW_KEY, API_BASE, COMPANY_GST_NUMBER, DELIVERY_MANAGER_WAREHOUSE_KEY, GstRateInput, InvoicePdfConfig, InvoicePdfRow, OrderQrCard, OrderQrTarget, OrderStatusAccess, OrderStatusOverlay, OrderStatusSummary, QrScanOverlay, SESSION_KEY, SIDEBAR_COLLAPSED_KEY, TOKEN_KEY, TaxModeInput, ViewKey, WORKSPACE_DRAFT_KEY, addOneMonthForVoucherPreview, api, assignedDeliveryUsers, browserOriginFallback, buildDailySalesReportPdf, buildInvoicePdfBlob, buildOrderQrToken, buildOrderStatusPdf, buildOrderStatusSummary, buildOrderStatusUrl, buildPurchaseInvoicePdf, buildSalesInvoicePdf, buildTablePdfBlob, calculateTaxPreview, clearOrderQrTargetFromLocation, clearSessionState, collectionAssignment, collectionVisibleToUser, configuredApiBase, consignmentExportHeaders, consignmentExportRows, copyTextToClipboard, countGroupedOrders, dailySalesCollectorLabel, dateKeyInRange, dateRangeFileToken, deliveryConsignmentStatusLabel, deliveryDocketStatusLabel, deliverySideForUser, deliveryTaskExportHeaders, deliveryTaskExportRows, deliveryTaskStatusLabel, deliveryTasksForUser, displayLabel, displayOrderNote, distanceKmBetween, docketExportHeaders, docketExportRows, downloadBlobFile, downloadCsvFile, downloadDailySalesReportPdf, downloadDataUrlFile, downloadHomeDailySalesReportPdf, downloadPurchaseInvoicePdf, downloadReportCsv, downloadReportPdf, downloadSalesInvoicePdf, escapeHtml, escapeXml, findPurchaseOrderByPublicId, findSalesOrderByPublicId, formatChequeAmountWords, formatCurrencyInr, formatDateIst, formatDateTimeIst, formatLongDateIst, formatMoney, formatShortDate, formatShortNumber, formatWeightKg, getVisibleViews, getVisibleViewsForMode, goodsWarrantOutlets, groupNewestCreatedAt, groupOldestCreatedAt, groupPurchaseOrders, groupPurchaseRows, groupSalesCashTiming, groupSalesOrders, groupSalesRows, gstBillTypeLabel, gstRateExportValue, homeTaskCards, inboundOpsExportHeaders, inboundOpsExportRows, indiaDateKey, indiaYesterdayDateKey, invoiceValue, isDeliveryExecutive, isDeliveryTaskPending, isInboundDeliveryUser, isOpenPurchaseOrder, isOpenSalesOrder, isOutboundDeliveryUser, isUserAssignedToDelivery, isWarehouseScoped, labels, latestPurchasePayment, latestSalesPayment, mapsDirectionsUrl, nearestNeighborOrder, normalizeDateRange, numberToIndianWords, numberToWordsUnder1000, openChequePrintWindow, orderPublicId, orderQrShortLabel, orderStatusAccess, outboundOpsExportHeaders, outboundOpsExportRows, parseOrderQrValue, preferredSimpleMode, preferredWarehouseId, printInvoiceDocument, printPurchaseInvoice, printSalesInvoice, prioritizeWarehouseIds, productNameBySku, productNamesSummary, purchaseCartDraftSignature, purchaseCartEditState, purchaseCashDeliveryTask, purchaseDeliveryStatus, purchaseDeliveryTask, purchaseInvoiceCounterparty, purchaseInvoiceHtml, purchaseInvoiceWhatsappText, purchaseLedgerByOrder, purchaseNeedsInternalPickup, purchaseOrderExportHeaders, purchaseOrderExportRows, purchaseOrderPublicTotal, purchasePaymentExportHeaders, purchasePaymentExportRows, purchasePaymentStatus, purchasePaymentsByOrder, purchaseWarehouseStatus, purchaseWorkflowStatus, readOrderQrTargetFromLocation, readStoredJson, returnReasons, roleViews, safeDateToken, safePdfFileName, salesCollectionEligibleForAgent, salesCollectionExportHeaders, salesCollectionExportRows, salesCollectionHandledByDelivery, salesDeliveryStatus, salesDeliveryTask, salesFulfillmentStatus, salesInvoiceCounterparty, salesInvoiceHtml, salesInvoiceWeightKg, salesInvoiceWhatsappText, salesLineCdAmount, salesLineTodAmount, salesLineUnitWeightKg, salesLineWeightKg, salesOrderDraftSignature, salesOrderEditState, salesOrderExportHeaders, salesOrderExportRows, salesOrderPublicTotal, salesPaymentStatus, salesPaymentsByOrder, salesStatusLabel, scopedDailySalesOrders, shareInvoicePdfFile, sharePurchaseInvoicePdf, shareSalesInvoicePdf, shouldForceSimpleMode, simpleRoleViews, snapshotForWarehouse, snapshotForWarehouseScope, sortCounterpartiesAlphabetically, statusPillClass, subtractOneDayFromNextMonth, toCsvValue, userHasAnyRole, userRoleList, userWarehouseScope, workspaceStorageKey, writeStoredJson } from "./app/shared";
import type { CatalogOrderViewProps } from "./features/catalog/CatalogOrderView";
import { renderOptions } from "./app/formOptions";
import axios from "axios";
import { createPortal } from "react-dom";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { SidebarVectorIcon } from "./components/navigation";
import { CollapsiblePanel, DataTable, LabelWithBadge, MetricCard, Panel, PendingBadge, TwoCol } from "./components/ui";
import { AssistantPanel } from "./features/assistant/AssistantPanel";
import { VoiceTrainingView } from "./features/assistant/VoiceTrainingView";
import appLogo from "./assets/group60.svg";
import type {
  AppSnapshot,
  AppUser,
  Counterparty,
  DeliveryConsignment,
  DeliveryDocket,
  DeliveryTask,
  CashTiming,
  GoodsWarrantOutlet,
  GoodsWarrantPaymentMode,
  GoodsWarrantRecord,
  NoteRecord,
  PaymentRecord,
  PaymentMode,
  PurchaseOrder,
  PurchaseReturn,
  SalesOrder,
  SalesReturn,
  SalesStatus,
  GstRate,
  TaxMode,
  UserRole
} from "@aapoorti-b2b/domain";
import { inferProductWeightKg, productWeightSearchText, userRoles } from "@aapoorti-b2b/domain";

const CatalogOrderView = lazy(() => import("./features/catalog/CatalogOrderView").then((module) => ({ default: module.CatalogOrderView })));
const PurchaserPurchaseSummary = lazy(() => import("./features/purchases/PurchaseViews").then((module) => ({ default: module.PurchaserPurchaseSummary })));
const PurchaserPurchaseWorkspace = lazy(() => import("./features/purchases/PurchaseViews").then((module) => ({ default: module.PurchaserPurchaseWorkspace })));
const SalesOrderEditor = lazy(() => import("./features/sales/SalesOrderViews").then((module) => ({ default: module.SalesOrderEditor })));
const SalesOrderSummary = lazy(() => import("./features/sales/SalesOrderViews").then((module) => ({ default: module.SalesOrderSummary })));
const AccountsPaymentsView = lazy(() => import("./features/payments/PaymentViews").then((module) => ({ default: module.AccountsPaymentsView })));
const PurchaserPaymentsView = lazy(() => import("./features/payments/PaymentViews").then((module) => ({ default: module.PurchaserPaymentsView })));
const SalesPaymentsView = lazy(() => import("./features/payments/PaymentViews").then((module) => ({ default: module.SalesPaymentsView })));
const DeliveryJobsView = lazy(() => import("./features/operations/OperationsViews").then((module) => ({ default: module.DeliveryJobsView })));
const DeliveryManagerHome = lazy(() => import("./features/operations/OperationsViews").then((module) => ({ default: module.DeliveryManagerHome })));
const WarehouseDeliveryBoard = lazy(() => import("./features/operations/OperationsViews").then((module) => ({ default: module.WarehouseDeliveryBoard })));
const WarehouseOperationsViewV2 = lazy(() => import("./features/operations/OperationsViews").then((module) => ({ default: module.WarehouseOperationsViewV2 })));
const AccountsLedgerWorkspace = lazy(() => import("./features/accounts/AccountViews").then((module) => ({ default: module.AccountsLedgerWorkspace })));
const Overview = lazy(() => import("./features/accounts/AccountViews").then((module) => ({ default: module.Overview })));
const AnalystInventoryView = lazy(() => import("./features/admin/AdminAndSupportViews").then((module) => ({ default: module.AnalystInventoryView })));
const AnalystPurchaseView = lazy(() => import("./features/admin/AdminAndSupportViews").then((module) => ({ default: module.AnalystPurchaseView })));
const AnalystSalesView = lazy(() => import("./features/admin/AdminAndSupportViews").then((module) => ({ default: module.AnalystSalesView })));
const GoodsWarrantView = lazy(() => import("./features/admin/AdminAndSupportViews").then((module) => ({ default: module.GoodsWarrantView })));
const PartyVitalsList = lazy(() => import("./features/admin/AdminAndSupportViews").then((module) => ({ default: module.PartyVitalsList })));
const ProductAdminView = lazy(() => import("./features/admin/AdminAndSupportViews").then((module) => ({ default: module.ProductAdminView })));
const BulkProcessHome = lazy(() => import("./features/operations/BulkProcessHome").then(module => ({ default: module.BulkProcessHome })));
const OperationsHome = lazy(() => import("./features/operations/OperationsHome").then(module=>({default:module.OperationsHome})));
const WarehouseDispatchDesk = lazy(() => import("./features/operations/WarehouseDispatchDesk").then(module=>({default:module.WarehouseDispatchDesk})));
const ErrorLogBook = lazy(() => import("./features/admin/ErrorLogBook").then(module=>({default:module.ErrorLogBook})));
const ReturnTransfersBoard = lazy(() => import("./features/sales/ReturnTransfersBoard").then(module=>({default:module.ReturnTransfersBoard})));
const SalesReturnWorkspace = lazy(() => import("./features/sales/SalesReturnWorkspace").then(module=>({default:module.SalesReturnWorkspace})));
const ReturnsWorkspace = lazy(() => import("./features/admin/AdminAndSupportViews").then((module) => ({ default: module.ReturnsWorkspace })));
const StandaloneExcelMaker = lazy(() => import("./features/admin/AdminAndSupportViews").then((module) => ({ default: module.StandaloneExcelMaker })));
const WhatsAppRetailerHub = lazy(() => import("./features/whatsapp/WhatsAppRetailerHub").then((module) => ({ default: module.WhatsAppRetailerHub })));
const GuideShareEntry = lazy(() => import("./features/guides/GuidePortal").then((module) => ({ default: module.GuideShareEntry })));

function WhatsAppComingSoon() {
  return <Panel title="WhatsApp Business" eyebrow="Retailer ordering">
    <div className="whatsapp-coming-soon">
      <span className="whatsapp-coming-soon-icon"><SidebarVectorIcon view="WhatsApp" /></span>
      <strong>Coming Soon</strong>
      <p>Retailer catalogue ordering, special rates and salesperson approvals are being prepared for this account.</p>
    </div>
  </Panel>;
}

function isDedicatedWhatsAppUser(user: AppUser | null) {
  return user?.username.trim().toLowerCase() === "wa.sales";
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

function iosBrowserName() {
  if (typeof navigator === "undefined") return "";
  const isIosDevice = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!isIosDevice) return "";
  if (/CriOS/.test(navigator.userAgent)) return "Chrome";
  if (/FxiOS/.test(navigator.userAgent)) return "Firefox";
  if (/EdgiOS/.test(navigator.userAgent)) return "Edge";
  return "Safari";
}

function isStandaloneApp() {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  return isNativeApp() || window.matchMedia("(display-mode: standalone)").matches
    || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

function IosInstallGuide({ browserName, onClose }: { browserName: string; onClose: () => void }) {
  return createPortal(
    <div className="pwa-install-overlay" role="presentation" onClick={onClose}>
      <section className="pwa-install-card" role="dialog" aria-modal="true" aria-labelledby="ios-install-title" onClick={(event) => event.stopPropagation()}>
        <button className="pwa-install-close" type="button" aria-label="Close install instructions" onClick={onClose}>×</button>
        <span className="eyebrow">iPhone / iPad</span>
        <h2 id="ios-install-title">B CONNECT install karein</h2>
        <ol>
          <li>{browserName} ka <strong>Share</strong> button dabayein.</li>
          <li><strong>Add to Home Screen</strong> select karein.</li>
          <li><strong>Open as Web App</strong> on karke <strong>Add</strong> dabayein.</li>
        </ol>
        <p>Iske baad B CONNECT ka icon Home Screen par dikh jayega.</p>
        <button className="primary-button" type="button" onClick={onClose}>Samajh gaya</button>
      </section>
    </div>,
    document.body
  );
}

function BootLoader() {
  return (
    <main className="boot-loader-shell">
      <header className="boot-loader-header glass-surface">
        <div className="topbar-brand-block"><span className="small-label">B CONNECT</span><strong>Workspace Restore</strong></div>
        <div className="topbar-logo-orb boot-topbar-logo"><img src={appLogo} alt="Aapoorti" className="topbar-logo-image" /></div>
        <div className="topbar-side-slot"><span className="boot-loader-chip">Syncing</span></div>
      </header>
      <section className="boot-loader-card">
        <div className="boot-loader-row">
          <div className="boot-loader-mark" aria-hidden="true"><span /><span /><span /></div>
          <ActionLoader />
        </div>
        <div className="boot-loader-copy"><span className="eyebrow">B CONNECT</span><h1>Restoring workspace</h1><p>Loading your module, live orders, parties, stock, and delivery state.</p></div>
        <div className="boot-loader-track"><span /></div>
      </section>
      <footer className="boot-loader-footer">Powered by OPAS</footer>
    </main>
  );
}

async function showSystemNotification(title: string, body: string, tag: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const options = { body, icon: "/business-connect-icon-192.png", tag };
  try {
    const registration = await navigator.serviceWorker?.ready;
    if (registration) {
      await registration.showNotification(title, options);
      return;
    }
  } catch {
    // Fall through to the page notification API when the service worker is unavailable.
  }
  new Notification(title, options);
}

function vapidKeyBytes(value: string) {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

// Keep sticky navigation below the header, including when its actions wrap.
function observeTopbarHeight(header: HTMLElement | null) {
  if (!header) return;
  const shell = header.parentElement;
  const updateHeight = () => shell?.style.setProperty("--app-topbar-height", `${header.getBoundingClientRect().height}px`);
  updateHeight();
  const observer = new ResizeObserver(updateHeight);
  observer.observe(header);
  return () => {
    observer.disconnect();
    shell?.style.removeProperty("--app-topbar-height");
  };
}

function App() {
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [sessionToken, setSessionToken] = useState("");
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [smApprovalFocus,setSMApprovalFocus]=useState<SMApproval|null>(null);
  useEffect(()=>setSMApprovalFocus(null),[currentUser?.id]);
  const [activeView, setActiveView] = useState<ViewKey>("Overview");
  const workflowLink=new URLSearchParams(window.location.search),workflowKind=workflowLink.get('workflowKind')||'',workflowId=workflowLink.get('workflowId')||'';
  useEffect(()=>{if(!currentUser||!workflowKind||!workflowId)return;const roles=currentUser.roles||[currentUser.role];let view:ViewKey=workflowKind==='warehouse-po'?'Receipts':workflowKind.startsWith('warehouse-')?'WarehouseDispatch':workflowKind==='collection-so'||workflowKind==='collection-visit'?'Payments':workflowKind==='return-so'?'SalesReturns':workflowKind==='delivery-exception'&&roles.includes('Warehouse Manager')?'ReturnReceiving':workflowKind==='delivery-exception'&&isSalesTeamManager(currentUser)?'SalesReturns':'CurrentDelivery';if(getVisibleViewsForMode(currentUser,true).includes(view))setActiveView(view);},[currentUser?.id,workflowKind,workflowId]);

  const [bootstrapping, setBootstrapping] = useState(true);
  const [loading, setLoading] = useState(false);
  useBusyAction(loading);
  const [message, setMessage] = useFeedbackState("success");
  const [error, setError] = useFeedbackState("error");
  const [simpleMode, setSimpleMode] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isOffline, setIsOffline] = useState(() => typeof navigator !== "undefined" && !navigator.onLine);
  const [showIosInstallGuide, setShowIosInstallGuide] = useState(false);
  const [isInstalled, setIsInstalled] = useState(() => isStandaloneApp());
  const [iosBrowser] = useState(() => iosBrowserName());
  const [deliveryManagerScreen, setDeliveryManagerScreen] = useState<"home" | "in" | "out">("home");
  const [deliveryManagerWarehouseId, setDeliveryManagerWarehouseId] = useState("");
  const [login, setLogin] = useState({ username: "", password: "" });
  const [sessionConflict,setSessionConflict]=useState<SessionConflict|null>(null);
  const [movedTerminal,setMovedTerminal]=useState<{label:string;username:string}|null>(null);
  const snapshotOrderRange = useRef<{ fromDate: string; toDate: string } | undefined>(undefined);
  const baseline = useRef<{token:string;version:string;json:string} | null>(null);
  useEffect(() => { baseline.current = null; }, [sessionToken]);
  const snapshotFetch=useRef<AbortController|null>(null);
  const snapshotRetryAfter=useRef(0);
  const snapshotLoading=useRef(loading);snapshotLoading.current=loading;

  const orderNotificationBaseline = useRef<Set<string> | null>(null);
  const whatsappBadgeBaseline = useRef<number | null>(null);
  const [notificationPromptOpen, setNotificationPromptOpen] = useState(false);

  const [userForm, setUserForm] = useState({ username: "", fullName: "", mobileNumber: "", roles: ["Purchaser"] as UserRole[], warehouseIds: [] as string[], password: "1234" });
  const [warehouseForm, setWarehouseForm] = useState({ id: "", name: "", city: "Bhopal", address: "", type: "Warehouse" as "Warehouse" | "Yard" });
  const [productForm, setProductForm] = useState({ sku: "", name: "", brand: "", division: "", department: "", section: "", category: "", subCategory: "", unit: "", rsp: "0", mrp: "0", isSeasonal: false, offerLabel: "", offerPrice: "", defaultGstRate: "0" as GstRateInput, defaultTaxMode: "Exclusive" as TaxModeInput, defaultWeightKg: "0", toleranceKg: "0", tolerancePercent: "1", allowedWarehouseIds: [] as string[] });
  const [bulkCsv, setBulkCsv] = useState("sku,name,brand,division,department,section,category,subCategory,unit,rsp,mrp,isSeasonal,offerLabel,offerPrice,defaultGstRate,defaultTaxMode,defaultWeightKg,toleranceKg,tolerancePercent,allowedWarehouseIds");
  const [bulkCsvFile, setBulkCsvFile] = useState<File | null>(null);
  const [partyForm, setPartyForm] = useState({ type: "Supplier" as "Supplier" | "Shop", name: "", gstNumber: "", bankName: "", bankAccountNumber: "", ifscCode: "", mobileNumber: "", address: "", city: "Bhopal", contactPerson: "" });
  const [partyFormErrors, setPartyFormErrors] = useState({ name: false, gstNumber: false, bankAccountNumber: false, ifscCode: false });
  const [purchaseForm, setPurchaseForm] = useState({ supplierId: "", productSku: "", warehouseId: "", quantityOrdered: "0", rate: "0", previousRate: "0", taxableAmount: "0", gstRate: "0" as GstRateInput, gstAmount: "0", taxMode: "Exclusive" as TaxModeInput, deliveryMode: "" as "Dealer Delivery" | "Self Collection" | "", paymentMode: "" as PaymentMode | "", cashTiming: "", note: "", locationAddress: "", locationCity: "", location: null as null | { latitude: number; longitude: number; label?: string; address?: string; city?: string } });
  const [purchaseEditForm, setPurchaseEditForm] = useState({ id: "", rate: "0", paymentMode: "Cash" as PaymentMode, cashTiming: "", deliveryMode: "Dealer Delivery" as "Dealer Delivery" | "Self Collection", note: "", status: "Order Placed - Pending Delivery" });
  const stockHomeNavigation=useRef<()=>void>(()=>{});stockHomeNavigation.current=()=>{if(navigateToView('StockApprovals'))window.dispatchEvent(new CustomEvent('bconnect-stock-home-open'));};
  useEffect(()=>{const open=(event:MessageEvent)=>{if(event.data?.type==='bconnect-stock-requests')stockHomeNavigation.current();};navigator.serviceWorker?.addEventListener('message',open);return()=>navigator.serviceWorker?.removeEventListener('message',open);},[]);
  const [stockResume,setStockResume]=useState<StockBookingResume|null>(null);
  useEffect(()=>setStockResume(null),[sessionToken]);
  const [salesForm, setSalesForm] = useState({ shopId: "", billingType: "B2C" as "" | "B2B" | "B2C", productSku: "", warehouseId: "", quantity: "0", rate: "0", taxableAmount: "0", gstRate: "0" as GstRateInput, gstAmount: "0", taxMode: "Exclusive" as TaxModeInput, paymentMode: "" as PaymentMode | "", cashTiming: "", deliveryMode: "" as "Self Collection" | "Delivery" | "", note: "", priceApprovalRequested: false, minimumAllowedRate: "0", stockApprovalRequested: false, availableStockAtOrder: "0", locationAddress: "", locationCity: "", location: null as null | { latitude: number; longitude: number; label?: string; address?: string; city?: string } });
  const [salesEditForm, setSalesEditForm] = useState({ id: "", rate: "0", paymentMode: "Cash" as PaymentMode, cashTiming: "", deliveryMode: "Delivery" as "Self Collection" | "Delivery", note: "", status: "Booked" });
  const [paymentForm, setPaymentForm] = useState({ side: "Purchase" as "Purchase" | "Sales", linkedOrderId: "", amount: "0", mode: "NEFT" as PaymentMode, cashTiming: "", referenceNumber: "", voucherNumber: "", utrNumber: "", proofName: "", verificationStatus: "Submitted" as "Pending" | "Submitted" | "Verified" | "Rejected" | "Disputed" | "Resolved", verificationNote: "" });
  const [paymentProofFile, setPaymentProofFile] = useState<File | null>(null);
  const [paymentEditForm, setPaymentEditForm] = useState({ id: "", amount: "0", referenceNumber: "", voucherNumber: "", utrNumber: "", proofName: "", verificationStatus: "Submitted" as "Pending" | "Submitted" | "Verified" | "Rejected" | "Disputed" | "Resolved", verificationNote: "" });
  const [receiptForm, setReceiptForm] = useState({ purchaseOrderId: "", warehouseId: "", receivedQuantity: "0", actualWeightKg: "0", note: "", confirmPartial: false });
  const [receiptEditForm, setReceiptEditForm] = useState({ grcNumber: "", note: "", flagged: false });
  const [deliveryForm, setDeliveryForm] = useState({ side: "Purchase" as DeliveryTask["side"], linkedOrderIdsText: "", mode: "Dealer Delivery" as DeliveryTask["mode"], transportType: "Internal" as DeliveryTask["transportType"], vehicleNumber: "", freightAmount: "0", from: "", to: "", assignedTo: "", pickupAt: "", dropAt: "", routeHint: "", paymentAction: "None" as DeliveryTask["paymentAction"], cashCollectionRequired: false, cashHandoverMarked: false, weightProofName: "", cashProofName: "", status: "Planned" as DeliveryTask["status"] });
  const [deliveryEditForm, setDeliveryEditForm] = useState({ id: "", linkedOrderIdsText: "", assignedTo: "", transportType: "Internal" as DeliveryTask["transportType"], vehicleNumber: "", freightAmount: "0", pickupAt: "", dropAt: "", routeHint: "", paymentAction: "None" as DeliveryTask["paymentAction"], cashCollectionRequired: false, cashHandoverMarked: false, weightProofName: "", cashProofName: "", status: "Planned" as DeliveryTask["status"] });
  const [partyEditForm, setPartyEditForm] = useState({ id: "", type: "Supplier" as "Supplier" | "Shop", name: "", gstNumber: "", bankName: "", bankAccountNumber: "", ifscCode: "", mobileNumber: "", address: "", city: "Bhopal", contactPerson: "", allowLaterCollection: false, allowPartialCollection: true, allowChequeCollection: true, collectionTolerance: "5" });
  const [noteForm, setNoteForm] = useState({ entityType: "Purchase Order" as NoteRecord["entityType"], entityId: "", note: "", visibility: "Operational" as NoteRecord["visibility"] });
  const [openPartyPanel, setOpenPartyPanel] = useState("register");
  const [accountsPartySearch, setAccountsPartySearch] = useState("");
  const [accountsPartyUpdateId, setAccountsPartyUpdateId] = useState("");
  const [accountsPartyPaymentId, setAccountsPartyPaymentId] = useState("");
  const [accountsPartyPaymentForm, setAccountsPartyPaymentForm] = useState({
    partyId: "",
    linkedOrderId: "",
    amount: "0",
    mode: "NEFT" as PaymentMode,
    cashTiming: "In Hand",
    referenceNumber: "",
    voucherNumber: "",
    utrNumber: "",
    verificationNote: "Supplier payment recorded by accounts",
    operationDate: indiaDateKey()
  });
  const [purchaseUpdateOrderId, setPurchaseUpdateOrderId] = useState("");
  const [purchaseEditorDirty, setPurchaseEditorDirty] = useState(false);
  const [salesUpdateOrderId, setSalesUpdateOrderId] = useState("");
  const [salesEditorDirty, setSalesEditorDirty] = useState(false);
  const [scanOverlayOpen, setScanOverlayOpen] = useState(false);
  const [scanModule,setScanModule]=useState<string>();
  useEffect(()=>{const scan=(e:Event)=>{setScanModule((e as CustomEvent).detail?.module);setScanOverlayOpen(true);};window.addEventListener('bconnect-scan-bill',scan);return()=>window.removeEventListener('bconnect-scan-bill',scan);},[]);
  const [billAutoOpen,setBillAutoOpen]=useState(false),[billFocus,setBillFocus]=useState<(BillQrResult&{openedView:ViewKey})|null>(null);
  const [billWork,setBillWork]=useState<{key:string;snapshot:AppSnapshot}|null>(null),billBase=useRef<AppSnapshot|null>(null),billRead=useRef<{sequence:number;controller:AbortController|null}>({sequence:0,controller:null});
  useEffect(()=>{billRead.current.sequence++;billRead.current.controller?.abort();setBillWork(null);},[sessionToken]);
  useEffect(()=>{if(!billFocus||billBase.current===snapshot)return;void loadScannedBill(billFocus.target).catch(e=>{if(!axios.isCancel(e))setError(e.message||'Scanned bill could not refresh. Your draft is kept.');});},[snapshot,billFocus?.target.side,billFocus?.target.orderId,sessionToken]);
  const [orderStatusTarget, setOrderStatusTarget] = useState<OrderQrTarget | null>(null);
  useEffect(()=>{setBillFocus(null);setOrderStatusTarget(null);},[sessionToken]);
  useEffect(()=>{const back=()=>setBillFocus(null);window.addEventListener('bconnect-work-page-back',back);window.addEventListener('bconnect-work-page-home',back);return()=>{window.removeEventListener('bconnect-work-page-back',back);window.removeEventListener('bconnect-work-page-home',back);};},[]);
  useEffect(()=>{if(!currentUser||!new URLSearchParams(window.location.search).has('stockRequests'))return;stockHomeNavigation.current();const url=new URL(window.location.href);url.searchParams.delete('stockRequests');window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);},[currentUser?.id]);
  const [pendingQrTarget, setPendingQrTarget] = useState<OrderQrTarget | null>(() => readOrderQrTargetFromLocation());
  const [purchaseCatalogSearchToken, setPurchaseCatalogSearchToken] = useState(0);
  const [salesCatalogSearchToken, setSalesCatalogSearchToken] = useState(0);
  const [whatsappPendingOrderCount, setWhatsAppPendingOrderCount] = useState(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
  });
  const emptyPartyCreateForm = { type: "Supplier" as "Supplier" | "Shop", name: "", gstNumber: "", bankName: "", bankAccountNumber: "", ifscCode: "", mobileNumber: "", address: "", city: "Bhopal", contactPerson: "" };
  const emptyPartyEditForm = { id: "", type: "Supplier" as "Supplier" | "Shop", name: "", gstNumber: "", bankName: "", bankAccountNumber: "", ifscCode: "", mobileNumber: "", address: "", city: "Bhopal", contactPerson: "", allowLaterCollection: false, allowPartialCollection: true, allowChequeCollection: true, collectionTolerance: "5" };

  useLegacyVersionDraft(currentUser&&!isOwnerAccount(currentUser)&&!isGenesisOperator(currentUser)?currentUser.id:undefined, sessionToken, {
    activeView: { value: activeView, set: setActiveView, initial: "Overview" },
    userForm: { value: userForm, set: setUserForm, initial: { username: "", fullName: "", mobileNumber: "", roles: ["Purchaser"] as UserRole[], warehouseIds: [] as string[], password: "1234" } },
    warehouseForm: { value: warehouseForm, set: setWarehouseForm, initial: { id: "", name: "", city: "Bhopal", address: "", type: "Warehouse" as "Warehouse" | "Yard" } },
    productForm: { value: productForm, set: setProductForm, initial: { sku: "", name: "", brand: "", division: "", department: "", section: "", category: "", subCategory: "", unit: "", rsp: "0", mrp: "0", isSeasonal: false, offerLabel: "", offerPrice: "", defaultGstRate: "0" as GstRateInput, defaultTaxMode: "Exclusive" as TaxModeInput, defaultWeightKg: "0", toleranceKg: "0", tolerancePercent: "1", allowedWarehouseIds: [] as string[] } },
    bulkCsv: { value: bulkCsv, set: setBulkCsv, initial: "sku,name,brand,division,department,section,category,subCategory,unit,rsp,mrp,isSeasonal,offerLabel,offerPrice,defaultGstRate,defaultTaxMode,defaultWeightKg,toleranceKg,tolerancePercent,allowedWarehouseIds" },
    partyForm: { value: partyForm, set: setPartyForm, initial: { type: "Supplier" as "Supplier" | "Shop", name: "", gstNumber: "", bankName: "", bankAccountNumber: "", ifscCode: "", mobileNumber: "", address: "", city: "Bhopal", contactPerson: "" } },
    purchaseForm: { value: purchaseForm, set: setPurchaseForm, initial: { supplierId: "", productSku: "", warehouseId: "", quantityOrdered: "0", rate: "0", previousRate: "0", taxableAmount: "0", gstRate: "0" as GstRateInput, gstAmount: "0", taxMode: "Exclusive" as TaxModeInput, deliveryMode: "" as "Dealer Delivery" | "Self Collection" | "", paymentMode: "" as PaymentMode | "", cashTiming: "", note: "", locationAddress: "", locationCity: "", location: null as null | { latitude: number; longitude: number; label?: string; address?: string; city?: string } } },
    purchaseEditForm: { value: purchaseEditForm, set: setPurchaseEditForm, initial: { id: "", rate: "0", paymentMode: "Cash" as PaymentMode, cashTiming: "", deliveryMode: "Dealer Delivery" as "Dealer Delivery" | "Self Collection", note: "", status: "Order Placed - Pending Delivery" } },
    salesForm: { value: salesForm, set: setSalesForm, initial: { shopId: "", billingType: "B2C" as "" | "B2B" | "B2C", productSku: "", warehouseId: "", quantity: "0", rate: "0", taxableAmount: "0", gstRate: "0" as GstRateInput, gstAmount: "0", taxMode: "Exclusive" as TaxModeInput, paymentMode: "" as PaymentMode | "", cashTiming: "", deliveryMode: "" as "Self Collection" | "Delivery" | "", note: "", priceApprovalRequested: false, minimumAllowedRate: "0", stockApprovalRequested: false, availableStockAtOrder: "0", locationAddress: "", locationCity: "", location: null as null | { latitude: number; longitude: number; label?: string; address?: string; city?: string } } },
    salesEditForm: { value: salesEditForm, set: setSalesEditForm, initial: { id: "", rate: "0", paymentMode: "Cash" as PaymentMode, cashTiming: "", deliveryMode: "Delivery" as "Self Collection" | "Delivery", note: "", status: "Booked" } },
    paymentForm: { value: paymentForm, set: setPaymentForm, initial: { side: "Purchase" as "Purchase" | "Sales", linkedOrderId: "", amount: "0", mode: "NEFT" as PaymentMode, cashTiming: "", referenceNumber: "", voucherNumber: "", utrNumber: "", proofName: "", verificationStatus: "Submitted" as "Pending" | "Submitted" | "Verified" | "Rejected" | "Disputed" | "Resolved", verificationNote: "" } },
    paymentEditForm: { value: paymentEditForm, set: setPaymentEditForm, initial: { id: "", amount: "0", referenceNumber: "", voucherNumber: "", utrNumber: "", proofName: "", verificationStatus: "Submitted" as "Pending" | "Submitted" | "Verified" | "Rejected" | "Disputed" | "Resolved", verificationNote: "" } },
    receiptForm: { value: receiptForm, set: setReceiptForm, initial: { purchaseOrderId: "", warehouseId: "", receivedQuantity: "0", actualWeightKg: "0", note: "", confirmPartial: false } },
    receiptEditForm: { value: receiptEditForm, set: setReceiptEditForm, initial: { grcNumber: "", note: "", flagged: false } },
    deliveryForm: { value: deliveryForm, set: setDeliveryForm, initial: { side: "Purchase" as DeliveryTask["side"], linkedOrderIdsText: "", mode: "Dealer Delivery" as DeliveryTask["mode"], transportType: "Internal" as DeliveryTask["transportType"], vehicleNumber: "", freightAmount: "0", from: "", to: "", assignedTo: "", pickupAt: "", dropAt: "", routeHint: "", paymentAction: "None" as DeliveryTask["paymentAction"], cashCollectionRequired: false, cashHandoverMarked: false, weightProofName: "", cashProofName: "", status: "Planned" as DeliveryTask["status"] } },
    deliveryEditForm: { value: deliveryEditForm, set: setDeliveryEditForm, initial: { id: "", linkedOrderIdsText: "", assignedTo: "", transportType: "Internal" as DeliveryTask["transportType"], vehicleNumber: "", freightAmount: "0", pickupAt: "", dropAt: "", routeHint: "", paymentAction: "None" as DeliveryTask["paymentAction"], cashCollectionRequired: false, cashHandoverMarked: false, weightProofName: "", cashProofName: "", status: "Planned" as DeliveryTask["status"] } },
    partyEditForm: { value: partyEditForm, set: setPartyEditForm, initial: { id: "", type: "Supplier" as "Supplier" | "Shop", name: "", gstNumber: "", bankName: "", bankAccountNumber: "", ifscCode: "", mobileNumber: "", address: "", city: "Bhopal", contactPerson: "", allowLaterCollection: false, allowPartialCollection: true, allowChequeCollection: true, collectionTolerance: "5" } },
    noteForm: { value: noteForm, set: setNoteForm, initial: { entityType: "Purchase Order" as NoteRecord["entityType"], entityId: "", note: "", visibility: "Operational" as NoteRecord["visibility"] } },
    openPartyPanel: { value: openPartyPanel, set: setOpenPartyPanel, initial: "register" },
    accountsPartyUpdateId: { value: accountsPartyUpdateId, set: setAccountsPartyUpdateId, initial: "" },
    accountsPartyPaymentId: { value: accountsPartyPaymentId, set: setAccountsPartyPaymentId, initial: "" },
    accountsPartyPaymentForm: { value: accountsPartyPaymentForm, set: setAccountsPartyPaymentForm, initial: {
    partyId: "",
    linkedOrderId: "",
    amount: "0",
    mode: "NEFT" as PaymentMode,
    cashTiming: "In Hand",
    referenceNumber: "",
    voucherNumber: "",
    utrNumber: "",
    verificationNote: "Supplier payment recorded by accounts",
    operationDate: indiaDateKey()
  } },
    purchaseUpdateOrderId: { value: purchaseUpdateOrderId, set: setPurchaseUpdateOrderId, initial: "" },
    salesUpdateOrderId: { value: salesUpdateOrderId, set: setSalesUpdateOrderId, initial: "" }
  });

  useEffect(()=>{const discard=()=>{setBulkCsvFile(null);setPaymentProofFile(null);setPurchaseEditorDirty(false);setSalesEditorDirty(false);};window.addEventListener('bconnect-version-discard',discard);return()=>window.removeEventListener('bconnect-version-discard',discard);},[]);

  useEffect(() => {
    const shouldLockLogin = !currentUser || !snapshot;
    document.documentElement.classList.toggle("login-scroll-locked", shouldLockLogin);
    document.body.classList.toggle("login-scroll-locked", shouldLockLogin);
    const resetLoginViewport = () => {
      if (!shouldLockLogin) return;
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      document.querySelector<HTMLElement>(".login-shell")?.scrollTo(0, 0);
      document.querySelector<HTMLElement>(".login-card")?.scrollTo(0, 0);
    };
    const focusTimers: number[] = [];
    const holdPositionAfterFocus = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLElement) || !event.target.closest(".login-shell")) return;
      resetLoginViewport();
      focusTimers.push(window.setTimeout(resetLoginViewport, 30));
      focusTimers.push(window.setTimeout(resetLoginViewport, 160));
      focusTimers.push(window.setTimeout(resetLoginViewport, 420));
    };
    if (shouldLockLogin) {
      resetLoginViewport();
      document.addEventListener("focusin", holdPositionAfterFocus, true);
      window.visualViewport?.addEventListener("scroll", resetLoginViewport);
      window.visualViewport?.addEventListener("resize", resetLoginViewport);
    }
    return () => {
      focusTimers.forEach((timer) => window.clearTimeout(timer));
      document.removeEventListener("focusin", holdPositionAfterFocus, true);
      window.visualViewport?.removeEventListener("scroll", resetLoginViewport);
      window.visualViewport?.removeEventListener("resize", resetLoginViewport);
      document.documentElement.classList.remove("login-scroll-locked");
      document.body.classList.remove("login-scroll-locked");
    };
  }, [currentUser, snapshot]);

  useEffect(() => {
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const clearInstallPrompt = () => {
      setInstallPrompt(null);
      setIsInstalled(true);
    };
    const updateNetworkState = () => setIsOffline(!navigator.onLine);
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    window.addEventListener("appinstalled", clearInstallPrompt);
    window.addEventListener("online", updateNetworkState);
    window.addEventListener("offline", updateNetworkState);
    return () => {
      window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
      window.removeEventListener("appinstalled", clearInstallPrompt);
      window.removeEventListener("online", updateNetworkState);
      window.removeEventListener("offline", updateNetworkState);
    };
  }, []);

  async function installApp() {
    if (!installPrompt) {
      if (iosBrowser && !isInstalled) setShowIosInstallGuide(true);
      return;
    }
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }

  useEffect(()=>{const open=(event:Event)=>{const view=(event as CustomEvent<ViewKey>).detail;if(currentUser&&getVisibleViewsForMode(currentUser,preferredSimpleMode(currentUser)).includes(view))setActiveView(view);};window.addEventListener('bconnect-open-shared-view',open);return()=>window.removeEventListener('bconnect-open-shared-view',open);},[currentUser]);

  useEffect(() => {
    const stored = window.localStorage.getItem(SESSION_KEY);
    const token = window.localStorage.getItem(TOKEN_KEY) || "";
    if (!stored || !token) {
      setBootstrapping(false);
      return;
    }
    try {
      const user = JSON.parse(stored) as AppUser;
      const workspace = readStoredJson(workspaceStorageKey(user.id, "app"), {} as Record<string, unknown>);
      const preferredMode = preferredSimpleMode(user);
      const visible = getVisibleViewsForMode(user, preferredMode);
      const storedView = (workspace.activeView as ViewKey | undefined) || (window.localStorage.getItem(ACTIVE_VIEW_KEY) as ViewKey | null);
      const storedDeliveryManagerWarehouseId = window.localStorage.getItem(DELIVERY_MANAGER_WAREHOUSE_KEY) || "";
      setCurrentUser(user);
      setSessionToken(token);
      setSimpleMode(workspace.simpleMode !== undefined ? Boolean(workspace.simpleMode) : preferredMode);
      if (typeof workspace.deliveryManagerScreen === "string") setDeliveryManagerScreen(workspace.deliveryManagerScreen as "home" | "in" | "out");
      setDeliveryManagerWarehouseId((workspace.deliveryManagerWarehouseId as string | undefined) || storedDeliveryManagerWarehouseId);
      if (workspace.purchaseForm) setPurchaseForm(workspace.purchaseForm as typeof purchaseForm);
      if (workspace.salesForm) setSalesForm(workspace.salesForm as typeof salesForm);
      if (typeof workspace.purchaseUpdateOrderId === "string") setPurchaseUpdateOrderId(workspace.purchaseUpdateOrderId);
      if (typeof workspace.salesUpdateOrderId === "string") setSalesUpdateOrderId(workspace.salesUpdateOrderId);
      setActiveView(isDedicatedWhatsAppUser(user) ? "WhatsApp" : storedView && visible.includes(storedView) ? storedView : visible[0] || "Overview");
      if(user.mustChangePassword)setBootstrapping(false);else void refresh(user).finally(() => setBootstrapping(false));
    } catch {
      clearSessionState(setCurrentUser, setSessionToken, setSnapshot);
      setBootstrapping(false);
    }
  }, []);

  useEffect(() => {
    if (isDedicatedWhatsAppUser(currentUser) && activeView !== "WhatsApp") {
      setActiveView("WhatsApp");
      return;
    }
    const nextViews = currentUser ? getVisibleViewsForMode(currentUser, simpleMode) : [];
    if (nextViews.length > 0 && !nextViews.includes(activeView) && activeView!=="UatTester") {
      setActiveView(nextViews[0]);
    }
  }, [activeView, currentUser, simpleMode]);

  useEffect(() => {
    const roles = currentUser?.roles?.length ? currentUser.roles : currentUser ? [currentUser.role] : [];
    if (!sessionToken || isManagedSalesAccount(currentUser) || !roles.some((role) => role === "Admin" || role === "Sales")) {
      setWhatsAppPendingOrderCount(0);
      return;
    }
    let cancelled = false;
    let pending = false;
    const loadPendingCount = async () => {
      if (cancelled || pending || navigator.onLine === false) return;
      pending = true;
      try {
        const { data } = await api.get<{ count: number }>("/whatsapp/pending-count", {
          headers: { authorization: `Bearer ${sessionToken}` }
        });
        if (cancelled) return;
        const count = Math.max(0, Number(data.count) || 0);
        const previous = whatsappBadgeBaseline.current;
        setWhatsAppPendingOrderCount(count);
        whatsappBadgeBaseline.current = count;
        document.title = count > 0 ? `(${count}) B CONNECT` : "B CONNECT";
        const appNavigator = navigator as Navigator & { setAppBadge?: (value?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
        if (count > 0) void appNavigator.setAppBadge?.(count);
        else void appNavigator.clearAppBadge?.();
        if (previous !== null && count > previous && typeof Notification !== "undefined" && Notification.permission === "granted") {
          void showSystemNotification("New WhatsApp attention item", `${count - previous} new retailer chat or order item needs review.`, "whatsapp-attention");
        }
      } catch {
        // Keep the last known badge count during transient network failures.
      } finally { pending = false; }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void loadPendingCount();
    };
    void loadPendingCount();
    const interval = window.setInterval(refreshWhenVisible, 20_000);
    const hiddenInterval = window.setInterval(() => {
      if (document.visibilityState === "hidden") void loadPendingCount();
    }, 60_000);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.clearInterval(hiddenInterval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [currentUser, sessionToken]);

  useEffect(() => {
    if (currentUser) window.localStorage.setItem(ACTIVE_VIEW_KEY, activeView);
  }, [activeView, currentUser]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const lockWhatsAppViewport = isDedicatedWhatsAppUser(currentUser);
    if (activeView !== "Sales" && !lockWhatsAppViewport) return;
    const viewportClass = lockWhatsAppViewport ? "wa-viewport-locked" : "so-viewport-locked";
    document.documentElement.classList.add(viewportClass);
    document.body.classList.add(viewportClass);
    return () => {
      document.documentElement.classList.remove(viewportClass);
      document.body.classList.remove(viewportClass);
    };
  }, [activeView, currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    const timeout = window.setTimeout(() => {
      writeStoredJson(workspaceStorageKey(currentUser.id, "app"), {
        activeView,
        simpleMode,
        deliveryManagerScreen,
        deliveryManagerWarehouseId,
        purchaseForm,
        salesForm,
        purchaseUpdateOrderId,
        salesUpdateOrderId
      });
    }, 150);
    return () => window.clearTimeout(timeout);
  }, [currentUser, activeView, simpleMode, deliveryManagerScreen, deliveryManagerWarehouseId, purchaseForm, salesForm, purchaseUpdateOrderId, salesUpdateOrderId]);

  useEffect(() => {
    if (!currentUser) return;
    if (deliveryManagerWarehouseId) {
      window.localStorage.setItem(DELIVERY_MANAGER_WAREHOUSE_KEY, deliveryManagerWarehouseId);
    } else {
      window.localStorage.removeItem(DELIVERY_MANAGER_WAREHOUSE_KEY);
    }
  }, [currentUser, deliveryManagerWarehouseId]);

  useEffect(() => {
    if (!message) return;
    const timeout = window.setTimeout(() => setMessage(""), 2400);
    return () => window.clearTimeout(timeout);
  }, [message]);

  useEffect(() => {
    if (!error) return;
    const timeout = window.setTimeout(() => setError(""), 6000);
    return () => window.clearTimeout(timeout);
  }, [error]);

  function closePurchaseEditor() {
    setPurchaseEditorDirty(false);
    setPurchaseUpdateOrderId("");
  }

  function closeSalesEditor() {
    setSalesEditorDirty(false);
    setSalesUpdateOrderId("");
  }

  function confirmPurchaseEditorDiscard() {
    if (!purchaseEditorDirty) return true;
    return window.confirm("Are you sure? This will undo all the changes.");
  }

  async function openManagedSalesEditor(id:string){
    if(!currentUser||!confirmSalesEditorDiscard())return;
    setSalesEditorDirty(false);setSalesUpdateOrderId(id);setActiveView("Sales");
  }

  function confirmSalesEditorDiscard() {
    if (!salesEditorDirty) return true;
    return window.confirm("Are you sure? This will undo all the changes.");
  }

  function navigateToView(nextView: ViewKey, legacyBill = false) {
    if(!legacyBill&&!window.dispatchEvent(new CustomEvent('bconnect-production-navigation',{detail:nextView,cancelable:true})))return true;
    setSMApprovalFocus(null);
    if (activeView === "Purchase" && purchaseUpdateOrderId && nextView !== "Purchase") {
      if (!confirmPurchaseEditorDiscard()) return false;
      closePurchaseEditor();
    }
    if (activeView === "Sales" && salesUpdateOrderId && nextView !== "Sales") {
      if (!confirmSalesEditorDiscard()) return false;
      closeSalesEditor();
    }
    if (nextView === "Sales" && activeView !== "Sales") setSalesUpdateOrderId("");
    setBillFocus(null);
    setActiveView(nextView);
    return true;
  }

  useEffect(() => {
    const target = readOrderQrTargetFromLocation();
    if (target) setPendingQrTarget(target);
  }, []);

  useEffect(() => {
    if(!pendingQrTarget||!currentUser||!snapshot)return;
    setScanModule(undefined);setOrderStatusTarget(pendingQrTarget);setBillAutoOpen(true);
    clearOrderQrTargetFromLocation();setPendingQrTarget(null);
  },[pendingQrTarget,currentUser,snapshot]);

  useEffect(() => {
    if (!currentUser || !snapshot) return;
    const currentRoles = currentUser.roles && currentUser.roles.length > 0 ? currentUser.roles : [currentUser.role];
    if (!currentRoles.includes("Delivery Manager")) return;
    const warehouseScope = userWarehouseScope(currentUser);
    const applyWarehouseScope = isWarehouseScoped(currentUser);
    const warehousesView = applyWarehouseScope ? snapshot.warehouses.filter((item) => warehouseScope.has(item.id)) : snapshot.warehouses;
    const options = warehousesView.length > 0 ? warehousesView : snapshot.warehouses;
    if (options.length === 0) {
      if (deliveryManagerWarehouseId) setDeliveryManagerWarehouseId("");
      return;
    }
    if (!deliveryManagerWarehouseId || !options.some((warehouse) => warehouse.id === deliveryManagerWarehouseId)) {
      setDeliveryManagerWarehouseId(options[0].id);
    }
  }, [currentUser, snapshot, deliveryManagerWarehouseId]);

  async function refresh(user = currentUser, orderRange?: { fromDate: string; toDate: string }, background=false) {
    const token = window.localStorage.getItem(TOKEN_KEY) || sessionToken;
    if (!user || !token) return;
    if(isOwnerAccount(user)){setSnapshot(emptyGenesisB2bSnapshot());return;}
    if(background&&(snapshotLoading.current||snapshotFetch.current||Date.now()<snapshotRetryAfter.current))return;
    snapshotFetch.current?.abort();const controller=new AbortController();snapshotFetch.current=controller;
    if (orderRange) snapshotOrderRange.current = orderRange;
    const activeOrderRange = snapshotOrderRange.current;
    try {
      const prior = baseline.current?.token === token ? baseline.current : null;
      const { data: reply } = await api.get<RefreshReply<AppSnapshot> | AppSnapshot>("/snapshot", {
        headers: { authorization: `Bearer ${token}` },
        signal:controller.signal,
        params: {delta:1,base:prior?.version,ordersFrom:activeOrderRange?.fromDate,ordersTo:activeOrderRange?.toDate}
      });
      if(controller.signal.aborted||window.localStorage.getItem(TOKEN_KEY)!==token)return;
      const data = "salesOrders" in reply ? reply : restoreSnapshot<AppSnapshot>(reply,prior?.json);
      baseline.current = "salesOrders" in reply ? null : {token,version:reply.version,json:JSON.stringify(data)};
      snapshotRetryAfter.current=0;
      // Loading historical dates must not announce existing orders as new.
      if (orderRange && orderNotificationBaseline.current) {
        for (const order of data.salesOrders) orderNotificationBaseline.current.add(`Sales:${orderPublicId(order)}`);
        for (const order of data.purchaseOrders) orderNotificationBaseline.current.add(`Purchase:${orderPublicId(order)}`);
      }
      setSnapshot(data);
    } catch (submitError) {
      if(controller.signal.aborted||axios.isCancel(submitError))return;
      snapshotRetryAfter.current=Date.now()+60000;
      if(axios.isAxiosError(submitError)&&[401,403].includes(submitError.response?.status||0))clearSessionState(setCurrentUser, setSessionToken, setSnapshot);
      if(!background)setError(axios.isAxiosError(submitError) ? String(submitError.response?.data?.message || submitError.message || "Unable to refresh. Your last loaded records are retained.") : "Unable to refresh. Your last loaded records are retained.");
    } finally {if(snapshotFetch.current===controller)snapshotFetch.current=null;}
  }

  useEffect(()=>{const load=(event:Event)=>{if(!currentUser||document.body.classList.contains('bconnect-new-version'))return;const detail=(event as CustomEvent<{fromDate:string;toDate:string;tasks:Promise<unknown>[]}>).detail;detail.tasks.push((async()=>{await refresh(currentUser,{fromDate:detail.fromDate,toDate:detail.toDate});if(Date.now()<snapshotRetryAfter.current)throw Error('Bill range refresh failed');})());};window.addEventListener('bconnect-bill-range',load);return()=>window.removeEventListener('bconnect-bill-range',load);},[currentUser,sessionToken]);

  useEffect(() => {
    if (!currentUser || !sessionToken || isOwnerAccount(currentUser) || ["SalesStatus","SalesAnalytics","UatTester"].includes(activeView)) return;
    const delay=["CurrentDelivery","WarehouseDispatch","Receipts","ReturnReceiving"].includes(activeView)?30000:60000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible"&&navigator.onLine!==false) void refresh(currentUser,undefined,true);
    }, delay);
    return () => window.clearInterval(timer);
  }, [currentUser, sessionToken,activeView]);

  useEffect(() => {
    if (!snapshot) return;
    const current = new Set([
      ...snapshot.salesOrders.map((order) => `Sales:${orderPublicId(order)}`),
      ...snapshot.purchaseOrders.map((order) => `Purchase:${orderPublicId(order)}`)
    ]);
    const previous = orderNotificationBaseline.current;
    if (previous) {
      const incoming = Array.from(current).find((id) => !previous.has(id));
      if (incoming) {
        const [side, orderId] = incoming.split(":");
        const title = `New ${side.toLowerCase()} order`;
        setMessage(`${title}: ${orderId}`);
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          void showSystemNotification(title, `${orderId} needs your attention.`, `order-${orderId}`);
        }
      }
    }
    // Keep seen IDs when a filtered snapshot temporarily hides orders.
    orderNotificationBaseline.current = new Set([...(previous || []), ...current]);
  }, [snapshot]);

  useEffect(() => {
    if (!currentUser || isGenesisOperator(currentUser) || typeof Notification === "undefined" || Notification.permission !== "default") return;
    if (!isNativeApp()&&window.localStorage.getItem("aapoorti-notification-prompt-dismissed") !== "1") setNotificationPromptOpen(true);
  }, [currentUser]);

  async function requestAppNotifications() {
    if (isNativeApp() || typeof Notification === "undefined") return;
    const permission = await Notification.requestPermission();
    setNotificationPromptOpen(false);
    window.localStorage.setItem("aapoorti-notification-prompt-dismissed", "1");
    if (permission === "granted") {
      await subscribeToPushNotifications();
      setMessage("Notifications enabled for new orders and retailer chats.");
    }
    else setError("Notifications are blocked. Browser settings se Aapoorti B Connect notifications allow kar sakte hain.");
  }

  async function subscribeToPushNotifications() {
    if (isNativeApp() || isOwnerAccount(currentUser) || isGenesisOperator(currentUser) || !sessionToken || typeof Notification === "undefined" || Notification.permission !== "granted" || !("serviceWorker" in navigator)) return;
    const { data } = await api.get<{ publicKey: string }>("/push/config", { headers: { authorization: `Bearer ${sessionToken}` } });
    if (!data.publicKey) return;
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription()
      || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(data.publicKey) });
    await api.post("/push/subscription", subscription.toJSON(), { headers: { authorization: `Bearer ${sessionToken}` } });
  }

  useEffect(() => {
    void subscribeToPushNotifications().catch(() => undefined);
  }, [sessionToken, currentUser]);

  useEffect(() => {
    if (!snapshot) return;
    const operatingWarehouseId = snapshot.warehouses.some((warehouse) => warehouse.id === "C21") ? "C21" : snapshot.warehouses[0]?.id || "";
    if (!operatingWarehouseId) return;
    setPurchaseForm((current) => current.warehouseId === operatingWarehouseId ? current : { ...current, warehouseId: operatingWarehouseId });
    setSalesForm((current) => current.warehouseId === operatingWarehouseId ? current : { ...current, warehouseId: operatingWarehouseId });
    setReceiptForm((current) => current.warehouseId === operatingWarehouseId ? current : { ...current, warehouseId: operatingWarehouseId });
  }, [snapshot]);

  useTerminalSession(api,sessionToken,label=>{
    const stored=window.localStorage.getItem(TOKEN_KEY);
    if(stored&&stored!==sessionToken){window.location.reload();return;}
    setMovedTerminal({label,username:currentUser?.username||login.username});setSessionConflict(null);
    snapshotFetch.current?.abort();clearWorkflowSelections();clearSessionState(setCurrentUser,setSessionToken,setSnapshot);
  });

  async function doLogin(event?: React.FormEvent<HTMLFormElement>,useHereFor?:string) {
    event?.preventDefault();
    setLoading(true);
    setError("");
    try {
      const { data,status } = await api.post<{ user: AppUser; token: string; snapshot: AppSnapshot;code?:string;sessionId?:string;terminalLabel?:string;lastSeenAt?:string }>("/auth/login",{...login,...browserTerminal(),useHereFor},{validateStatus:status=>status>=200&&status<300||status===409});
      if(status===409&&data.code==='SESSION_IN_USE'){setSessionConflict({sessionId:data.sessionId||'',terminalLabel:data.terminalLabel||'another terminal',lastSeenAt:data.lastSeenAt||''});return;}
      setSessionConflict(null);setMovedTerminal(null);setLogin({username:data.user.username,password:''});
      setCurrentUser(data.user as AppUser);
      setSessionToken(String(data.token || ""));
      setSnapshot(data.snapshot as AppSnapshot);
      const nextUser = data.user as AppUser;
      const nextSimpleMode = preferredSimpleMode(nextUser);
      setSimpleMode(nextSimpleMode);
      const nextView = isDedicatedWhatsAppUser(nextUser) ? "WhatsApp" : getVisibleViewsForMode(nextUser, nextSimpleMode)[0] || "Overview";
      setActiveView(nextView);
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(data.user));
      window.localStorage.setItem(TOKEN_KEY, String(data.token || ""));
      window.localStorage.setItem(ACTIVE_VIEW_KEY, nextView);
      window.localStorage.removeItem(DELIVERY_MANAGER_WAREHOUSE_KEY);
    } catch (submitError) {
      setError(axios.isAxiosError(submitError) ? String(submitError.response?.data?.message || submitError.message || "Login failed.") : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  async function post(path: string, body: object, success: string, onSuccess?: () => void) {
    if (!currentUser || !sessionToken) return false;
    snapshotFetch.current?.abort();snapshotFetch.current=null;
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const { data } = await api.post<AppSnapshot>(path, body, {
        headers: { authorization: `Bearer ${sessionToken}` }
      });
      setSnapshot(data);
      setMessage(success);
      onSuccess?.();
      return true;
    } catch (submitError) {
      setError(axios.isAxiosError(submitError) ? String(submitError.response?.data?.message || submitError.message || "Action failed.") : "Action failed.");
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function patch(path: string, body: object, success: string, onSuccess?: () => void) {
    if (!currentUser || !sessionToken) return false;
    snapshotFetch.current?.abort();snapshotFetch.current=null;
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const { data } = await api.patch<AppSnapshot>(path, body, {
        headers: { authorization: `Bearer ${sessionToken}` }
      });
      setSnapshot(data);
      setMessage(success);
      onSuccess?.();
      return true;
    } catch (submitError) {
      setError(axios.isAxiosError(submitError) ? String(submitError.response?.data?.message || submitError.message || "Update failed.") : "Update failed.");
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function remove(path: string, success: string) {
    if (!currentUser || !sessionToken) return;
    snapshotFetch.current?.abort();snapshotFetch.current=null;
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const { data } = await api.delete<AppSnapshot>(path, {
        headers: { authorization: `Bearer ${sessionToken}` }
      });
      setSnapshot(data);
      setMessage(success);
    } catch (submitError) {
      setError(axios.isAxiosError(submitError) ? String(submitError.response?.data?.message || submitError.message || "Delete failed.") : "Delete failed.");
    } finally {
      setLoading(false);
    }
  }

  async function uploadFile(path: string, fieldName: string, file: File, successMessage: string) {
    if (!currentUser || !sessionToken) return null;
    snapshotFetch.current?.abort();snapshotFetch.current=null;
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const formData = new FormData();
      formData.append(fieldName, file);
      const { data } = await api.post(path, formData, {
        headers: { authorization: `Bearer ${sessionToken}` }
      });
      setMessage(successMessage);
      return data;
    } catch (submitError) {
      setError(axios.isAxiosError(submitError) ? String(submitError.response?.data?.message || submitError.message || "Upload failed.") : "Upload failed.");
      return null;
    } finally {
      setLoading(false);
    }
  }

  async function createPartyRecord(body: Omit<Counterparty, "id" | "createdBy" | "createdAt">) {
    if (!currentUser || !sessionToken) return null;
    snapshotFetch.current?.abort();snapshotFetch.current=null;
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const { data } = await api.post<AppSnapshot>("/counterparties", body, {
        headers: { authorization: `Bearer ${sessionToken}` }
      });
      const nextSnapshot = data as AppSnapshot;
      setSnapshot(nextSnapshot);
      setMessage(`${body.type === "Supplier" ? "Supplier" : "Customer"} saved.`);
      return nextSnapshot.counterparties.find((item) => item.type === body.type && item.name === body.name && item.mobileNumber === body.mobileNumber) || null;
    } catch (submitError) {
      setError(axios.isAxiosError(submitError) ? String(submitError.response?.data?.message || submitError.message || "Party creation failed.") : "Party creation failed.");
      return null;
    } finally {
      setLoading(false);
    }
  }

  async function updatePartyGstin(party: Counterparty, gstNumber: string) {
    if (!currentUser || !sessionToken) return null;
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const { data } = await api.patch<AppSnapshot>(`/counterparties/${party.id}`, {
        name: party.name,
        gstNumber,
        bankName: party.bankName,
        bankAccountNumber: party.bankAccountNumber,
        ifscCode: party.ifscCode,
        mobileNumber: party.mobileNumber,
        address: party.address,
        city: party.city,
        contactPerson: party.contactPerson
      }, {
        headers: { authorization: `Bearer ${sessionToken}` }
      });
      setSnapshot(data);
      setMessage("Customer GSTIN saved.");
      return data.counterparties.find((item) => item.id === party.id) || null;
    } catch (submitError) {
      setError(axios.isAxiosError(submitError) ? String(submitError.response?.data?.message || submitError.message || "GSTIN update failed.") : "GSTIN update failed.");
      return null;
    } finally {
      setLoading(false);
    }
  }

  useEffect(()=>{const back=(event:Event)=>{if(activeView!=='Overview'){event.preventDefault();navigateToView('Overview');}};window.addEventListener('bconnect-native-back',back);return()=>window.removeEventListener('bconnect-native-back',back);},[activeView,purchaseEditorDirty,salesEditorDirty]);
  async function doLogout() {
    clearWorkflowSelections();
    if (sessionToken) {
      try {
        await api.post("/auth/logout", null, { headers: { authorization: `Bearer ${sessionToken}` } });
      } catch {}
    }
    window.localStorage.removeItem(SESSION_KEY);
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(ACTIVE_VIEW_KEY);
    setCurrentUser(null);
    setSessionToken("");
    setSnapshot(null);
    setSalesForm((current) => ({ ...current, shopId: "", billingType: "B2C" }));
    setProfileOpen(false);
  }

  if(currentUser?.mustChangePassword&&sessionToken)return <FirstLoginPassword user={currentUser} token={sessionToken} onLogout={()=>void doLogout()} onComplete={async user=>{window.localStorage.setItem(SESSION_KEY,JSON.stringify(user));setCurrentUser(user);await refresh(user);}}/>;

  if (bootstrapping || (currentUser && !snapshot)) {
    return <BootLoader />;
  }

  if (!currentUser || !snapshot) {
    return (
      <main className="login-shell">
        <section className="login-landing">
          <header className="login-hero-bar glass-surface">
            <div className="topbar-brand-block">
              <span className="small-label">B CONNECT</span>
              <strong>Internal Portal</strong>
            </div>
            <div className="topbar-logo-orb login-topbar-logo">
              <img src={appLogo} alt="Aapoorti" className="topbar-logo-image" />
            </div>
            <div className="topbar-side-slot">
              {(installPrompt || (iosBrowser && !isInstalled)) ? <button className="install-app-button" type="button" onClick={() => void installApp()}>Install App</button> : null}
              <div className="login-hero-chip">B2B Internal Use</div>
            </div>
          </header>
          <section className="login-card panel glass-panel">
            <div className="login-copy">
              <span className="eyebrow">Internal Operations</span>
              <h1>B CONNECT operations workspace.</h1>
              <p>This system is for internal booking, stock, delivery, and accounts workflows only.</p>
              <div className="login-feature-strip">
                <div className="login-feature-pill">Orders</div>
                <div className="login-feature-pill">Inventory</div>
                <div className="login-feature-pill">Collections</div>
              </div>
            </div>
            <form className="form-shell glass-form-shell" onSubmit={doLogin}>
              <div className="login-form-head">
                <span className="eyebrow">Secure Sign In</span>
                <strong>Enter your operator credentials</strong>
              </div>
              <label>Username<input value={login.username} onChange={(e) => setLogin((c) => ({ ...c, username: e.target.value }))} /></label>
              <label>Password<input type="password" value={login.password} onChange={(e) => setLogin((c) => ({ ...c, password: e.target.value }))} /></label>
              <button className="primary-button" type="submit" disabled={loading}>{loading ? "Signing in..." : "Login"}</button>
            </form>
          </section>
          {sessionConflict?<TerminalLoginDialog conflict={sessionConflict} busy={loading} onContinueThere={()=>{setSessionConflict(null);setLogin(current=>({...current,password:''}));setMessage('Continue on '+sessionConflict.terminalLabel+'. This terminal has not signed in.');}} onUseHere={()=>void doLogin(undefined,sessionConflict.sessionId)}/>:movedTerminal?<TerminalLoginDialog takenOver conflict={{sessionId:'',terminalLabel:movedTerminal.label,lastSeenAt:''}} busy={false} onContinueThere={()=>{setMovedTerminal(null);setLogin({username:'',password:''});}} onUseHere={()=>{setLogin({username:movedTerminal.username,password:''});setMovedTerminal(null);setMessage('Enter your password to use this terminal.');window.setTimeout(()=>document.querySelector<HTMLInputElement>('.login-card input[type="password"]')?.focus(),0);}}/>:null}
          <WorkflowBlockedDialog/>
      {isOffline ? <div className="offline-pill" role="status">Offline mode</div> : null}
          {showIosInstallGuide ? <IosInstallGuide browserName={iosBrowser} onClose={() => setShowIosInstallGuide(false)} /> : null}
          <footer className="login-footer">Powered by OPAS</footer>
        </section>
      </main>
    );
  }

  if(isOwnerAccount(currentUser))return <OwnerDashboard token={sessionToken} user={currentUser} onLogout={()=>void doLogout()}/>;

  if (isGenesisOperator(currentUser)) {
    return <main className="genesis-operator-shell"><GenesisBackup user={currentUser} token={sessionToken} onLogout={() => void doLogout()} /></main>;
  }
  const currentRoles = currentUser.roles && currentUser.roles.length > 0 ? currentUser.roles : [currentUser.role];
  const isAdminUser = currentRoles.includes("Admin");
  const isAccountsUser = currentRoles.includes("Accounts");
  const isCollectionAgent = currentRoles.includes("Collection Agent");
  const isDataAnalyst = currentRoles.includes("Data Analyst");
  const isWhatsAppWorkspaceUser = isDedicatedWhatsAppUser(currentUser);
  const hasWhatsAppPilotAccess = (currentUser.roles || [currentUser.role]).some((role) => role === "Admin" || role === "Sales");
  const isPurchaserOnly = currentRoles.includes("Purchaser") && !currentRoles.some((role) => role === "Admin" || role === "Accounts" || role === "Sales");
  const isSalesOnly = currentRoles.includes("Sales") && !currentRoles.some((role) => role === "Admin" || role === "Accounts" || role === "Purchaser" || role === "Warehouse Manager");
  const isWarehouseOnly = currentRoles.includes("Warehouse Manager") && !currentRoles.some((role) => role === "Admin" || role === "Accounts" || role === "Purchaser" || role === "Sales");
  const isDeliveryManager = currentRoles.includes("Delivery Manager");
  const isDeliveryOnly = isDeliveryExecutive(currentUser) && currentRoles.every((role) => ["In Delivery", "Out Delivery", "Delivery", "Collection Agent"].includes(role));
  const isOperationsHomeUser = isWarehouseOnly || isDeliveryOnly || (isCollectionAgent&&!isAdminUser&&!isAccountsUser&&!currentRoles.includes("Sales")&&!currentRoles.includes("Purchaser"));
  const forceSimpleMode = shouldForceSimpleMode(currentUser);
  const effectiveSimpleMode = forceSimpleMode ? true : simpleMode;
  const visibleViews = Array.from(new Set([...getVisibleViewsForMode(currentUser, effectiveSimpleMode), ...(!isGenesisOperator(currentUser)?["UatTester" as ViewKey]:[])]));
  const safeVisibleViews: ViewKey[] = isWhatsAppWorkspaceUser ? ["WhatsApp"] : visibleViews.length > 0 ? visibleViews : ["Overview"];
  const purchaserBottomViews: ViewKey[] = ["Overview", "Demand", "Purchase", "Purchases"];
  const salesBottomViews: ViewKey[] = ["Overview", "Sales", "SalesOrders", ...(isManagedSalesAccount(currentUser) ? ["SalesReturns" as ViewKey] : [])];
  const collectionBottomViews: ViewKey[] = ["Overview", "Payments", "SalesReturns"];
  const deliveryCollectionBottomViews: ViewKey[] = ["Overview", "CurrentDelivery", "NewAssignment", "Payments", "SalesReturns"];
  const warehouseBottomViews: ViewKey[] = ["Overview","Receipts","WarehouseDispatch","Stock","ReturnReceiving"];
  const accountsBottomViews: ViewKey[] = ["Overview", "Payments", "GoodsWarrants"];
  const operationalBottomViews: ViewKey[] = isAdminUser ? (["Overview","Purchase","Sales","Payments"] as ViewKey[]).filter(view=>safeVisibleViews.includes(view)) : isWarehouseOnly ? warehouseBottomViews.filter(view=>safeVisibleViews.includes(view)) : currentRoles.includes("Purchaser") && !currentRoles.includes("Sales")
    ? purchaserBottomViews.filter((view) => safeVisibleViews.includes(view))
    : currentRoles.includes("Sales") && !currentRoles.includes("Purchaser")
      ? salesBottomViews.filter((view) => safeVisibleViews.includes(view))
      : isDeliveryOnly && isFieldReturnUser(currentUser)
        ? deliveryCollectionBottomViews.filter((view) => safeVisibleViews.includes(view))
      : currentRoles.includes("Collection Agent")
        ? collectionBottomViews.filter((view) => safeVisibleViews.includes(view))
        : currentRoles.includes("Accounts")
          ? accountsBottomViews.filter((view) => safeVisibleViews.includes(view))
          : safeVisibleViews.filter((view) => view !== "Parties").slice(0, 3);
  const bottomNavViews: ViewKey[] = safeVisibleViews.includes("WhatsApp") && !operationalBottomViews.includes("WhatsApp")
    ? [...operationalBottomViews, "WhatsApp"]
    : operationalBottomViews;
  const warehouseScope = userWarehouseScope(currentUser);
  const applyWarehouseScope = isWarehouseScoped(currentUser);

  function openOrderStatus(target:OrderQrTarget,navigate=false,module=activeView as string){setScanModule(module);setOrderStatusTarget(target);setBillAutoOpen(navigate);}
  async function loadScannedBill(target:OrderQrTarget){
    billRead.current.controller?.abort();const controller=new AbortController(),sequence=++billRead.current.sequence;billRead.current.controller=controller;
    const {data}=await api.get<AppSnapshot>('/bill-qr/work',{params:{side:target.side,orderId:target.orderId},headers:{authorization:'Bearer '+sessionToken},signal:controller.signal});
    if(controller.signal.aborted||sequence!==billRead.current.sequence||localStorage.getItem(TOKEN_KEY)!==sessionToken)throw new axios.CanceledError('Bill loading was cancelled.');
    const orders=target.side==='Sales'?data.salesOrders:data.purchaseOrders;
    if(!orders?.some(o=>o.id===target.orderId||o.cartId===target.orderId))throw Error('Bill status was found, but its work data is unavailable for this ID. Retry or ask SM to check warehouse visibility.');
    billBase.current=snapshot;setBillWork({key:target.side+'|'+target.orderId,snapshot:data});return data;
  }
  async function openBillAction(result:BillQrResult){
    if(!result.action||result.state!=='action')return;
    let view=result.action.view as ViewKey;
    if(view==='WarehouseDispatch'&&currentRoles.includes('Admin'))view='Receipts';
    if(result.workspace==='new'){
      setBillFocus(null);
      window.dispatchEvent(new CustomEvent('bconnect-open-bill',{detail:result}));setOrderStatusTarget(null);return;
    }
    if(!safeVisibleViews.includes(view))throw Error('This step is not available in your role menu.');
    await loadScannedBill(result.target);
    if(!navigateToView(view,true))return;
    if(view==='Delivery')setDeliveryManagerScreen(result.target.side==='Purchase'?'in':'out');
    if(view==='Delivery')setDeliveryManagerWarehouseId(result.warehouseId);
    setBillFocus({...result,openedView:view});setOrderStatusTarget(null);
    window.dispatchEvent(new CustomEvent('bconnect-open-bill',{detail:result}));
  }
  const actionSnapshot=billFocus&&activeView===billFocus.openedView?focusBillSnapshot(billWork?.key===billFocus.target.side+'|'+billFocus.target.orderId?billWork.snapshot:snapshot,billFocus.target,['CurrentDelivery','NewAssignment','Receipts','WarehouseDispatch','Delivery'].includes(activeView)):snapshot;
  function handleQrScan(target: OrderQrTarget) {
    setScanOverlayOpen(false);
    clearOrderQrTargetFromLocation();
    openOrderStatus(target, true,scanModule||activeView);
  }
  const warehousesView = applyWarehouseScope ? snapshot.warehouses.filter((item) => warehouseScope.has(item.id)) : snapshot.warehouses;
  const purchaseOrdersView = applyWarehouseScope ? snapshot.purchaseOrders.filter((item) => warehouseScope.has(item.warehouseId)) : snapshot.purchaseOrders;
  const salesOrdersView = applyWarehouseScope ? snapshot.salesOrders.filter((item) => warehouseScope.has(item.warehouseId)) : snapshot.salesOrders;
  const stockSummaryView = applyWarehouseScope ? snapshot.stockSummary.filter((item) => warehouseScope.has(item.warehouseId)) : snapshot.stockSummary;
  const counterparties = sortCounterpartiesAlphabetically(Array.isArray(snapshot.counterparties) ? snapshot.counterparties : []);
  const settings = snapshot.settings && Array.isArray(snapshot.settings.paymentMethods) ? snapshot.settings : { paymentMethods: [], deliveryCharge: { model: "Fixed" as const, amount: 0 } };
  const purchaseSupplierIds = new Set(purchaseOrdersView.map((item) => item.supplierId));
  const salesShopIds = new Set(salesOrdersView.map((item) => item.shopId));
  const suppliers = counterparties.filter((item) => item.type === "Supplier" && (!applyWarehouseScope || purchaseSupplierIds.has(item.id)));
  const shops = counterparties.filter((item) => item.type === "Shop" && (!applyWarehouseScope || salesShopIds.has(item.id)));
  const paymentMethods = settings.paymentMethods.filter((item) => item.active);
  const deliveryManagerWarehouseOptions = warehousesView.length > 0 ? warehousesView : snapshot.warehouses;
  const activeDeliveryManagerWarehouseId = deliveryManagerWarehouseId || deliveryManagerWarehouseOptions[0]?.id || "";
  const deliveryManagerSnapshot = snapshotForWarehouse(actionSnapshot, activeDeliveryManagerWarehouseId);
  const deliveryManagerWarehousePendingCounts = new Map(
    deliveryManagerWarehouseOptions.map((warehouse) => {
      const scopedSnapshot = snapshotForWarehouse(snapshot, warehouse.id);
      const pendingCount =
        countGroupedOrders(scopedSnapshot.purchaseOrders.filter(isOpenPurchaseOrder))
        + countGroupedOrders(scopedSnapshot.salesOrders.filter(isOpenSalesOrder))
        + scopedSnapshot.deliveryTasks.filter(isDeliveryTaskPending).length;
      return [warehouse.id, pendingCount];
    })
  );
  const purchaserOrderCount = countGroupedOrders(purchaseOrdersView.filter((order) => (order.purchaserId === currentUser.id || order.purchaserName === currentUser.fullName) && isOpenPurchaseOrder(order)));
  const salesOrderCount = countGroupedOrders(salesOrdersView.filter((order) => (order.salesmanId === currentUser.id || order.salesmanName === currentUser.fullName) && isOpenSalesOrder(order)));
  const deliveryManagerHomePendingCount = deliveryManagerSnapshot.deliveryTasks.filter((task) => task.status !== "Delivered").length;
  const deliveryManagerInboundPendingCount = countGroupedOrders(deliveryManagerSnapshot.purchaseOrders.filter((item) => item.status !== "Received" && item.status !== "Closed"));
  const deliveryManagerDispatchPendingCount = countGroupedOrders(deliveryManagerSnapshot.salesOrders.filter((item) => item.status === "Booked" || item.status === "Ready for Dispatch" || item.status === "Pending Pickup" || item.status === "Out for Delivery" || item.status === "Self Pickup"));
  const totalPurchaseValue = purchaseOrdersView.reduce((sum, order) => sum + order.totalAmount, 0);
  const totalSalesValue = salesOrdersView.reduce((sum, order) => sum + order.totalAmount + order.deliveryCharge, 0);
  const purchasePendingValue = snapshot.ledgerEntries.filter((entry) => entry.side === "Purchase").reduce((sum, entry) => sum + entry.pendingAmount, 0);
  const salesPendingValue = snapshot.ledgerEntries.filter((entry) => entry.side === "Sales").reduce((sum, entry) => sum + entry.pendingAmount, 0);
  const verifiedPurchaseCashOut = snapshot.payments
    .filter((payment) => payment.side === "Purchase" && (payment.verificationStatus === "Verified" || payment.verificationStatus === "Resolved"))
    .reduce((sum, payment) => sum + payment.amount, 0);
  const verifiedSalesCashIn = snapshot.payments
    .filter((payment) => payment.side === "Sales" && (payment.verificationStatus === "Verified" || payment.verificationStatus === "Resolved"))
    .reduce((sum, payment) => sum + payment.amount, 0);
  const pnlSpreadValue = totalSalesValue - totalPurchaseValue;
  const cashflowNetValue = verifiedSalesCashIn - verifiedPurchaseCashOut;
  const latestPurchaseRateBySku = new Map<string, number>();
  [...snapshot.purchaseOrders]
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
    .forEach((order) => {
      if (!latestPurchaseRateBySku.has(order.productSku)) latestPurchaseRateBySku.set(order.productSku, order.rate);
    });
  const stockValue = stockSummaryView.reduce((sum, item) => {
    const units = item.availableQuantity + item.reservedQuantity + item.blockedQuantity;
    return sum + units * (latestPurchaseRateBySku.get(item.productSku) || 0);
  }, 0);
  const homePendingCounts:Partial<Record<ViewKey,number>> = {
    Purchases:countGroupedOrders(actionSnapshot.purchaseOrders.filter(o=>!['Received','Closed','Cancelled'].includes(o.status))),
    SalesOrders:countGroupedOrders(actionSnapshot.salesOrders.filter(o=>!['Delivered','Closed','Cancelled'].includes(o.status))),
    Receipts:countGroupedOrders(actionSnapshot.purchaseOrders.filter(o=>!['Received','Closed','Cancelled'].includes(o.status)&&o.quantityReceived<o.quantityOrdered)),
    ...(isAccountsUser?{Payments:actionSnapshot.payments.filter(p=>!['Verified','Resolved'].includes(p.verificationStatus)).length}:{})
  };
  const topMetricCards: {label:string;value:string;note:string;size?:"small"|"large";tone?:"default"|"good"|"danger"|"pending";pendingCount?:number;onOpen:()=>unknown}[] = isAccountsUser
    ? [
      { label: "Total Purchase", value: formatCurrencyInr(totalPurchaseValue), note: "Booked supplier value", size: "large" as const, tone: "danger" as const, onOpen: () => navigateToView("Purchases") },
      { label: "Total Sales", value: formatCurrencyInr(totalSalesValue), note: "Billed customer value", size: "large" as const, tone: "good" as const, onOpen: () => navigateToView("SalesOrders") },
      { label: "Stock Value", value: formatCurrencyInr(stockValue), note: "Current inventory value", size: "large" as const, tone: "pending" as const, onOpen: () => navigateToView("Stock") },
      { label: "Cashflow", value: formatCurrencyInr(cashflowNetValue), note: "Verified in minus out", size: "large" as const, tone: cashflowNetValue >= 0 ? "good" as const : "danger" as const, onOpen: () => navigateToView("Payments") },
      { label: "P&L Spread", value: formatCurrencyInr(pnlSpreadValue), note: "Sales minus purchase", tone: pnlSpreadValue >= 0 ? "good" as const : "danger" as const, onOpen: () => navigateToView("Ledger") },
      { label: "Pending Purchase", value: formatCurrencyInr(purchasePendingValue), note: "Supplier dues open", pendingCount: snapshot.metrics.pendingPurchasePayments, tone: "pending" as const, onOpen: () => navigateToView("Payments") },
      { label: "Pending Sales", value: formatCurrencyInr(salesPendingValue), note: "Customer dues open", pendingCount: snapshot.metrics.pendingSalesPayments, tone: "pending" as const, onOpen: () => navigateToView("SalesOrders") },
      { label: "Products", value: String(snapshot.metrics.productCount), note: "Live SKUs", onOpen: () => navigateToView("Stock") },
      { label: "Parties", value: String(snapshot.metrics.partyCount), note: "Suppliers and customers", onOpen: () => navigateToView("Parties") }
    ]
    : [
      { label: "Products", value: String(snapshot.metrics.productCount), note: "Live catalogue", onOpen: () => navigateToView("Products") },
      { label: "Parties", value: String(snapshot.metrics.partyCount), note: "Suppliers and customers", onOpen: () => navigateToView("Parties") },
      { label: "Pending Purchase Pay", value: String(snapshot.metrics.pendingPurchasePayments), note: "Supplier follow-up", pendingCount: snapshot.metrics.pendingPurchasePayments, tone: "pending" as const, onOpen: () => navigateToView("Purchases") },
      { label: "Pending Sales Pay", value: String(snapshot.metrics.pendingSalesPayments), note: "Customer collection", pendingCount: snapshot.metrics.pendingSalesPayments, tone: "pending" as const, onOpen: () => navigateToView("SalesOrders") },
      { label: "Partial Receipts", value: String(snapshot.metrics.partialReceipts), note: "Warehouse exceptions", pendingCount: snapshot.metrics.partialReceipts, onOpen: () => navigateToView("Receipts") },
      { label: "Available Stock", value: String(snapshot.metrics.availableInventoryUnits), note: "Ready units", onOpen: () => navigateToView("Stock") }
    ];

  function isNaGst(value: string) {
    return value.trim().toUpperCase() === "N/A";
  }

  function getPartyIdentityErrors(body: { type: "Supplier" | "Shop"; name: string; gstNumber: string; bankAccountNumber: string; ifscCode: string }, sourceParties = counterparties) {
    const name = body.name.trim();
    const gstNumber = body.gstNumber.trim();
    const bankAccountNumber = body.bankAccountNumber.trim();
    const ifscCode = body.ifscCode.trim();
    const scopedParties = sourceParties.filter((item) => item.type === body.type);
    return {
      name: !name || scopedParties.some((item) => item.name.trim().toLowerCase() === name.toLowerCase()),
      gstNumber: !gstNumber || (!isNaGst(gstNumber) && scopedParties.some((item) => item.gstNumber.trim().toLowerCase() === gstNumber.toLowerCase())),
      bankAccountNumber: !bankAccountNumber || (!isNaGst(bankAccountNumber) && scopedParties.some((item) => item.bankAccountNumber.trim().toLowerCase() === bankAccountNumber.toLowerCase())),
      ifscCode: !ifscCode
    };
  }

  async function saveStandaloneParty(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentUser) return;
    const forcedType = isAccountsUser ? partyForm.type : currentUser.role === "Sales" ? "Shop" : "Supplier";
    const nextErrors = getPartyIdentityErrors({ ...partyForm, type: forcedType });
    setPartyFormErrors(nextErrors);
    if (nextErrors.name || nextErrors.gstNumber || nextErrors.bankAccountNumber || nextErrors.ifscCode) {
      setError(
        nextErrors.name
          ? `${forcedType} name is required and must be unique.`
          : nextErrors.gstNumber
            ? "GST number is required and must be unique. Use N/A for unregistered parties."
            : nextErrors.bankAccountNumber
              ? "Bank account number is required and must be unique. Use N/A when not available."
              : "IFSC code is required. Use N/A when not available."
      );
      return;
    }
    const created = await createPartyRecord({ ...partyForm, type: forcedType });
    if (created) {
      setPartyForm(emptyPartyCreateForm);
      setPartyFormErrors({ name: false, gstNumber: false, bankAccountNumber: false, ifscCode: false });
    }
  }

  function buildPartyEditDraft(item: Counterparty) {
    return {
      id: item.id,
      type: item.type,
      name: item.name,
      gstNumber: item.gstNumber,
      bankName: item.bankName,
      bankAccountNumber: item.bankAccountNumber,
      ifscCode: item.ifscCode,
      mobileNumber: item.mobileNumber,
      address: item.address,
      city: item.city,
      contactPerson: item.contactPerson,
      allowLaterCollection: Boolean(item.allowLaterCollection),
      allowPartialCollection: Boolean(item.allowPartialCollection),
      allowChequeCollection: Boolean(item.allowChequeCollection),
      collectionTolerance: String(item.collectionTolerance ?? 5)
    };
  }

  function startAccountsPartyUpdate(item: Counterparty) {
    setAccountsPartyPaymentId("");
    setAccountsPartyUpdateId(item.id);
    setPartyEditForm(buildPartyEditDraft(item));
  }

  function openSupplierUpdateFromAnywhere(supplierId: string) {
    const supplier = counterparties.find((item) => item.id === supplierId && item.type === "Supplier");
    if (!supplier) {
      setError("Supplier not found.");
      return;
    }
    setAccountsPartySearch(supplier.name);
    setOpenPartyPanel("");
    startAccountsPartyUpdate(supplier);
    navigateToView("Parties");
  }

  function startAccountsPartyPayment(item: Counterparty, orderId = "", pendingAmount = 0, paymentMode: PaymentMode = "NEFT") {
    setAccountsPartyUpdateId("");
    setAccountsPartyPaymentId(item.id);
    setAccountsPartyPaymentForm({
      partyId: item.id,
      linkedOrderId: orderId,
      amount: pendingAmount > 0 ? String(Number(pendingAmount.toFixed(2))) : "0",
      mode: paymentMode,
      cashTiming: "In Hand",
      referenceNumber: "",
      voucherNumber: "",
      utrNumber: "",
      verificationNote: `Supplier payment recorded by accounts for ${item.name}`,
      operationDate: indiaDateKey()
    });
  }

  async function saveAccountsPartyUpdate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sourceParties = counterparties.filter((item) => item.id !== partyEditForm.id);
    const nextErrors = getPartyIdentityErrors({ ...partyEditForm, type: partyEditForm.type }, sourceParties);
    if (nextErrors.name || nextErrors.gstNumber || nextErrors.bankAccountNumber || nextErrors.ifscCode) {
      setError(
        nextErrors.name
          ? `${partyEditForm.type === "Shop" ? "Customer" : "Supplier"} name is required and must be unique.`
          : nextErrors.gstNumber
            ? `GST number is required and must be unique. Use N/A for unregistered ${partyEditForm.type === "Shop" ? "customers" : "suppliers"}.`
            : nextErrors.bankAccountNumber
              ? "Bank account number is required and must be unique. Use N/A when not available."
              : "IFSC code is required. Use N/A when not available."
      );
      return;
    }
    await patch(`/counterparties/${partyEditForm.id}`, partyEditForm, `${partyEditForm.type === "Shop" ? "Customer" : "Supplier"} updated.`, () => {
      setAccountsPartyUpdateId("");
      setPartyEditForm(emptyPartyEditForm);
    });
  }

  async function saveAccountsPartyPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(accountsPartyPaymentForm.amount || 0);
    if (!accountsPartyPaymentForm.partyId || !accountsPartyPaymentForm.linkedOrderId) {
      setError("Select a pending purchase order first.");
      return;
    }
    if (amount <= 0) {
      setError("Enter a valid payment amount.");
      return;
    }
    const verificationStatus = accountsPartyPaymentForm.utrNumber.trim() ? "Verified" : "Pending";
    const verificationNote = accountsPartyPaymentForm.verificationNote.trim()
      || (verificationStatus === "Verified"
        ? "Supplier payment recorded by accounts."
        : "Supplier payment recorded by accounts. Awaiting UTR / reconciliation.");
    await post("/payments", {
      side: "Purchase",
      linkedOrderId: accountsPartyPaymentForm.linkedOrderId,
      amount,
      mode: accountsPartyPaymentForm.mode,
      cashTiming: accountsPartyPaymentForm.mode === "Cash" ? accountsPartyPaymentForm.cashTiming : undefined,
      referenceNumber: accountsPartyPaymentForm.referenceNumber.trim() || accountsPartyPaymentForm.linkedOrderId,
      voucherNumber: accountsPartyPaymentForm.voucherNumber.trim() || undefined,
      utrNumber: accountsPartyPaymentForm.utrNumber.trim() || undefined,
      verificationStatus,
      verificationNote,
      operationDate: accountsPartyPaymentForm.operationDate || undefined
    }, "Supplier payment recorded.", () => {
      setAccountsPartyPaymentId("");
      setAccountsPartyPaymentForm({
        partyId: "",
        linkedOrderId: "",
        amount: "0",
        mode: "NEFT",
        cashTiming: "In Hand",
        referenceNumber: "",
        voucherNumber: "",
        utrNumber: "",
        verificationNote: "Supplier payment recorded by accounts",
        operationDate: indiaDateKey()
      });
    });
  }

  const normalizedAccountsPartySearch = accountsPartySearch.trim().toLowerCase();
  const partyItems = currentUser.role === "Sales" ? shops : suppliers;
  const partyRoleLabel = currentUser.role === "Sales" ? "Customer" : "Supplier";
  const partyFormGstNa = partyForm.gstNumber.trim().toUpperCase() === "N/A";
  const partyFormBankNa = [partyForm.bankName, partyForm.bankAccountNumber, partyForm.ifscCode].every((value) => value.trim().toUpperCase() === "N/A");
  const partyEditFormGstNa = partyEditForm.gstNumber.trim().toUpperCase() === "N/A";
  const partyEditFormBankNa = [partyEditForm.bankName, partyEditForm.bankAccountNumber, partyEditForm.ifscCode].every((value) => value.trim().toUpperCase() === "N/A");
  const accountsSupplierOrders = suppliers.flatMap((supplier) => groupPurchaseOrders(snapshot.purchaseOrders)
    .filter((group) => group.lines[0]?.supplierId === supplier.id)
    .map((group) => {
      const first = group.lines[0];
      const totalAmount = purchaseOrderPublicTotal(snapshot.purchaseOrders, group.id);
      const ledger = purchaseLedgerByOrder(snapshot, group.id);
      return {
        supplierId: supplier.id,
        orderId: group.id,
        createdAt: first?.createdAt || "",
        paymentMode: (first?.paymentMode || "NEFT") as PaymentMode,
        totalAmount,
        paidAmount: ledger?.paidAmount ?? 0,
        pendingAmount: ledger?.pendingAmount ?? totalAmount,
        workflowStatus: purchaseWorkflowStatus(snapshot, group.id)
      };
    }))
    .filter((item) => item.pendingAmount > 0)
    .sort((left, right) => right.pendingAmount - left.pendingAmount);
  const filteredAccountsParties = counterparties.filter((item) => {
    if (!normalizedAccountsPartySearch) return true;
    const haystack = [
      item.type,
      item.name,
      item.contactPerson,
      item.mobileNumber,
      item.city,
      item.gstNumber,
      item.bankName,
      item.bankAccountNumber,
      item.ifscCode,
      item.address
    ].filter(Boolean).join(" ").toLowerCase();
    return haystack.includes(normalizedAccountsPartySearch);
  });
  const filteredPartyItems = partyItems.filter((item) => {
    if (!normalizedAccountsPartySearch) return true;
    const haystack = [
      item.name,
      item.contactPerson,
      item.mobileNumber,
      item.city,
      item.gstNumber,
      item.bankName,
      item.bankAccountNumber,
      item.ifscCode,
      item.address
    ].filter(Boolean).join(" ").toLowerCase();
    return haystack.includes(normalizedAccountsPartySearch);
  });
  const partiesView = isAdminUser ? (
    <section className="collapse-stack">
      <Panel title="Party Search" eyebrow="Admin view">
        <div className="form-grid">
          <label className="wide-field">Search party<input value={accountsPartySearch} onChange={(e) => setAccountsPartySearch(e.target.value)} placeholder="Type, name, GST, mobile, bank, city" /></label>
        </div>
      </Panel>
      <CollapsiblePanel title="Supplier Master" eyebrow="Admin view" open={openPartyPanel === "supplier-master"} onToggle={() => setOpenPartyPanel((current) => current === "supplier-master" ? "" : "supplier-master")}>
        <PartyVitalsList snapshot={actionSnapshot} parties={filteredAccountsParties.filter((item) => item.type === "Supplier" && (!applyWarehouseScope || purchaseSupplierIds.has(item.id)))} type="Supplier" />
      </CollapsiblePanel>
      <CollapsiblePanel title="Customer Master" eyebrow="Admin view" open={openPartyPanel === "customer-master"} onToggle={() => setOpenPartyPanel((current) => current === "customer-master" ? "" : "customer-master")}>
        <PartyVitalsList snapshot={actionSnapshot} parties={filteredAccountsParties.filter((item) => item.type === "Shop" && (!applyWarehouseScope || salesShopIds.has(item.id)))} type="Shop" />
      </CollapsiblePanel>
    </section>
  ) : isAccountsUser ? (
    <section className="collapse-stack">
      <Panel title="Party Search" eyebrow="Accounts">
        <div className="form-grid">
          <label className="wide-field">Search party<input value={accountsPartySearch} onChange={(e) => setAccountsPartySearch(e.target.value)} placeholder="Type, name, GST, mobile, bank, city" /></label>
        </div>
      </Panel>
      <CollapsiblePanel title="Create Party" eyebrow="Accounts" open={openPartyPanel === "register"} onToggle={() => setOpenPartyPanel((current) => current === "register" ? "" : "register")}>
        <form className="form-grid" onSubmit={saveStandaloneParty}>
          <label>Type<select value={partyForm.type} onChange={(e) => setPartyForm((c) => ({ ...c, type: e.target.value as "Supplier" | "Shop" }))}><option value="Supplier">Supplier / Vendor</option><option value="Shop">Customer / Shop</option></select></label>
          <label className={partyFormErrors.name ? "field-error" : ""}>Name<input value={partyForm.name} onChange={(e) => { setPartyFormErrors((c) => ({ ...c, name: false })); setPartyForm((c) => ({ ...c, name: e.target.value })); }} /></label>
          <label className={partyFormErrors.gstNumber ? "field-error" : ""}>GST<input value={partyForm.gstNumber} onChange={(e) => { setPartyFormErrors((c) => ({ ...c, gstNumber: false })); setPartyForm((c) => ({ ...c, gstNumber: e.target.value })); }} placeholder="GST number or N/A" /></label>
          <label className="checkbox-line"><input type="checkbox" checked={partyFormGstNa} onChange={(e) => { setPartyFormErrors((c) => ({ ...c, gstNumber: false })); setPartyForm((c) => ({ ...c, gstNumber: e.target.checked ? "N/A" : "" })); }} />GST N/A</label>
          <label>Bank name<input value={partyForm.bankName} onChange={(e) => setPartyForm((c) => ({ ...c, bankName: e.target.value }))} placeholder="Bank name or N/A" /></label>
          <label className={partyFormErrors.bankAccountNumber ? "field-error" : ""}>Bank account<input value={partyForm.bankAccountNumber} onChange={(e) => { setPartyFormErrors((c) => ({ ...c, bankAccountNumber: false })); setPartyForm((c) => ({ ...c, bankAccountNumber: e.target.value })); }} placeholder="Account number or N/A" /></label>
          <label className={partyFormErrors.ifscCode ? "field-error" : ""}>IFSC<input value={partyForm.ifscCode} onChange={(e) => { setPartyFormErrors((c) => ({ ...c, ifscCode: false })); setPartyForm((c) => ({ ...c, ifscCode: e.target.value.toUpperCase() })); }} placeholder="IFSC code or N/A" /></label>
          <label className="checkbox-line"><input type="checkbox" checked={partyFormBankNa} onChange={(e) => { setPartyFormErrors((c) => ({ ...c, bankAccountNumber: false, ifscCode: false })); setPartyForm((c) => ({ ...c, bankName: e.target.checked ? "N/A" : "", bankAccountNumber: e.target.checked ? "N/A" : "", ifscCode: e.target.checked ? "N/A" : "" })); }} />Bank details N/A</label>
          <label>Mobile<input value={partyForm.mobileNumber} onChange={(e) => setPartyForm((c) => ({ ...c, mobileNumber: e.target.value }))} /></label>
          <label>Contact<input value={partyForm.contactPerson} onChange={(e) => setPartyForm((c) => ({ ...c, contactPerson: e.target.value }))} /></label>
          <label>City<input value={partyForm.city} onChange={(e) => setPartyForm((c) => ({ ...c, city: e.target.value }))} /></label>
          <label className="wide-field">Address<input value={partyForm.address} onChange={(e) => setPartyForm((c) => ({ ...c, address: e.target.value }))} /></label>
          <button className="primary-button" type="submit">{partyForm.type === "Shop" ? "Save customer" : "Save supplier"}</button>
        </form>
      </CollapsiblePanel>

      <Panel title="Party List" eyebrow="Search, update, pay">
        <div className="stack-list payment-update-list">
          {filteredAccountsParties.length === 0 ? <div className="empty-card">No parties match this search.</div> : <PaginatedList items={filteredAccountsParties} getKey={item=>item.id} renderItem={(item) => {
            const pendingOrders = item.type === "Supplier" ? accountsSupplierOrders.filter((order) => order.supplierId === item.id) : [];
            const totalPending = pendingOrders.reduce((sum, order) => sum + order.pendingAmount, 0);
            const totalPaid = pendingOrders.reduce((sum, order) => sum + order.paidAmount, 0);
            const isUpdating = accountsPartyUpdateId === item.id;
            const isPaying = accountsPartyPaymentId === item.id;
            return <article className="list-card payment-update-card" key={item.id}>
              <div className="payment-update-head">
                <div>
                  <strong>{item.name}</strong>
                  <p>{item.id} | {item.city || "No city"}{item.mobileNumber ? ` | ${item.mobileNumber}` : ""}</p>
                </div>
                <span className={`status-pill ${item.type === "Supplier" && totalPending > 0 ? "status-pending" : "status-completed"}`}>{item.type === "Shop" ? "Customer" : totalPending > 0 ? "Payment pending" : "Settled"}</span>
              </div>
              <div className="payment-meta-grid">
                <div><span className="small-label">Type</span><strong>{item.type === "Shop" ? "Customer / Shop" : "Supplier / Vendor"}</strong></div>
                <div><span className="small-label">GST</span><strong>{item.gstNumber || "N/A"}</strong></div>
                <div><span className="small-label">Bank</span><strong>{item.bankName || "N/A"}</strong></div>
                <div><span className="small-label">Account</span><strong>{item.bankAccountNumber || "N/A"}</strong></div>
                <div><span className="small-label">IFSC</span><strong>{item.ifscCode || "N/A"}</strong></div>
                <div><span className="small-label">Contact</span><strong>{item.contactPerson || "N/A"}</strong></div>
                <div><span className="small-label">Address</span><strong>{item.address || "N/A"}</strong></div>
                {item.type === "Supplier" ? <div><span className="small-label">Pending dues</span><strong>{formatCurrencyInr(totalPending)}</strong></div> : null}
                {item.type === "Supplier" ? <div><span className="small-label">Open PO</span><strong>{String(pendingOrders.length)}</strong></div> : null}
                {item.type === "Supplier" ? <div><span className="small-label">Already paid</span><strong>{formatCurrencyInr(totalPaid)}</strong></div> : null}
              </div>
              <div className="payment-card-actions">
                <button className={isUpdating ? "primary-button" : "ghost-button"} type="button" onClick={() => isUpdating ? setAccountsPartyUpdateId("") : startAccountsPartyUpdate(item)}>{isUpdating ? "Close update" : `Update ${item.type === "Shop" ? "customer" : "supplier"}`}</button>
                {item.type === "Supplier" ? <button className={isPaying ? "primary-button" : "ghost-button"} type="button" onClick={() => isPaying ? setAccountsPartyPaymentId("") : startAccountsPartyPayment(item, pendingOrders[0]?.orderId || "", pendingOrders[0]?.pendingAmount || 0, pendingOrders[0]?.paymentMode || "NEFT")}>{isPaying ? "Close payment" : "Create payment"}</button> : null}
              </div>

              {item.type === "Supplier" && pendingOrders.length > 0 ? <div className="stack-list top-gap">
                {pendingOrders.slice(0, 4).map((order) => (
                  <div className="list-card" key={order.orderId}>
                    <div className="payment-update-head">
                      <div>
                        <strong>{order.orderId}</strong>
                        <p>{formatShortDate(order.createdAt)} | {order.workflowStatus}</p>
                      </div>
                      <button className="ghost-button" type="button" onClick={() => startAccountsPartyPayment(item, order.orderId, order.pendingAmount, order.paymentMode)}>Pay this PO</button>
                    </div>
                    <div className="payment-meta-grid">
                      <div><span className="small-label">Pending</span><strong>{formatCurrencyInr(order.pendingAmount)}</strong></div>
                      <div><span className="small-label">Paid</span><strong>{formatCurrencyInr(order.paidAmount)}</strong></div>
                      <div><span className="small-label">Total</span><strong>{formatCurrencyInr(order.totalAmount)}</strong></div>
                      <div><span className="small-label">Mode</span><strong>{order.paymentMode}</strong></div>
                    </div>
                  </div>
                ))}
              </div> : null}

              {isUpdating ? <form className="form-grid top-gap" onSubmit={saveAccountsPartyUpdate}>
                <label>Type<select value={partyEditForm.type} onChange={(e) => setPartyEditForm((current) => ({ ...current, type: e.target.value as "Supplier" | "Shop" }))}><option value="Supplier">Supplier / Vendor</option><option value="Shop">Customer / Shop</option></select></label>
                <label>Name<input value={partyEditForm.name} onChange={(e) => setPartyEditForm((current) => ({ ...current, name: e.target.value }))} /></label>
                <label>GST<input value={partyEditForm.gstNumber} onChange={(e) => setPartyEditForm((current) => ({ ...current, gstNumber: e.target.value }))} placeholder="GST number or N/A" /></label>
                <label className="checkbox-line"><input type="checkbox" checked={partyEditFormGstNa} onChange={(e) => setPartyEditForm((current) => ({ ...current, gstNumber: e.target.checked ? "N/A" : "" }))} />GST N/A</label>
                <label>Bank name<input value={partyEditForm.bankName} onChange={(e) => setPartyEditForm((current) => ({ ...current, bankName: e.target.value }))} placeholder="Bank name or N/A" /></label>
                <label>Bank account<input value={partyEditForm.bankAccountNumber} onChange={(e) => setPartyEditForm((current) => ({ ...current, bankAccountNumber: e.target.value }))} placeholder="Account number or N/A" /></label>
                <label>IFSC<input value={partyEditForm.ifscCode} onChange={(e) => setPartyEditForm((current) => ({ ...current, ifscCode: e.target.value.toUpperCase() }))} placeholder="IFSC code or N/A" /></label>
                <label className="checkbox-line"><input type="checkbox" checked={partyEditFormBankNa} onChange={(e) => setPartyEditForm((current) => ({ ...current, bankName: e.target.checked ? "N/A" : "", bankAccountNumber: e.target.checked ? "N/A" : "", ifscCode: e.target.checked ? "N/A" : "" }))} />Bank details N/A</label>
                <label>Mobile<input value={partyEditForm.mobileNumber} onChange={(e) => setPartyEditForm((current) => ({ ...current, mobileNumber: e.target.value }))} /></label>
                <label>Contact<input value={partyEditForm.contactPerson} onChange={(e) => setPartyEditForm((current) => ({ ...current, contactPerson: e.target.value }))} /></label>
                <label>City<input value={partyEditForm.city} onChange={(e) => setPartyEditForm((current) => ({ ...current, city: e.target.value }))} /></label>
                <label className="wide-field">Address<input value={partyEditForm.address} onChange={(e) => setPartyEditForm((current) => ({ ...current, address: e.target.value }))} /></label>
                <div className="payment-card-actions wide-field bconnect-form-actions">
                  <button className="primary-button" type="submit">{partyEditForm.type === "Shop" ? "Update customer" : "Update supplier"}</button>
                  <button className="ghost-button" type="button" onClick={() => setAccountsPartyUpdateId("")}>Cancel</button>
                </div>
              </form> : null}

              {item.type === "Supplier" && isPaying ? <form className="form-grid top-gap" onSubmit={saveAccountsPartyPayment}>
                <label>Pending PO<select value={accountsPartyPaymentForm.linkedOrderId} onChange={(e) => {
                  const selectedOrder = pendingOrders.find((order) => order.orderId === e.target.value);
                  setAccountsPartyPaymentForm((current) => ({
                    ...current,
                    linkedOrderId: e.target.value,
                    amount: selectedOrder ? String(Number(selectedOrder.pendingAmount.toFixed(2))) : current.amount,
                    mode: selectedOrder?.paymentMode || current.mode
                  }));
                }}>{[<option key="blank" value="">Select pending PO</option>, ...pendingOrders.map((order) => <option key={order.orderId} value={order.orderId}>{`${order.orderId} | ${formatCurrencyInr(order.pendingAmount)}`}</option>)]}</select></label>
                <label>Amount<input type="number" step="any" value={accountsPartyPaymentForm.amount} onChange={(e) => setAccountsPartyPaymentForm((current) => ({ ...current, amount: e.target.value }))} /></label>
                <label>Mode<select value={accountsPartyPaymentForm.mode} onChange={(e) => setAccountsPartyPaymentForm((current) => ({ ...current, mode: e.target.value as PaymentMode }))}><option>Cash</option><option>UPI</option><option>NEFT</option><option>RTGS</option><option>Cheque</option><option>Card</option></select></label>
                {accountsPartyPaymentForm.mode === "Cash" ? <label>Cash timing<select value={accountsPartyPaymentForm.cashTiming} onChange={(e) => setAccountsPartyPaymentForm((current) => ({ ...current, cashTiming: e.target.value }))}><option>In Hand</option><option>Advance</option><option>On Delivery</option><option>Against Bill</option></select></label> : null}
                <label>Reference<input value={accountsPartyPaymentForm.referenceNumber} onChange={(e) => setAccountsPartyPaymentForm((current) => ({ ...current, referenceNumber: e.target.value }))} placeholder="Ref no. or PO id" /></label>
                <label>Voucher<input value={accountsPartyPaymentForm.voucherNumber} onChange={(e) => setAccountsPartyPaymentForm((current) => ({ ...current, voucherNumber: e.target.value }))} /></label>
                <label>UTR<input value={accountsPartyPaymentForm.utrNumber} onChange={(e) => setAccountsPartyPaymentForm((current) => ({ ...current, utrNumber: e.target.value }))} placeholder="Leave blank if pending" /></label>
                <label>Date<input type="date" value={accountsPartyPaymentForm.operationDate} onChange={(e) => setAccountsPartyPaymentForm((current) => ({ ...current, operationDate: e.target.value }))} /></label>
                <label className="wide-field">Note<input value={accountsPartyPaymentForm.verificationNote} onChange={(e) => setAccountsPartyPaymentForm((current) => ({ ...current, verificationNote: e.target.value }))} /></label>
                <div className="payment-card-actions wide-field bconnect-form-actions">
                  <button className="primary-button" type="submit">Save payment</button>
                  <button className="ghost-button" type="button" onClick={() => setAccountsPartyPaymentId("")}>Cancel</button>
                </div>
              </form> : null}
            </article>;
          }}/>}
        </div>
      </Panel>
    </section>
  ) : (
    <section className="collapse-stack">
      <Panel title={`Search ${partyRoleLabel}`} eyebrow="Quick filter">
        <div className="form-grid">
          <label className="wide-field">Search {partyRoleLabel.toLowerCase()}<input value={accountsPartySearch} onChange={(e) => setAccountsPartySearch(e.target.value)} placeholder={`Type ${partyRoleLabel.toLowerCase()} name, GST, mobile, bank, city`} /></label>
        </div>
      </Panel>
      <CollapsiblePanel title={`Register ${partyRoleLabel}`} eyebrow={currentUser.role === "Sales" ? "Sales only" : "Purchase only"} open={openPartyPanel === "register"} onToggle={() => setOpenPartyPanel((current) => current === "register" ? "" : "register")}>
        <form className="form-grid" onSubmit={saveStandaloneParty}>
          <label>Type<input value={currentUser.role === "Sales" ? "Customer / Shop" : "Supplier / Vendor"} readOnly /></label>
          <label className={partyFormErrors.name ? "field-error" : ""}>Name<input value={partyForm.name} onChange={(e) => { setPartyFormErrors((c) => ({ ...c, name: false })); setPartyForm((c) => ({ ...c, name: e.target.value })); }} /></label>
          <label className={partyFormErrors.gstNumber ? "field-error" : ""}>GST<input value={partyForm.gstNumber} onChange={(e) => { setPartyFormErrors((c) => ({ ...c, gstNumber: false })); setPartyForm((c) => ({ ...c, gstNumber: e.target.value })); }} placeholder="GST number or N/A" /></label>
          <label className="checkbox-line"><input type="checkbox" checked={partyFormGstNa} onChange={(e) => { setPartyFormErrors((c) => ({ ...c, gstNumber: false })); setPartyForm((c) => ({ ...c, gstNumber: e.target.checked ? "N/A" : "" })); }} />GST N/A</label>
          <label>Bank name<input value={partyForm.bankName} onChange={(e) => setPartyForm((c) => ({ ...c, bankName: e.target.value }))} placeholder="Bank name or N/A" /></label>
          <label className={partyFormErrors.bankAccountNumber ? "field-error" : ""}>Bank account<input value={partyForm.bankAccountNumber} onChange={(e) => { setPartyFormErrors((c) => ({ ...c, bankAccountNumber: false })); setPartyForm((c) => ({ ...c, bankAccountNumber: e.target.value })); }} placeholder="Account number or N/A" /></label>
          <label className={partyFormErrors.ifscCode ? "field-error" : ""}>IFSC<input value={partyForm.ifscCode} onChange={(e) => { setPartyFormErrors((c) => ({ ...c, ifscCode: false })); setPartyForm((c) => ({ ...c, ifscCode: e.target.value.toUpperCase() })); }} placeholder="IFSC code or N/A" /></label>
          <label className="checkbox-line"><input type="checkbox" checked={partyFormBankNa} onChange={(e) => { setPartyFormErrors((c) => ({ ...c, bankAccountNumber: false, ifscCode: false })); setPartyForm((c) => ({ ...c, bankName: e.target.checked ? "N/A" : "", bankAccountNumber: e.target.checked ? "N/A" : "", ifscCode: e.target.checked ? "N/A" : "" })); }} />Bank details N/A</label>
          <label>Mobile<input value={partyForm.mobileNumber} onChange={(e) => setPartyForm((c) => ({ ...c, mobileNumber: e.target.value }))} /></label>
          <label>Contact<input value={partyForm.contactPerson} onChange={(e) => setPartyForm((c) => ({ ...c, contactPerson: e.target.value }))} /></label>
          <label>City<input value={partyForm.city} onChange={(e) => setPartyForm((c) => ({ ...c, city: e.target.value }))} /></label>
          <label className="wide-field">Address<input value={partyForm.address} onChange={(e) => setPartyForm((c) => ({ ...c, address: e.target.value }))} /></label>
          <button className="primary-button" type="submit">{currentUser.role === "Sales" ? "Save customer" : "Save supplier"}</button>
        </form>
      </CollapsiblePanel>
      <CollapsiblePanel title={`Update ${partyRoleLabel}`} eyebrow="Edit details" open={openPartyPanel === "update"} onToggle={() => setOpenPartyPanel((current) => current === "update" ? "" : "update")}>
        <form className="form-grid" onSubmit={(e) => { e.preventDefault(); void patch(`/counterparties/${partyEditForm.id}`, partyEditForm, "Party updated.", () => setPartyEditForm(emptyPartyEditForm)); }}>
          <label>Party<select value={partyEditForm.id} onChange={(e) => { const item = filteredPartyItems.find((c) => c.id === e.target.value) || partyItems.find((c) => c.id === e.target.value); setPartyEditForm(item ? { id: item.id, type: item.type, name: item.name, gstNumber: item.gstNumber, bankName: item.bankName, bankAccountNumber: item.bankAccountNumber, ifscCode: item.ifscCode, mobileNumber: item.mobileNumber, address: item.address, city: item.city, contactPerson: item.contactPerson, allowLaterCollection: Boolean(item.allowLaterCollection), allowPartialCollection: Boolean(item.allowPartialCollection), allowChequeCollection: Boolean(item.allowChequeCollection), collectionTolerance: String(item.collectionTolerance ?? 5) } : emptyPartyEditForm); }}>{renderOptions(filteredPartyItems)}</select></label>
          <label>Name<input value={partyEditForm.name} onChange={(e) => setPartyEditForm((c) => ({ ...c, name: e.target.value }))} /></label>
          <label>GST<input value={partyEditForm.gstNumber} onChange={(e) => setPartyEditForm((c) => ({ ...c, gstNumber: e.target.value }))} placeholder="GST number or N/A" /></label>
          <label className="checkbox-line"><input type="checkbox" checked={partyEditFormGstNa} onChange={(e) => setPartyEditForm((c) => ({ ...c, gstNumber: e.target.checked ? "N/A" : "" }))} />GST N/A</label>
          <label>Bank name<input value={partyEditForm.bankName} onChange={(e) => setPartyEditForm((c) => ({ ...c, bankName: e.target.value }))} placeholder="Bank name or N/A" /></label>
          <label>Bank account<input value={partyEditForm.bankAccountNumber} onChange={(e) => setPartyEditForm((c) => ({ ...c, bankAccountNumber: e.target.value }))} placeholder="Account number or N/A" /></label>
          <label>IFSC<input value={partyEditForm.ifscCode} onChange={(e) => setPartyEditForm((c) => ({ ...c, ifscCode: e.target.value.toUpperCase() }))} placeholder="IFSC code or N/A" /></label>
          <label className="checkbox-line"><input type="checkbox" checked={partyEditFormBankNa} onChange={(e) => setPartyEditForm((c) => ({ ...c, bankName: e.target.checked ? "N/A" : "", bankAccountNumber: e.target.checked ? "N/A" : "", ifscCode: e.target.checked ? "N/A" : "" }))} />Bank details N/A</label>
          <label>Mobile<input value={partyEditForm.mobileNumber} onChange={(e) => setPartyEditForm((c) => ({ ...c, mobileNumber: e.target.value }))} /></label>
          <label>Contact<input value={partyEditForm.contactPerson} onChange={(e) => setPartyEditForm((c) => ({ ...c, contactPerson: e.target.value }))} /></label>
          <label>City<input value={partyEditForm.city} onChange={(e) => setPartyEditForm((c) => ({ ...c, city: e.target.value }))} /></label>
          <label className="wide-field">Address<input value={partyEditForm.address} onChange={(e) => setPartyEditForm((c) => ({ ...c, address: e.target.value }))} /></label>
          {partyEditForm.type === "Shop" ? <><label className="checkbox-line"><input type="checkbox" checked={partyEditForm.allowLaterCollection} onChange={(e) => setPartyEditForm((c) => ({ ...c, allowLaterCollection: e.target.checked }))} />Allow collect later</label><label className="checkbox-line"><input type="checkbox" checked={partyEditForm.allowPartialCollection} onChange={(e) => setPartyEditForm((c) => ({ ...c, allowPartialCollection: e.target.checked }))} />Allow partial collection</label><label className="checkbox-line"><input type="checkbox" checked={partyEditForm.allowChequeCollection} onChange={(e) => setPartyEditForm((c) => ({ ...c, allowChequeCollection: e.target.checked }))} />Allow cheque collection</label><label>Collection tolerance<input type="number" min="0" step="0.01" value={partyEditForm.collectionTolerance} onChange={(e) => setPartyEditForm((c) => ({ ...c, collectionTolerance: e.target.value }))} /></label></> : null}
          <button className="primary-button" type="submit">Update</button>
        </form>
      </CollapsiblePanel>
      <CollapsiblePanel title={`${partyRoleLabel} Database`} eyebrow={currentUser.role === "Sales" ? "Sales only" : "Purchase only"} open={openPartyPanel === "database"} onToggle={() => setOpenPartyPanel((current) => current === "database" ? "" : "database")}>
        <PartyVitalsList snapshot={actionSnapshot} parties={filteredPartyItems} type={currentUser.role === "Sales" ? "Shop" : "Supplier"} />
      </CollapsiblePanel>
    </section>
  );

  return (
    <AnaOwnerHome key={currentUser.id} enabled={isDataAnalyst && currentUser.username.toLowerCase()==='ana'} token={sessionToken} logout={()=>void doLogout()}>
    <VersionWorkspace onParties={counterparties=>setSnapshot(s=>s?{...s,counterparties}:s)} key={currentUser.id} onLogout={()=>void doLogout()} user={currentUser} token={sessionToken} busy={loading} snapshot={snapshot}>
    <main className={`${effectiveSimpleMode ? "app-shell simple-shell" : "app-shell"}${isWhatsAppWorkspaceUser ? " whatsapp-admin-app" : ""}${isOperationsHomeUser?" operations-app":""}`}>
      <header className="app-topbar" ref={observeTopbarHeight}>
        <div className="app-topbar-copy">
          <span className="small-label">{isWhatsAppWorkspaceUser ? "AAPOORTI WHOLESALE" : "B CONNECT"}</span>
          <strong>{isWhatsAppWorkspaceUser ? "WhatsApp Control" : displayLabel(activeView, currentUser)}</strong>
        </div>
        <div className="topbar-logo-orb app-topbar-logo">
          <img src={appLogo} alt="Aapoorti" className="topbar-logo-image" />
        </div>
        <div className="hero-side hero-top-actions">
          <HeaderBillScanner module={activeView}/>
          {isSalesTeamManager(currentUser)?<SMApprovalNotifications token={sessionToken} userId={currentUser.id} onAlert={text=>void showSystemNotification('SM approval requested',text,'sm-approvals')} onOpen={item=>{navigateToView(item.type==='Stock'?'StockApprovals':item.type==='Collection visit'?'Payments':item.type==='Sales return'||item.type==='Delivery exception'?'SalesReturns':'SalesStatus');setSMApprovalFocus(item);}}/>:null}
          {activeView!=="Overview"?<button type="button" className="ghost-button topbar-home" onClick={()=>navigateToView("Overview")}>Home</button>:null}
          {!effectiveSimpleMode && !isWhatsAppWorkspaceUser ? <details className="compact-module-menu" onKeyDown={event=>{if(event.key==="Escape"){event.currentTarget.removeAttribute("open"); event.currentTarget.querySelector("summary")?.focus();}}} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null)) event.currentTarget.removeAttribute("open");}}><summary>Modules</summary><nav aria-label="Modules">{safeVisibleViews.filter(view=>view!=="VoiceTrainer").map(view=><button key={view} type="button" aria-current={view===activeView?"page":undefined} onClick={event=>{navigateToView(view); event.currentTarget.closest("details")?.removeAttribute("open");}}>{displayLabel(view,currentUser)}</button>)}</nav></details>:null}
          {(installPrompt || (iosBrowser && !isInstalled)) ? <button className="install-app-button" type="button" onClick={() => void installApp()}>Install App</button> : null}
          {!effectiveSimpleMode && !isWhatsAppWorkspaceUser ? <button className="ghost-button sidebar-toggle" type="button" onClick={() => setSidebarCollapsed((current) => !current)}>
            {sidebarCollapsed ? "Expand Menu" : "Collapse Menu"}
          </button> : null}
          <div className="profile-menu">
            <button className="profile-button" type="button" onClick={() => setProfileOpen((current) => !current)} aria-label="Open profile" aria-expanded={profileOpen}>
              <span className="profile-avatar">{(currentUser.fullName || currentUser.username).slice(0, 1).toUpperCase()}</span>
            </button>
            {profileOpen ? <div className="profile-popover">
              <div className="profile-popover-head">
                <span className="small-label">Profile</span>
                <strong>{currentUser.fullName}</strong>
                <span>{currentUser.username}</span>
              </div>
              <div className="profile-detail-list">
                <div><span className="small-label">Roles</span><strong>{(currentUser.roles && currentUser.roles.length > 0 ? currentUser.roles : [currentUser.role]).join(" / ")}</strong></div>
                <div><span className="small-label">Mobile</span><strong>{currentUser.mobileNumber || "Pending"}</strong></div>
              </div>
              <div className="profile-action-list">
                <Suspense fallback={null}><GuideShareEntry /></Suspense>
                {!forceSimpleMode ? <button className="ghost-button" type="button" onClick={() => { const nextMode = !effectiveSimpleMode; const nextView = getVisibleViewsForMode(currentUser, nextMode)[0]; setSimpleMode(nextMode); if (nextView) navigateToView(nextView); setProfileOpen(false); }}>{effectiveSimpleMode ? "Show Advanced" : "Show Simple"}</button> : null}
                {isAdminUser ? <button className="ghost-button" type="button" aria-current={activeView === "VoiceTrainer" ? "page" : undefined} onClick={() => { navigateToView("VoiceTrainer"); setProfileOpen(false); }}>Voice Training</button> : null}
                <button className="ghost-button" type="button" onClick={() => void doLogout()}>Logout</button>
              </div>
            </div> : null}
          </div>
        </div>
      </header>

      <WorkflowBlockedDialog/>
      {isOffline ? <div className="offline-pill" role="status">Offline mode</div> : null}
      {showIosInstallGuide ? <IosInstallGuide browserName={iosBrowser} onClose={() => setShowIosInstallGuide(false)} /> : null}
      {notificationPromptOpen ? <div className="notification-permission-overlay" role="presentation"><section className="notification-permission-card" role="dialog" aria-modal="true" aria-labelledby="notification-permission-title"><span className="eyebrow">Stay updated</span><h2 id="notification-permission-title">Enable order alerts?</h2><p>New sales, purchase orders and retailer WhatsApp chats will appear as app and desktop notifications.</p><div><button className="primary-button" type="button" onClick={() => void requestAppNotifications()}>Enable notifications</button><button className="ghost-button" type="button" onClick={() => { setNotificationPromptOpen(false); window.localStorage.setItem("aapoorti-notification-prompt-dismissed", "1"); }}>Not now</button></div></section></div> : null}

      {!effectiveSimpleMode && !isWhatsAppWorkspaceUser ? <section className="hero panel hero-compact">
        <div>
          <span className="eyebrow">{(currentUser.roles && currentUser.roles.length > 0 ? currentUser.roles : [currentUser.role]).join(" / ")}</span>
          <h1>B CONNECT</h1>
          <p>{effectiveSimpleMode ? "Simple mode shows only the essential operational steps." : "Advanced mode shows full operations, controls, and audit views."}</p>
        </div>
      </section> : null}


      <section className={effectiveSimpleMode ? "workspace-shell simple-workspace" : `workspace-shell${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
        {!effectiveSimpleMode && !isWhatsAppWorkspaceUser ? <aside className={`sidebar panel${sidebarCollapsed ? " is-collapsed" : ""}`}>
          <div className="sidebar-head"><span className="eyebrow">Role Menu</span><h2>{currentUser.fullName}</h2></div>
          <nav className="side-nav">
            {safeVisibleViews.filter((view) => view !== "VoiceTrainer").map((view) => (
              <button key={view} type="button" title={displayLabel(view, currentUser)} aria-current={view === activeView ? "page" : undefined} className={view === activeView ? "tab-button active" : "tab-button"} onClick={() => navigateToView(view)}>
                <span>{sidebarCollapsed ? <SidebarVectorIcon view={view} /> : displayLabel(view, currentUser)}</span>
              </button>
            ))}
          </nav>
        </aside> : null}
        <BillActionScope target={billFocus&&activeView===billFocus.openedView?billFocus.target:undefined} step={billFocus&&activeView===billFocus.openedView?billFocus.action?.step:undefined} snapshot={actionSnapshot}><div className="content-shell">{billFocus&&activeView===billFocus.openedView&&<BillWorkProgress focus={billFocus} token={sessionToken} revision={JSON.stringify([actionSnapshot.salesOrders,actionSnapshot.purchaseOrders,actionSnapshot.deliveryDockets,actionSnapshot.deliveryTasks,actionSnapshot.payments,actionSnapshot.ledgerEntries])} onAction={openBillAction} onClear={()=>setBillFocus(null)}/>}{isSalesTeamManager(currentUser)&&smApprovalFocus?<div className="payment-card-actions"><span>{smApprovalFocus.type} ? {smApprovalFocus.reference}</span><button className="ghost-button" onClick={()=>setSMApprovalFocus(null)}>Show all requests</button></div>:null}
          {activeView!=="UatTester"&&!isDataAnalyst&&!isWhatsAppWorkspaceUser&&!isGenesisOperator(currentUser)?<UatGuideBanner token={sessionToken} user={currentUser} onOpen={()=>navigateToView("UatTester")}/>:null}
          {activeView==="UatTester"?<UatTester token={sessionToken} user={currentUser} onOpen={navigateToView}/>:null}
          {workflowKind&&workflowId?<WorkflowItem kind={workflowKind} id={workflowId}><p>Opened from WhatsApp. Continue this SO / DCO / case in the matching queue below.</p></WorkflowItem>:null}
          {(currentRoles.some(role=>role==="Sales"||role==="Warehouse Manager")||isFieldReturnUser(currentUser))?<ReturnTransferNotifications key={sessionToken} token={sessionToken}/>:null}
          {isStockControlledSalesAccount(currentUser)&&<StockRequestHome user={currentUser} token={sessionToken} snapshot={actionSnapshot} visible={activeView==='StockApprovals'} onResume={request=>{setSalesUpdateOrderId('');setSalesEditorDirty(false);setStockResume(request);setActiveView('Sales');}}/>}
          {currentRoles.includes('Purchaser')&&activeView==='Overview'&&<StockRequestHome user={currentUser} token={sessionToken} snapshot={actionSnapshot} visible demandOnly summaryOnly onOpenDemand={()=>navigateToView('Demand')} onResume={()=>{}}/>}
          {currentRoles.includes('Purchaser')&&activeView==='Demand'&&<StockRequestHome user={currentUser} token={sessionToken} snapshot={actionSnapshot} visible demandOnly onResume={()=>{}}/>}
          {activeView==="Overview" && !isDataAnalyst && !isOperationsHomeUser?<FeatureCatalogue pendingCounts={homePendingCounts} views={safeVisibleViews} user={currentUser} onOpen={navigateToView}/>:null}
          {isStockControlledSalesAccount(currentUser) && ["SalesStatus","SalesOrders"].includes(activeView)?<SalesControlCenter focusId={smApprovalFocus&&['Amendment','Stock'].includes(smApprovalFocus.type)?smApprovalFocus.id:undefined} user={currentUser} token={sessionToken} snapshot={actionSnapshot} onEdit={id=>void openManagedSalesEditor(id)}/>:null}
          {!isManagedSalesAccount(currentUser) && !isWhatsAppWorkspaceUser && currentRoles.some(role=>["Admin","Sales","Warehouse Manager"].includes(role)) && !isOperationsHomeUser && ["SalesOrders"].includes(activeView) ? <details className="operations-other-tools"><summary>Packing approvals</summary><PackingRegister snapshot={actionSnapshot} sessionToken={sessionToken} /></details> : null}
          {(!isManagedSalesAccount(currentUser)||isSalesTeamManager(currentUser)) && !isWhatsAppWorkspaceUser && currentRoles.some(role=>["Admin","Sales","Delivery","Out Delivery","Warehouse Manager"].includes(role)) && (isOperationsHomeUser?["Delivery","CurrentDelivery"]:["SalesReturns","Delivery","CurrentDelivery"]).includes(activeView) ? <details className="operations-other-tools" open={smApprovalFocus?.type==='Delivery exception'?true:undefined}><summary>Delivery exceptions / approvals</summary><DeliveryExceptionRegister focusId={smApprovalFocus?.type==='Delivery exception'?smApprovalFocus.id:undefined} snapshot={actionSnapshot} sessionToken={sessionToken} currentUser={currentUser} onChanged={()=>void refresh()} /></details> : null}
          {!isWhatsAppWorkspaceUser && currentRoles.includes("Purchaser") && ["Purchases"].includes(activeView) ? <details className="operations-other-tools"><summary>Purchase shortages</summary><ShortageRegister snapshot={actionSnapshot} sessionToken={sessionToken} /></details> : null}
          <Suspense fallback={<div className="panel"><PendingModule/><span className="eyebrow">Loading</span><p>Opening workspace…</p></div>}>
          {currentRoles.includes("Warehouse Manager")&&activeView==="ReturnReceiving"?<details className="operations-other-tools"><summary>Undelivered route returns</summary><DeliveryExceptionRegister focusId={smApprovalFocus?.type==='Delivery exception'?smApprovalFocus.id:undefined} snapshot={actionSnapshot} sessionToken={sessionToken} currentUser={currentUser} onChanged={()=>void refresh()}/></details>:null}
          {((isSalesTeamManager(currentUser)&&activeView==="SalesReturns")||(currentRoles.includes("Warehouse Manager")&&activeView==="ReturnReceiving"))?<ReturnTransfersBoard products={snapshot.products} focusId={smApprovalFocus?.type==='Sales return'?smApprovalFocus.id:undefined} user={currentUser} token={sessionToken} onStockChanged={()=>void refresh()}/>:null}
          {activeView==="Overview"&&isOperationsHomeUser?<><OperationsHome snapshot={actionSnapshot} user={currentUser} token={sessionToken} onOpen={navigateToView}/></>:null}
          {activeView === "Overview" && <BulkProcessHome snapshot={actionSnapshot} user={currentUser} token={sessionToken}
            views={safeVisibleViews} onOpen={navigateToView} onChanged={() => void refresh()} />}
          {activeView === "ErrorLog" && (isAdminUser||isSalesTeamManager(currentUser))?<ErrorLogBook token={sessionToken}/>:null}
          {activeView === 'WorkflowTracker' && isAdminUser?<WorkflowTracker token={sessionToken}/>:null}
          {activeView === "SalesPromotions" && isSalesTeamManager(currentUser)?<SpecialPricesManager snapshot={actionSnapshot} token={sessionToken}/>:null}
          {activeView === "SalesStatus" && isManagedSalesAccount(currentUser)?<SalesStatusPage user={currentUser} token={sessionToken}/>:null}
          {activeView === "SalesAnalytics" && isManagedSalesAccount(currentUser) ? <SalesAnalyticsPage snapshot={actionSnapshot} user={currentUser} token={sessionToken}/> : null}
          {activeView === "GenesisBackup" && isAdminUser ? <GenesisBackup user={currentUser} token={sessionToken} /> : null}
          {!effectiveSimpleMode && activeView === "Overview" && !isManagedSalesAccount(currentUser) && !isOperationsHomeUser ? <section className={isAccountsUser ? "metric-grid metric-collage-grid metric-collage-grid-accounts" : "metric-grid metric-collage-grid"}>
            {topMetricCards.map((card) => (
              <MetricCard
                key={card.label}
                label={card.label}
                value={card.value}
                note={card.note}
                size={card.size}
                tone={card.tone}
                pendingCount={card.pendingCount}
                onOpen={card.onOpen}
              />
            ))}
          </section> : null}

          {activeView === "Overview" && isManagedSalesAccount(currentUser) && !isSalesTeamManager(currentUser)?<div className="personal-home-analytics"><SalesAnalyticsPage snapshot={actionSnapshot} user={currentUser} token={sessionToken} compact/></div>:null}
          {activeView === "Overview" && isManagedSalesAccount(currentUser) ? <SalesTeamDashboard snapshot={actionSnapshot} user={currentUser} onDateRange={range=>void refresh(currentUser,range)}/> : null}
          {activeView === "Overview" && !isManagedSalesAccount(currentUser) && !isOperationsHomeUser ? (isDataAnalyst?<AnalystWorkspace snapshot={actionSnapshot} onLoadRange={async range=>{await refresh(currentUser,range);if(Date.now()<snapshotRetryAfter.current)throw Error("Analysis refresh failed");return true;}}/>:<Overview snapshot={actionSnapshot} currentUser={currentUser} simpleMode={effectiveSimpleMode} onOpen={navigateToView} onDownloadSalesDsr={() => downloadHomeDailySalesReportPdf(snapshot, currentUser)} onUploadProof={async (file) => uploadFile("/payments/upload-proof", "proof", file, "Payment proof uploaded.")} onCreatePurchaseAdvance={(body) => post("/payments/purchase-advance", body, "Purchase advance recorded.")} />) : null}
          {activeView === "Users" ? <TwoCol left={<Panel title="Create User" eyebrow="Admin"><form className="form-grid" onSubmit={(e) => { e.preventDefault(); void post("/users", { ...userForm, role: userForm.roles[0], roles: userForm.roles }, "User created.", () => setUserForm({ username: "", fullName: "", mobileNumber: "", roles: ["Purchaser"], warehouseIds: [], password: "1234" })); }}><label>Username<input value={userForm.username} onChange={(e) => setUserForm((c) => ({ ...c, username: e.target.value }))} /></label><label>Name<input value={userForm.fullName} onChange={(e) => setUserForm((c) => ({ ...c, fullName: e.target.value }))} /></label><label>Mobile<input value={userForm.mobileNumber} onChange={(e) => setUserForm((c) => ({ ...c, mobileNumber: e.target.value }))} /></label><label>Roles<select multiple value={userForm.roles} onChange={(e) => setUserForm((c) => ({ ...c, roles: Array.from(e.target.selectedOptions).map((option) => option.value as UserRole) }))}>{userRoles.map((role) => <option key={role} value={role}>{role}</option>)}</select></label><label>Warehouses<select multiple value={userForm.warehouseIds} onChange={(e) => setUserForm((c) => ({ ...c, warehouseIds: Array.from(e.target.selectedOptions).map((option) => option.value) }))}>{snapshot.warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></label><label>Password<input value={userForm.password} onChange={(e) => setUserForm((c) => ({ ...c, password: e.target.value }))} /></label><button className="primary-button" type="submit">Create user</button></form></Panel>} right={<Panel title="Users" eyebrow="Directory"><DataTable headers={["Username","Name","Roles","Warehouses","Mobile"]} rows={snapshot.users.map((u) => [u.username, u.fullName, (u.roles && u.roles.length > 0 ? u.roles : [u.role]).join(", "), (u.warehouseIds || []).join(", ") || "All", u.mobileNumber])} /></Panel>} /> : null}
          {activeView === "Warehouses" ? <TwoCol left={<Panel title="Create Warehouse" eyebrow="Admin"><form className="form-grid" onSubmit={(e) => { e.preventDefault(); void post("/warehouses", warehouseForm, "Warehouse created.", () => setWarehouseForm({ id: "", name: "", city: "Bhopal", address: "", type: "Warehouse" })); }}><label>Code<input value={warehouseForm.id} onChange={(e) => setWarehouseForm((c) => ({ ...c, id: e.target.value }))} /></label><label>Name<input value={warehouseForm.name} onChange={(e) => setWarehouseForm((c) => ({ ...c, name: e.target.value }))} /></label><label>City<input value={warehouseForm.city} onChange={(e) => setWarehouseForm((c) => ({ ...c, city: e.target.value }))} /></label><label>Type<select value={warehouseForm.type} onChange={(e) => setWarehouseForm((c) => ({ ...c, type: e.target.value as "Warehouse" | "Yard" }))}><option>Warehouse</option><option>Yard</option></select></label><label className="wide-field">Address<input value={warehouseForm.address} onChange={(e) => setWarehouseForm((c) => ({ ...c, address: e.target.value }))} /></label><button className="primary-button" type="submit">Create warehouse</button></form></Panel>} right={<Panel title="Warehouses" eyebrow="Receiving points"><DataTable headers={["Code","Name","City","Type"]} rows={snapshot.warehouses.map((w) => [w.id, w.name, w.city, w.type])} /></Panel>} /> : null}
          {activeView === "Products" ? <ProductAdminView snapshot={actionSnapshot} productForm={productForm} setProductForm={setProductForm} bulkCsv={bulkCsv} setBulkCsv={setBulkCsv} setBulkCsvFile={setBulkCsvFile} onCreate={(body) => post("/products", body, "Product created.")} onUpdate={(sku, body) => patch(`/products/${encodeURIComponent(sku)}`, body, "Product updated.")} onDelete={(sku) => remove(`/products/${encodeURIComponent(sku)}`, "Product deleted.")} onBulkImport={(rows) => post("/products/bulk", { rows }, "CSV products imported.")} onBulkUpload={async () => { if (!bulkCsvFile) { setError("Select a CSV or Excel file first."); return; } const data = await uploadFile("/products/bulk-upload", "csv", bulkCsvFile, "Product file uploaded and imported."); if (data && typeof data === "object" && "products" in data) setSnapshot(data as AppSnapshot); }} /> : null}
          {activeView === "ExcelMaker" ? <StandaloneExcelMaker /> : null}
          {activeView === "GoodsWarrants" ? <GoodsWarrantView snapshot={actionSnapshot} sessionToken={sessionToken} setSnapshot={setSnapshot} setLoading={setLoading} setError={setError} setMessage={setMessage} /> : null}
          {activeView === "Parties" ? partiesView : null}
          {activeView === "Purchase" ? (isAdminUser ? <AnalystPurchaseView visual={isDataAnalyst} snapshot={actionSnapshot} orders={snapshot.purchaseOrders} onLoadDateRange={(range) => void refresh(currentUser, range)} /> : <>
            <PurchaserPurchaseWorkspace
              snapshot={actionSnapshot}
              currentUser={currentUser}
              products={applyWarehouseScope ? snapshot.products.filter((product) => product.allowedWarehouseIds.some((id) => warehouseScope.has(id))) : snapshot.products}
              suppliers={suppliers}
              warehouses={warehousesView}
              paymentMethods={paymentMethods}
              stockSummary={stockSummaryView}
              purchaseOrders={purchaseOrdersView}
              orderForm={purchaseForm}
              setOrderForm={setPurchaseForm}
              searchRequestToken={purchaseCatalogSearchToken}
              onCreateParty={createPartyRecord}
              onUploadProof={(file) => uploadFile("/payments/upload-proof", "proof", file, "Advance proof uploaded.")}
              onSubmit={async (advancePayment, operationDate, lines) => {
                if (!currentUser || !sessionToken) return false;
                setLoading(true);
                setError("");
                setMessage("");
                try {
                  const previousIds = new Set(groupPurchaseOrders(snapshot.purchaseOrders).map((group) => group.id));
                  const { data } = await api.post<AppSnapshot>("/purchase-orders/cart", { ...purchaseForm, lines: lines.map((line) => ({ productSku: line.productSku, quantityOrdered: Number(line.quantity), rate: Number(line.rate), mrp: Number(line.mrp || 0), taxableAmount: Number(line.taxableAmount || 0), gstRate: line.gstRate === "NA" ? 0 : Number(line.gstRate || 0), gstAmount: Number(line.gstAmount || 0), taxMode: line.taxMode === "NA" ? "Exclusive" : line.taxMode, previousRate: Number(line.previousRate || 0) })), cashTiming: purchaseForm.paymentMode === "Cash" ? purchaseForm.cashTiming : undefined, advancePayment, operationDate: operationDate || undefined }, {
                    headers: { authorization: `Bearer ${sessionToken}` }
                  });
                  setSnapshot(data);
                  setMessage("Purchase cart created.");
                  const nextGroups = groupPurchaseOrders(data.purchaseOrders);
                  const created = nextGroups.find((group) => !previousIds.has(group.id)) || nextGroups.sort((left, right) => groupNewestCreatedAt(right.lines) - groupNewestCreatedAt(left.lines))[0];
                  return created ? { orderId: created.id, kind: "purchase" as const } : true;
                } catch (submitError) {
                  setError(axios.isAxiosError(submitError) ? String(submitError.response?.data?.message || submitError.message || "Action failed.") : "Action failed.");
                  return false;
                } finally {
                  setLoading(false);
                }
              }}
              onUpdateCart={(orderId, body) => patch(`/purchase-orders/${encodeURIComponent(orderId)}`, body, "Purchase cart updated.")}
              initialUpdateOrderId={purchaseUpdateOrderId}
              onExitEditor={closePurchaseEditor}
              onEditorDirtyChange={setPurchaseEditorDirty}
            />
          </>) : null}
          {activeView === "Purchases" ? ((isDataAnalyst || isAccountsUser) ? <AnalystPurchaseView visual={isDataAnalyst} snapshot={actionSnapshot} orders={purchaseOrdersView} onLoadDateRange={(range) => void refresh(currentUser, range)} /> : <PurchaserPurchaseSummary bulkCloseToken={sessionToken} snapshot={actionSnapshot} currentUser={currentUser} orders={purchaseOrdersView.filter((order) => isAdminUser || order.purchaserId === currentUser.id || order.purchaserName === currentUser.fullName)} onUpdatePo={(orderId) => { setPurchaseEditorDirty(false); setPurchaseUpdateOrderId(orderId); setActiveView("Purchase"); }} onOpenStatus={(target) => openOrderStatus(target)} onLoadDateRange={(range) => void refresh(currentUser, range)} />) : null}
          {activeView === "PurchaseReturns" ? <ReturnsWorkspace
            side="Purchase"
            snapshot={actionSnapshot}
            currentUser={currentUser}
            parties={suppliers}
            warehouses={warehousesView}
            products={applyWarehouseScope ? snapshot.products.filter((product) => product.allowedWarehouseIds.some((id) => warehouseScope.has(id))) : snapshot.products}
            onUploadProof={(file) => uploadFile("/returns/upload-proof", "returnProof", file, "Return proof uploaded.")}
            onSubmit={(body) => post("/purchase-returns", body, "Purchase return saved.")}
          /> : null}
          {activeView === "Sales" ? (isAdminUser ? <AnalystSalesView visual={isDataAnalyst} snapshot={actionSnapshot} orders={snapshot.salesOrders} onLoadDateRange={(range) => void refresh(currentUser, range)} /> : (salesUpdateOrderId ? <SalesOrderEditor snapshot={actionSnapshot} currentUser={currentUser} initialOrderId={salesUpdateOrderId} onNewOrder={closeSalesEditor} onDirtyChange={setSalesEditorDirty} onUpdateSalesOrder={(id, body) => patch(`/sales-orders/${id}`, body, "Sales order updated.", () => setActiveView("SalesOrders"))} /> : <CatalogOrderView
            approvedStockRequest={stockResume} onApprovalResumed={()=>setStockResume(null)}
            salesControlsToken={isStockControlledSalesAccount(currentUser)?sessionToken:undefined}
            salesControlsUserId={currentUser.id}
            snapshot={actionSnapshot}
            mode="sales"
            title="Salesman Order Booking"
            eyebrow="Customer order booking"
            products={applyWarehouseScope ? snapshot.products.filter((product) => product.allowedWarehouseIds.some((id) => warehouseScope.has(id))) : snapshot.products}
            parties={shops}
            warehouses={warehousesView}
            paymentMethods={paymentMethods}
            stockSummary={stockSummaryView}
            purchaseOrders={purchaseOrdersView}
            orderForm={salesForm}
            setOrderForm={setSalesForm}
            persistKey={workspaceStorageKey(currentUser.id, "sales-catalog")}
            searchRequestToken={salesCatalogSearchToken}
            onCreateParty={createPartyRecord}
            onUpdateParty={updatePartyGstin}
            onUploadProof={(file) => uploadFile("/payments/upload-proof", "proof", file, "Advance proof uploaded.")}
            onSubmit={async (advancePayment, operationDate, lines, options) => {
              if (!currentUser || !sessionToken) return false;
              setLoading(true);
              setError("");
              setMessage("");
              try {
                const previousIds = new Set(groupSalesOrders(snapshot.salesOrders).map((group) => group.id));
                const { data } = await api.post<AppSnapshot>("/sales-orders/cart", { ...salesForm, collectorUsername:options?.collectorUsername, reservationId:options?.reservationId, allowProbationarySale: Boolean(options?.allowProbationarySale), lines: lines.map((line) => ({ productSku: line.productSku, quantity: Number(line.quantity), specialPriceId:line.specialPriceId, rate: Number(line.rate), cdTodRate: Number(line.cdTodRate || 0), cdAmount: Number(line.cdAmount || 0), todAmount: Number(line.todAmount || 0), taxableAmount: Number(line.taxableAmount || 0), gstRate: line.gstRate === "NA" ? 0 : Number(line.gstRate || 0), gstAmount: Number(line.gstAmount || 0), taxMode: line.taxMode === "NA" ? "Exclusive" : line.taxMode, minimumAllowedRate: Number(line.minimumAllowedRate || 0), availableStockAtOrder: Number(line.availableStockAtOrder || 0), priceApprovalRequested: Boolean(line.priceApprovalRequested), stockApprovalRequested: Boolean(line.stockApprovalRequested), note: line.note || salesForm.note })), paymentMode: "Cash", cashTiming: salesForm.cashTiming, deliveryMode: salesForm.deliveryMode || "Delivery", advancePayment, operationDate: operationDate || undefined }, {
                  headers: { authorization: `Bearer ${sessionToken}` }
                });
                setSnapshot(data);
                setMessage("Sales cart created.");
                const nextGroups = groupSalesOrders(data.salesOrders);
                const created = nextGroups.find((group) => !previousIds.has(group.id)) || nextGroups.sort((left, right) => groupNewestCreatedAt(right.lines) - groupNewestCreatedAt(left.lines))[0];
                return created ? { orderId: created.id, kind: "sales" as const } : true;
              } catch (submitError) {
                setError(axios.isAxiosError(submitError) ? String(submitError.response?.data?.message || submitError.message || "Action failed.") : "Action failed.");
                return false;
              } finally {
                setLoading(false);
              }
            }}
            rightPanel={null}
          />)) : null}
          {activeView === "SalesOrders" ? ((isDataAnalyst || isAccountsUser) ? <AnalystSalesView visual={isDataAnalyst} snapshot={actionSnapshot} orders={salesOrdersView} onLoadDateRange={(range) => void refresh(currentUser, range)} /> : <SalesOrderSummary snapshot={actionSnapshot} currentUser={currentUser} orders={salesOrdersView.filter((order) => isAdminUser || isCollectionAgent || isSalesTeamManager(currentUser) || order.salesmanId === currentUser.id || order.salesmanName === currentUser.fullName)} onUpdateSo={(orderId) => {void openManagedSalesEditor(orderId);}} onCreatePayment={(body) => post("/payments", body, "Collection saved for accounts reconciliation.")} onTagCollectionAgent={(orderId, assignedTo) => post("/notes", { entityType: "Sales Order", entityId: orderId, note: `Collection assignment: ${assignedTo}`, visibility: "Operational" }, "Collection agent tagged.")} onLogCollectionNote={(orderId, note) => post("/notes", { entityType: "Sales Order", entityId: orderId, note, visibility: "Operational" }, "Collection override logged.")} onOpenStatus={(target) => openOrderStatus(target)} onLoadDateRange={(range) => void refresh(currentUser, range)} />) : null}
          {activeView === "SalesReturns" && !isSalesTeamManager(currentUser) ? ((isManagedSalesAccount(currentUser)||isFieldReturnUser(currentUser)) && !isSalesTeamManager(currentUser) ? <SalesReturnWorkspace snapshot={actionSnapshot} user={currentUser} token={sessionToken} onSubmit={async body=>{await api.post("/sales-return-transfers",body,{headers:{authorization:"Bearer "+sessionToken}});return true;}}/> : <ReturnsWorkspace
            side="Sales"
            snapshot={actionSnapshot}
            currentUser={currentUser}
            parties={shops}
            warehouses={warehousesView}
            products={applyWarehouseScope ? snapshot.products.filter((product) => product.allowedWarehouseIds.some((id) => warehouseScope.has(id))) : snapshot.products}
            onUploadProof={(file) => uploadFile("/returns/upload-proof", "returnProof", file, "Return proof uploaded.")}
            onSubmit={(body) => post("/sales-returns", body, "Sales return saved.")}
          />) : null}
          {activeView === "WhatsApp" ? (hasWhatsAppPilotAccess
            ? <WhatsAppRetailerHub snapshot={actionSnapshot} currentUser={currentUser} sessionToken={sessionToken} onMessage={setMessage} onError={setError} onSnapshot={setSnapshot} dedicatedWorkspace={isWhatsAppWorkspaceUser} workspace="operations" />
            : <WhatsAppComingSoon />) : null}
          {activeView === "Marketing" ? <WhatsAppRetailerHub snapshot={actionSnapshot} currentUser={currentUser} sessionToken={sessionToken} onMessage={setMessage} onError={setError} onSnapshot={setSnapshot} workspace="marketing" /> : null}
          {activeView === "Payments" ? (
            isOperationsHomeUser&&isFieldReturnUser(currentUser)&&!(billFocus&&activeView===billFocus.openedView)?<CollectionDesk token={sessionToken} user={currentUser} onReturn={()=>setActiveView("SalesReturns")} collectionContent={<RetailerFinance sessionToken={sessionToken} roles={currentRoles} admin={false} collectionOnly onUploadProof={file=>uploadFile("/payments/upload-proof","proof",file,"Payment proof uploaded.")}/>}/>:isSalesTeamManager(currentUser)?<CollectionDesk focusId={smApprovalFocus?.type==='Collection visit'?smApprovalFocus.id:undefined} token={sessionToken} user={currentUser} onReturn={()=>setActiveView("SalesReturns")} collectionTitle="Collections / refunds" collectionContent={<RetailerFinance sessionToken={sessionToken} roles={currentRoles}/>}/>:isAdminUser && !(billFocus&&activeView===billFocus.openedView) ? (
              <Panel title="Payment Details" eyebrow="Admin view"><DataTable headers={["Payment","Side","Order","Mode","Reference","Status"]} rows={snapshot.payments.map((p) => [p.id, p.side, p.linkedOrderId, p.mode, p.referenceNumber || "-", p.verificationStatus])} /></Panel>
            ) : isPurchaserOnly ? (
              <PurchaserPaymentsView
                snapshot={actionSnapshot}
                currentUser={currentUser}
                onUploadProof={async (file) => uploadFile("/payments/upload-proof", "proof", file, "Payment proof uploaded.")}
                onCreatePayment={(body) => post("/payments", body, "Payment submitted to accounts.")}
                onUpdatePayment={(id, body) => patch(`/payments/${id}`, body, "Payment updated.")}
              />
            ) : isSalesOnly ? (
              <SalesPaymentsView
                snapshot={actionSnapshot}
                currentUser={currentUser}
                onUploadProof={async (file) => uploadFile("/payments/upload-proof", "proof", file, "Payment proof uploaded.")}
                onCreatePayment={(body) => post("/payments", body, "Collection submitted to accounts.")}
                onUpdatePayment={(id, body) => patch(`/payments/${id}`, body, "Payment updated.")}
                scope="mine"
              />
            ) : isCollectionAgent ? (
              <SalesPaymentsView
                snapshot={actionSnapshot}
                currentUser={currentUser}
                onUploadProof={async (file) => uploadFile("/payments/upload-proof", "proof", file, "Payment proof uploaded.")}
                onCreatePayment={(body) => post("/payments", body, "Collection submitted to accounts.")}
                onUpdatePayment={(id, body) => patch(`/payments/${id}`, body, "Payment updated.")}
                scope="all"
              />
            ) : (isAccountsUser || currentRoles.includes("Admin")) ? (
              <AccountsPaymentsView
                snapshot={actionSnapshot}
                onUploadProof={async (file) => uploadFile("/payments/upload-proof", "proof", file, "Payment proof uploaded.")}
                onCreatePayment={(body) => post("/payments", body, "Payment recorded.")}
                onCreatePurchaseAdvance={(body) => post("/payments/purchase-advance", body, "Purchase advance recorded.")}
                onCreateDeliveryTask={(body) => post("/delivery-tasks", body, "Cash handover task created.")}
                onVerify={(paymentId, verificationStatus, verificationNote) => post("/payments/verify", { paymentId, verificationStatus, verificationNote }, `Payment ${verificationStatus.toLowerCase()}.`)}
                onOpenSupplierUpdate={openSupplierUpdateFromAnywhere}
              />
            ) : null
          ) : null}
          {activeView === "Receipts" ? (
            isAdminUser && !(billFocus&&activeView===billFocus.openedView) ? (
              <Panel title="Receipt Checks" eyebrow="Admin view"><DataTable headers={["GRC","PO","Warehouse","Received","Pending","Flagged"]} rows={snapshot.receiptChecks.map((item) => [item.grcNumber, item.purchaseOrderId, item.warehouseId, item.receivedQuantity, item.pendingQuantity, item.flagged ? "Yes" : "No"])} /></Panel>
            ) : isAdminUser || isWarehouseOnly || currentRoles.includes("Warehouse Manager") ? (
              <WarehouseOperationsViewV2 onRefreshQueue={async()=>{await refresh();if(Date.now()<snapshotRetryAfter.current)throw Error('Queue could not refresh');}} billFocus={billFocus&&activeView===billFocus.openedView?{id:billFocus.target.orderId,side:billFocus.target.side,step:billFocus.action?.step}:undefined}
                snapshot={actionSnapshot}
                currentUser={currentUser}
                onUploadProof={async (file) => uploadFile("/receipt-checks/upload-proof", "receiptProof", file, "Weighing proof uploaded.")}
                onUploadPaymentProof={async (file) => uploadFile("/payments/upload-proof", "proof", file, "Cash proof uploaded.")}
                onReceive={(body) => post("/receipt-checks", body, "Warehouse receipt saved.")}
                onUpdateTask={(id, body) => patch(`/delivery-tasks/${id}`, body, "Inbound docket received.")}
                onUpdateSalesOrder={(id, body) => patch(`/sales-orders/${id}`, body, "Sales order updated.")}
                onCreateDockets={(body) => post("/delivery-dockets", body, "Outbound dockets created.")}
                onCreateDeliveryTask={(body) => post("/delivery-tasks", body, "Delivery task assigned.")}
                onMergeDeliveryTasks={(body) => post("/delivery-tasks/merge", body, "Outbound deliveries merged.")}
                onCreateConsignment={(body) => post("/delivery-consignments", body, "Consignment created.")}
                canManageDeliveryTagging={isAdminUser}
                screen={billFocus&&activeView===billFocus.openedView&&billFocus.target.side==='Sales'?'out':'in'}
              />
            ) : null
          ) : null}
          {!isOperationsHomeUser && !isManagedSalesAccount(currentUser) && !isWhatsAppWorkspaceUser && currentRoles.some(r=>["Admin","Sales","Accounts","Delivery","Out Delivery","Collection Agent"].includes(r)) && ["Payments"].includes(activeView) ? <details className="operations-other-tools"><summary>Retailer collections / refunds</summary><RetailerFinance sessionToken={sessionToken} roles={currentRoles} admin={currentRoles.includes("Admin")}/></details>:null}
          {activeView === "Ledger" ? (isAccountsUser ? <AccountsLedgerWorkspace snapshot={actionSnapshot} /> : <TwoCol left={<Panel title="Ledger" eyebrow="Accounts visibility"><DataTable headers={["ID","Side","Order","Party","Goods","Paid","Pending"]} rows={snapshot.ledgerEntries.map((l) => [l.id, l.side, l.linkedOrderId, l.partyName, l.goodsValue, l.paidAmount, l.pendingAmount])} /></Panel>} right={<Panel title="Order Financial State" eyebrow="Pending vs settled"><DataTable headers={["Purchase/Sales","ID","Status"]} rows={[...groupPurchaseRows(snapshot.purchaseOrders).map((row) => ["Purchase", row[0], row[6]]), ...groupSalesRows(snapshot.salesOrders).map((row) => ["Sales", row[0], row[6]])]} /></Panel>} />) : null}
          {isDataAnalyst&&['WarehouseAnalysis','CollectionAnalysis','DeliveryAnalysis'].includes(activeView)&&<RoleAnalysis key={activeView} team={activeView==='WarehouseAnalysis'?'Warehouse':activeView==='CollectionAnalysis'?'Collection':'Delivery'} snapshot={actionSnapshot} onRefresh={async range=>{await refresh(currentUser,range);if(Date.now()<snapshotRetryAfter.current)throw Error('Analysis refresh failed');}}/>}
          {activeView === "Stock" ? (isDataAnalyst?<AnalystInventoryView snapshot={actionSnapshot}/>:<StockWorkspace salesOnly={currentRoles.includes("Sales")&&!isSalesTeamManager(currentUser)} snapshot={actionSnapshot} token={sessionToken} onRefresh={()=>refresh()}/>) : null}
          {activeView === "WarehouseDispatch" && currentRoles.includes("Warehouse Manager")?<WarehouseDispatchDesk focusKey={billFocus&&activeView===billFocus.openedView?billFocus.target.orderId+':'+billFocus.action?.step:undefined} snapshot={actionSnapshot} token={sessionToken}><WarehouseOperationsViewV2 onRefreshQueue={async()=>{await refresh();if(Date.now()<snapshotRetryAfter.current)throw Error('Queue could not refresh');}} billFocus={billFocus&&activeView===billFocus.openedView?{id:billFocus.target.orderId,side:billFocus.target.side,step:billFocus.action?.step}:undefined}
                snapshot={actionSnapshot}
                currentUser={currentUser}
                onUploadProof={async (file) => uploadFile("/receipt-checks/upload-proof", "receiptProof", file, "Weighing proof uploaded.")}
                onUploadPaymentProof={async (file) => uploadFile("/payments/upload-proof", "proof", file, "Cash proof uploaded.")}
                onReceive={(body) => post("/receipt-checks", body, "Warehouse receipt saved.")}
                onUpdateTask={(id, body) => patch(`/delivery-tasks/${id}`, body, "Delivery task updated.")}
                onUpdateSalesOrder={(id, body) => patch(`/sales-orders/${id}`, body, "Sales order updated.")}
                onCreateDockets={(body) => post("/delivery-dockets", body, "Outbound dockets created.")}
                onCreateDeliveryTask={(body) => post("/delivery-tasks", body, "Delivery task assigned.")}
                onMergeDeliveryTasks={(body) => post("/delivery-tasks/merge", body, "Outbound deliveries merged.")}
                onCreateConsignment={(body) => post("/delivery-consignments", body, "Consignment created.")}
                canManageDeliveryTagging={true}
                screen="out"
              /></WarehouseDispatchDesk>:null}
          {activeView === "Delivery" || activeView === "CurrentDelivery" || activeView === "NewAssignment" ? (
            isAdminUser && !(billFocus&&activeView===billFocus.openedView) ? (
              <Panel title="Delivery Details" eyebrow="Admin view"><DataTable headers={["ID","Side","Orders","Assigned","Mode","Status"]} rows={snapshot.deliveryTasks.map((d) => [d.id, d.side, d.linkedOrderIds.join(", "), d.assignedTo, d.mode, d.status])} /></Panel>
            ) : isDeliveryOnly ? (
              <DeliveryJobsView
                snapshot={actionSnapshot}
                currentUser={currentUser}
                initialTab={activeView === "NewAssignment" ? "new" : "current"}
                showInternalTabs={true}
                onUploadProof={async (file) => uploadFile("/delivery-tasks/upload-proof", "deliveryProof", file, "Delivery proof uploaded.")}
                onUpdateTask={async (id, body) => { await patch(`/delivery-tasks/${id}`, body, "Delivery task updated."); }}
                onCreatePayment={(body) => post("/payments", body, "Collection recorded.")}
              />
            ) : isDeliveryManager || (isAdminUser&&billFocus?.action?.view==='Delivery') ? (
              deliveryManagerScreen === "home" ? (
                <DeliveryManagerHome
                  snapshot={deliveryManagerSnapshot}
                  warehouses={deliveryManagerWarehouseOptions}
                  warehousePendingCounts={deliveryManagerWarehousePendingCounts}
                  selectedWarehouseId={activeDeliveryManagerWarehouseId}
                  onSelectWarehouse={setDeliveryManagerWarehouseId}
                  onUpdateTask={(id, body) => patch(`/delivery-tasks/${id}`, body, "Delivery task updated.")}
                  onFlagTask={(task, note) => post("/notes", { entityType: "Delivery", entityId: task.id, note, visibility: "Operational" }, "Delivery flag added.")}
                  onOpenReceive={() => setDeliveryManagerScreen("in")}
                  onOpenDispatch={() => setDeliveryManagerScreen("out")}
                />
              ) : (
              <>
                <Panel title="Warehouse" eyebrow="Delivery scope">
                  <div className="segmented-tabs">
                    {deliveryManagerWarehouseOptions.map((warehouse) => (
                      <button key={warehouse.id} className={activeDeliveryManagerWarehouseId === warehouse.id ? "tab-button active" : "tab-button"} type="button" onClick={() => setDeliveryManagerWarehouseId(warehouse.id)}>
                        <LabelWithBadge label={warehouse.name.replace(/\s+(warehouse|yard)$/i, "")} count={deliveryManagerWarehousePendingCounts.get(warehouse.id) || 0} />
                      </button>
                    ))}
                  </div>
                </Panel>
                <WarehouseOperationsViewV2 onRefreshQueue={async()=>{await refresh();if(Date.now()<snapshotRetryAfter.current)throw Error('Queue could not refresh');}} billFocus={billFocus&&activeView===billFocus.openedView?{id:billFocus.target.orderId,side:billFocus.target.side,step:billFocus.action?.step}:undefined}
                  snapshot={deliveryManagerSnapshot}
                  currentUser={currentUser}
                  onUploadProof={async (file) => uploadFile("/receipt-checks/upload-proof", "receiptProof", file, "Weighing proof uploaded.")}
                  onUploadPaymentProof={async (file) => uploadFile("/payments/upload-proof", "proof", file, "Cash proof uploaded.")}
                  onReceive={(body) => post("/receipt-checks", body, "Warehouse receipt saved.")}
                  onUpdateTask={(id, body) => patch(`/delivery-tasks/${id}`, body, "Delivery task updated.")}
                  onUpdateSalesOrder={(id, body) => patch(`/sales-orders/${id}`, body, "Sales order updated.")}
                  onCreateDockets={(body) => post("/delivery-dockets", body, "Outbound dockets created.")}
                  onCreateDeliveryTask={(body) => post("/delivery-tasks", body, "Delivery task assigned.")}
                  onMergeDeliveryTasks={(body) => post("/delivery-tasks/merge", body, "Outbound deliveries merged.")}
                  onCreateConsignment={(body) => post("/delivery-consignments", body, "Consignment created.")}
                  screen={deliveryManagerScreen}
                  canManageDeliveryTagging={true}
                  canManageWarehouseChecks={false}
                />
              </>
              )
            ) : (isWarehouseOnly || currentRoles.includes("Warehouse Manager")) ? (
              <WarehouseOperationsViewV2 onRefreshQueue={async()=>{await refresh();if(Date.now()<snapshotRetryAfter.current)throw Error('Queue could not refresh');}} billFocus={billFocus&&activeView===billFocus.openedView?{id:billFocus.target.orderId,side:billFocus.target.side,step:billFocus.action?.step}:undefined}
                snapshot={actionSnapshot}
                currentUser={currentUser}
                onUploadProof={async (file) => uploadFile("/receipt-checks/upload-proof", "receiptProof", file, "Weight proof uploaded.")}
                onUploadPaymentProof={async (file) => uploadFile("/payments/upload-proof", "proof", file, "Payment proof uploaded.")}
                onReceive={(body) => post("/receipt-checks", body, "Warehouse receipt saved.")}
                onUpdateTask={(id, body) => patch(`/delivery-tasks/${id}`, body, "Delivery task updated.")}
                onUpdateSalesOrder={(id, body) => patch(`/sales-orders/${id}`, body, "Sales bill updated.")}
                onCreateDockets={(body) => post("/delivery-dockets", body, "DCO docket created.")}
                onCreateDeliveryTask={(body) => post("/delivery-tasks", body, "Delivery task assigned.")}
                onMergeDeliveryTasks={(body) => post("/delivery-tasks/merge", body, "Outbound deliveries merged.")}
                onCreateConsignment={(body) => post("/delivery-consignments", body, "DCO created and queued for delivery.")}
                screen="out"
                canManageDeliveryTagging={true}
                canManageWarehouseChecks={true}
              />
            ) : <TwoCol left={<Panel title="Delivery Task" eyebrow="Pickup and drop"><form className="form-grid" onSubmit={(e) => { e.preventDefault(); void post("/delivery-tasks", { ...deliveryForm, freightAmount: Number(deliveryForm.freightAmount || 0), linkedOrderIds: deliveryForm.linkedOrderIdsText.split(",").map((item) => item.trim()).filter(Boolean), linkedOrderId: deliveryForm.linkedOrderIdsText.split(",").map((item) => item.trim()).filter(Boolean)[0] || "" }, "Delivery task created."); }}><label>Side<select value={deliveryForm.side} onChange={(e) => setDeliveryForm((c) => ({ ...c, side: e.target.value as DeliveryTask["side"] }))}><option>Purchase</option><option>Sales</option></select></label><label className="wide-field">Orders<input value={deliveryForm.linkedOrderIdsText} onChange={(e) => setDeliveryForm((c) => ({ ...c, linkedOrderIdsText: e.target.value }))} placeholder="PO-1, SO-2" /></label><label>Mode<select value={deliveryForm.mode} onChange={(e) => setDeliveryForm((c) => ({ ...c, mode: e.target.value as DeliveryTask["mode"] }))}><option>Dealer Delivery</option><option>Self Collection</option><option>Delivery</option></select></label><label>Transport<select value={deliveryForm.transportType} onChange={(e) => setDeliveryForm((c) => ({ ...c, transportType: e.target.value as DeliveryTask["transportType"] }))}><option>Internal</option><option>External</option></select></label><label>Status<select value={deliveryForm.status} onChange={(e) => setDeliveryForm((c) => ({ ...c, status: e.target.value as DeliveryTask["status"] }))}><option>Planned</option><option>Picked</option><option>Handed Over</option><option>Delivered</option></select></label><label>From<input value={deliveryForm.from} onChange={(e) => setDeliveryForm((c) => ({ ...c, from: e.target.value }))} /></label><label>To<input value={deliveryForm.to} onChange={(e) => setDeliveryForm((c) => ({ ...c, to: e.target.value }))} /></label><label>Assigned<input value={deliveryForm.assignedTo} onChange={(e) => setDeliveryForm((c) => ({ ...c, assignedTo: e.target.value }))} placeholder="delivery" /></label><label>Vehicle<input value={deliveryForm.vehicleNumber} onChange={(e) => setDeliveryForm((c) => ({ ...c, vehicleNumber: e.target.value }))} /></label><label>Freight<input type="number" step="any" value={deliveryForm.freightAmount} onChange={(e) => setDeliveryForm((c) => ({ ...c, freightAmount: e.target.value }))} /></label><label>Pickup time<input value={deliveryForm.pickupAt} onChange={(e) => setDeliveryForm((c) => ({ ...c, pickupAt: e.target.value }))} placeholder="2026-04-04 10:30" /></label><label>Drop time<input value={deliveryForm.dropAt} onChange={(e) => setDeliveryForm((c) => ({ ...c, dropAt: e.target.value }))} placeholder="2026-04-04 13:00" /></label><label>Route hint<input value={deliveryForm.routeHint} onChange={(e) => setDeliveryForm((c) => ({ ...c, routeHint: e.target.value }))} /></label><label>Payment action<select value={deliveryForm.paymentAction} onChange={(e) => setDeliveryForm((c) => ({ ...c, paymentAction: e.target.value as DeliveryTask["paymentAction"] }))}><option>None</option><option>Collect Payment</option><option>Deliver Payment</option></select></label><label className="checkbox-line"><input type="checkbox" checked={deliveryForm.cashCollectionRequired} onChange={(e) => setDeliveryForm((c) => ({ ...c, cashCollectionRequired: e.target.checked }))} />Cash collection required</label><button className="primary-button" type="submit">Create task</button></form></Panel>} right={<><Panel title="Update Delivery" eyebrow="Assignment and completion"><form className="form-grid" onSubmit={(e) => { e.preventDefault(); void patch(`/delivery-tasks/${deliveryEditForm.id}`, { linkedOrderIds: deliveryEditForm.linkedOrderIdsText.split(",").map((item) => item.trim()).filter(Boolean), linkedOrderId: deliveryEditForm.linkedOrderIdsText.split(",").map((item) => item.trim()).filter(Boolean)[0] || "", assignedTo: deliveryEditForm.assignedTo, transportType: deliveryEditForm.transportType, vehicleNumber: deliveryEditForm.vehicleNumber, freightAmount: Number(deliveryEditForm.freightAmount || 0), pickupAt: deliveryEditForm.pickupAt, dropAt: deliveryEditForm.dropAt, routeHint: deliveryEditForm.routeHint, paymentAction: deliveryEditForm.paymentAction, cashCollectionRequired: deliveryEditForm.cashCollectionRequired, cashHandoverMarked: deliveryEditForm.cashHandoverMarked, weightProofName: deliveryEditForm.weightProofName, cashProofName: deliveryEditForm.cashProofName, status: deliveryEditForm.status }, "Delivery task updated."); }}><label>Task<select value={deliveryEditForm.id} onChange={(e) => { const item = snapshot.deliveryTasks.find((d) => d.id === e.target.value); setDeliveryEditForm(item ? { id: item.id, linkedOrderIdsText: item.linkedOrderIds.join(", "), assignedTo: item.assignedTo, transportType: item.transportType, vehicleNumber: item.vehicleNumber || "", freightAmount: String(item.freightAmount || 0), pickupAt: item.pickupAt || "", dropAt: item.dropAt || "", routeHint: item.routeHint || "", paymentAction: item.paymentAction, cashCollectionRequired: item.cashCollectionRequired, cashHandoverMarked: item.cashHandoverMarked, weightProofName: item.weightProofName || "", cashProofName: item.cashProofName || "", status: item.status } : { id: "", linkedOrderIdsText: "", assignedTo: "", transportType: "Internal", vehicleNumber: "", freightAmount: "0", pickupAt: "", dropAt: "", routeHint: "", paymentAction: "None", cashCollectionRequired: false, cashHandoverMarked: false, weightProofName: "", cashProofName: "", status: "Planned" }); }}>{snapshot.deliveryTasks.map((d) => <option key={d.id} value={d.id}>{d.id}</option>)}</select></label><label className="wide-field">Orders<input value={deliveryEditForm.linkedOrderIdsText} onChange={(e) => setDeliveryEditForm((c) => ({ ...c, linkedOrderIdsText: e.target.value }))} /></label><label>Assigned<input value={deliveryEditForm.assignedTo} onChange={(e) => setDeliveryEditForm((c) => ({ ...c, assignedTo: e.target.value }))} /></label><label>Transport<select value={deliveryEditForm.transportType} onChange={(e) => setDeliveryEditForm((c) => ({ ...c, transportType: e.target.value as DeliveryTask["transportType"] }))}><option>Internal</option><option>External</option></select></label><label>Vehicle<input value={deliveryEditForm.vehicleNumber} onChange={(e) => setDeliveryEditForm((c) => ({ ...c, vehicleNumber: e.target.value }))} /></label><label>Freight<input type="number" step="any" value={deliveryEditForm.freightAmount} onChange={(e) => setDeliveryEditForm((c) => ({ ...c, freightAmount: e.target.value }))} /></label><label>Pickup time<input value={deliveryEditForm.pickupAt} onChange={(e) => setDeliveryEditForm((c) => ({ ...c, pickupAt: e.target.value }))} /></label><label>Drop time<input value={deliveryEditForm.dropAt} onChange={(e) => setDeliveryEditForm((c) => ({ ...c, dropAt: e.target.value }))} /></label><label>Route hint<input value={deliveryEditForm.routeHint} onChange={(e) => setDeliveryEditForm((c) => ({ ...c, routeHint: e.target.value }))} /></label><label>Payment action<select value={deliveryEditForm.paymentAction} onChange={(e) => setDeliveryEditForm((c) => ({ ...c, paymentAction: e.target.value as DeliveryTask["paymentAction"] }))}><option>None</option><option>Collect Payment</option><option>Deliver Payment</option></select></label><label>Status<select value={deliveryEditForm.status} onChange={(e) => setDeliveryEditForm((c) => ({ ...c, status: e.target.value as DeliveryTask["status"] }))}><option>Planned</option><option>Picked</option><option>Handed Over</option><option>Delivered</option></select></label><label className="checkbox-line"><input type="checkbox" checked={deliveryEditForm.cashCollectionRequired} onChange={(e) => setDeliveryEditForm((c) => ({ ...c, cashCollectionRequired: e.target.checked }))} />Cash collection required</label><label className="checkbox-line"><input type="checkbox" checked={deliveryEditForm.cashHandoverMarked} onChange={(e) => setDeliveryEditForm((c) => ({ ...c, cashHandoverMarked: e.target.checked }))} />Cash handover marked</label><button className="primary-button" type="submit">Update task</button></form></Panel><Panel title="Delivery Tasks" eyebrow="Transport flow"><DataTable headers={["ID","Side","Orders","Mode","Transport","Assigned","Status"]} rows={snapshot.deliveryTasks.map((d) => [d.id, d.side, d.linkedOrderIds.join(", "), d.mode, `${d.transportType}${d.vehicleNumber ? ` / ${d.vehicleNumber}` : ""}${d.freightAmount ? ` / ${d.freightAmount.toFixed(2)}` : ""}`, d.assignedTo, deliveryTaskStatusLabel(d)])} /></Panel></>} />
          ) : null}
          {activeView === "Settings" ? <Panel title="Admin Settings" eyebrow="Payment methods and delivery"><form className="form-grid" onSubmit={(e) => { e.preventDefault(); void post("/settings", snapshot.settings, "Settings updated."); }}>{snapshot.settings.paymentMethods.map((item, index) => <label key={item.code}>{item.code}<div className="settings-line"><input type="checkbox" checked={item.active} onChange={(e) => setSnapshot((current) => current ? ({ ...current, settings: { ...current.settings, paymentMethods: current.settings.paymentMethods.map((method, methodIndex) => methodIndex === index ? { ...method, active: e.target.checked } : method) } }) : current)} />Active<input type="checkbox" checked={item.allowsCashTiming} onChange={(e) => setSnapshot((current) => current ? ({ ...current, settings: { ...current.settings, paymentMethods: current.settings.paymentMethods.map((method, methodIndex) => methodIndex === index ? { ...method, allowsCashTiming: e.target.checked } : method) } }) : current)} />Cash timing</div></label>)}<label>Delivery model<select value={snapshot.settings.deliveryCharge.model} onChange={(e) => setSnapshot((current) => current ? ({ ...current, settings: { ...current.settings, deliveryCharge: { ...current.settings.deliveryCharge, model: e.target.value as "Fixed" | "Per Km" } } }) : current)}><option>Fixed</option><option>Per Km</option></select></label><label>Delivery amount<input type="number" step="any" value={snapshot.settings.deliveryCharge.amount} onChange={(e) => setSnapshot((current) => current ? ({ ...current, settings: { ...current.settings, deliveryCharge: { ...current.settings.deliveryCharge, amount: Number(e.target.value) } } }) : current)} /></label><button className="primary-button" type="submit">Save settings</button></form></Panel> : null}
          {activeView === "VoiceTrainer" ? <VoiceTrainingView sessionToken={sessionToken} onMessage={setMessage} onError={setError} /> : null}
          {activeView === "Notes" ? (isAdminUser ? <Panel title="Notes Feed" eyebrow="Audit trail"><DataTable headers={["Entity","ID","Note","By","Visibility"]} rows={snapshot.notes.map((n) => [n.entityType, n.entityId, n.note, n.createdBy, n.visibility])} /></Panel> : <TwoCol left={<Panel title="Add Note" eyebrow="Authorized viewers"><form className="form-grid" onSubmit={(e) => { e.preventDefault(); void post("/notes", noteForm, "Note added.", () => setNoteForm({ entityType: "Purchase Order", entityId: "", note: "", visibility: "Operational" })); }}><label>Entity<select value={noteForm.entityType} onChange={(e) => setNoteForm((c) => ({ ...c, entityType: e.target.value as NoteRecord["entityType"] }))}><option>Purchase Order</option><option>Receipt</option><option>Sales Order</option><option>Payment</option><option>Delivery</option><option>Inventory</option><option>Party</option></select></label><label>ID<input value={noteForm.entityId} onChange={(e) => setNoteForm((c) => ({ ...c, entityId: e.target.value }))} /></label><label>Visibility<select value={noteForm.visibility} onChange={(e) => setNoteForm((c) => ({ ...c, visibility: e.target.value as NoteRecord["visibility"] }))}><option>Restricted</option><option>Operational</option><option>Management</option></select></label><label className="wide-field">Note<textarea value={noteForm.note} onChange={(e) => setNoteForm((c) => ({ ...c, note: e.target.value }))} /></label><button className="primary-button" type="submit">Add note</button></form></Panel>} right={<Panel title="Notes Feed" eyebrow="Audit trail"><DataTable headers={["Entity","ID","Note","By","Visibility"]} rows={snapshot.notes.map((n) => [n.entityType, n.entityId, n.note, n.createdBy, n.visibility])} /></Panel>} />) : null}
          </Suspense>
        </div></BillActionScope>
      </section>
      {scanOverlayOpen ? createPortal(<div className="bill-scanner-portal"><QrScanOverlay onClose={() => setScanOverlayOpen(false)} onScan={handleQrScan} /></div>,document.body) : null}
      {orderStatusTarget ? createPortal(<div className="bill-scanner-portal"><BillQrOverlay module={scanModule||activeView} target={orderStatusTarget} token={sessionToken} autoOpen={billAutoOpen} onClose={()=>setOrderStatusTarget(null)} onAction={openBillAction}/></div>,document.body) : null}
      {!isWhatsAppWorkspaceUser ? <AssistantPanel
        snapshot={actionSnapshot}
        currentUser={currentUser}
        sessionToken={sessionToken}
        onSnapshot={setSnapshot}
        onMessage={setMessage}
        onError={setError}
      /> : null}
      {isWhatsAppWorkspaceUser ? null : isDeliveryManager ? <nav className={effectiveSimpleMode ? "mobile-tab-bar simple-tab-bar delivery-manager-tab-bar app-dock" : "mobile-tab-bar delivery-manager-tab-bar app-dock"} aria-label="Primary navigation">
        <button type="button" className={activeView === "Delivery" && deliveryManagerScreen === "home" ? "tab-button active" : "tab-button"} onClick={() => { setDeliveryManagerScreen("home"); setActiveView("Delivery"); }}><span className="dock-icon"><SidebarVectorIcon view="Overview" /></span><span className="dock-label">Home</span>{deliveryManagerHomePendingCount > 0 ? <span className="dock-badge">{deliveryManagerHomePendingCount}</span> : null}</button>
        <button type="button" className={activeView === "Delivery" && deliveryManagerScreen === "in" ? "tab-button active" : "tab-button"} onClick={() => { setDeliveryManagerScreen("in"); setActiveView("Delivery"); }}><span className="dock-icon"><SidebarVectorIcon view="Purchase" /></span><span className="dock-label">Inbound</span>{deliveryManagerInboundPendingCount > 0 ? <span className="dock-badge">{deliveryManagerInboundPendingCount}</span> : null}</button>
        <button type="button" className={activeView === "Delivery" && deliveryManagerScreen === "out" ? "tab-button active" : "tab-button"} onClick={() => { setDeliveryManagerScreen("out"); setActiveView("Delivery"); }}><span className="dock-icon"><SidebarVectorIcon view="Sales" /></span><span className="dock-label">Dispatch</span>{deliveryManagerDispatchPendingCount > 0 ? <span className="dock-badge">{deliveryManagerDispatchPendingCount}</span> : null}</button>
      </nav> : <nav className={`${effectiveSimpleMode ? "mobile-tab-bar simple-tab-bar app-dock" : "mobile-tab-bar app-dock"}${bottomNavViews.length > 3 ? " four-tab-bar" : ""}`} aria-label="Primary navigation" style={{"--dock-columns":bottomNavViews.length} as React.CSSProperties}>{bottomNavViews.map((view) => {
        const count = view === "Purchase" || view === "Purchases"
          ? purchaserOrderCount
          : view === "Sales" || view === "SalesOrders"
            ? salesOrderCount
            : view === "WhatsApp"
              ? whatsappPendingOrderCount
              : 0;
        const isFloatingPoSoButton = (currentRoles.includes("Purchaser") && view === "Purchase") || (currentRoles.includes("Sales") && view === "Sales");
        return <button key={view} type="button" className={`${view === activeView ? "tab-button active" : "tab-button"}${currentRoles.includes("Purchaser") && view === "Purchase" ? " purchaser-po-tab" : ""}${currentRoles.includes("Sales") && view === "Sales" ? " purchaser-po-tab" : ""}${view === "WhatsApp" ? " whatsapp-business-tab" : ""}`} onClick={() => navigateToView(view)} aria-label={view === "WhatsApp" ? "WhatsApp Business" : undefined} aria-current={view === activeView ? "page" : undefined}>
          <span className="dock-icon"><SidebarVectorIcon view={view} /></span>
          <span className="dock-label">{view === "WhatsApp" ? "WhatsApp" : displayLabel(view, currentUser)}</span>
          {count > 0 && !isFloatingPoSoButton ? <span className="dock-badge">{count > 99 ? "99+" : count}</span> : null}
        </button>;
      })}</nav>}
    </main>
    </VersionWorkspace>
    </AnaOwnerHome>
  );
}

export default App;
import {WorkflowTracker} from './features/admin/WorkflowTracker';
