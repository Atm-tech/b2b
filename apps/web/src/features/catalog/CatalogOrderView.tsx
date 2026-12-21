import {useBusyAction} from '../../app/pending';
import type {StockBookingContext,StockBookingResume} from '../sales/stockRequestTypes';
import {StockApprovalDialog,type StockApprovalLine} from '../sales/StockApprovalDialog';
import {PaginatedList} from '../../components/PaginatedList';
import {currentDevicePosition} from "../../app/nativeRuntime";
import type { SpecialPrice } from "../sales/SpecialPricesManager";
import { useSalesReservation } from "../sales/useSalesReservation";
import { api } from "../../app/shared";
import { notify } from "../../app/feedback";
import type {
AppSnapshot,
Counterparty,
PaymentMode
} from "@aapoorti-b2b/domain";
import { useEffect,useMemo,useRef,useState } from "react";
import { createPortal } from "react-dom";
import { productCategoryLabel,renderOptions,renderWarehouseOptions } from "../../app/formOptions";
import { SidebarVectorIcon } from "../../components/navigation";
import { Panel,TwoCol } from "../../components/ui";
import { buildCatalogDisplayProducts,catalogSearchScore,catalogCardTitle,CatalogDisplayProduct,normalizeCatalogFamilyLabel,normalizeStaplesWeightLabel,productDisplayLabel,productUnitWeightKg } from "./catalogUtils";

import {
API_BASE,
buildPurchaseInvoicePdf,
buildSalesInvoicePdf,
calculateTaxPreview,
downloadBlobFile,
downloadPurchaseInvoicePdf,
downloadSalesInvoicePdf,
groupPurchaseOrders,
groupSalesOrders,
GstRateInput,
preferredWarehouseId,
printPurchaseInvoice,
printSalesInvoice,
readStoredJson,
safePdfFileName,
shareInvoicePdfFile,
sharePurchaseInvoicePdf,
shareSalesInvoicePdf,
TaxModeInput,
writeStoredJson
} from "../../app/shared";

export type CatalogOrderViewProps = {
  approvedStockRequest?:StockBookingResume|null;
  onApprovalResumed?:()=>void;
  onHoldCart?:(party:string)=>void;
  draftState?:Record<string,unknown>;
  onDraftChange?:(draft:Record<string,unknown>)=>void;
  stockWorkspace?:{specialPrices?:SpecialPrice[];requests:{id?:string;variantId:string;requestedTotal:number;status:string;urgentAt?:string}[];request:(sku:string,quantity:number,resendRequestId?:string)=>Promise<void>;cancelRequest?:(requestId:string)=>Promise<void>;onDiscard:()=>Promise<void>};
  orderDocumentOnly?:boolean;
  collectionToken?:string;
  salesControlsToken?:string;
  salesControlsUserId?:number;
  snapshot: AppSnapshot;
  mode: "purchase" | "sales";
  title: string;
  eyebrow: string;
  deferDeliveryCollection?: boolean;
  persistKey?: string;
  searchRequestToken?: number;
  products: AppSnapshot["products"];
  parties: Counterparty[];
  warehouses: AppSnapshot["warehouses"];
  paymentMethods: AppSnapshot["settings"]["paymentMethods"];
  stockSummary: AppSnapshot["stockSummary"];
  purchaseOrders?: AppSnapshot["purchaseOrders"];
  orderForm: any;
  setOrderForm: React.Dispatch<React.SetStateAction<any>>;
  onCreateParty: (body: Omit<Counterparty, "id" | "createdBy" | "createdAt">) => Promise<Counterparty | null>;
  onUpdateParty?: (party: Counterparty, gstNumber: string) => Promise<Counterparty | null>;
  onUploadProof: (file: File) => Promise<unknown>;
  onSubmit: (advancePayment: { amount: number; mode: PaymentMode; cashTiming?: string; referenceNumber?: string; voucherNumber?: string; utrNumber?: string; proofName?: string; verificationNote?: string } | undefined, operationDate: string | undefined, lines: CartLine[], options?: { allowProbationarySale?: boolean;reservationId?:string;collectorUsername?:string }) => Promise<boolean | { orderId: string; kind: "purchase" | "sales" } | void> | boolean | { orderId: string; kind: "purchase" | "sales" } | void;
  rightPanel: React.ReactNode;
};

export type CartLine = {
  productSku: string;
  specialPriceId?:string;
  quantity: string;
  rate: string;
  mrp?: string;
  cdTodRate?: string;
  cdAmount?: string;
  todAmount?: string;
  previousRate: string;
  taxableAmount: string;
  gstRate: GstRateInput;
  gstAmount: string;
  taxMode: TaxModeInput;
  priceApprovalRequested?: boolean;
  minimumAllowedRate?: string;
  stockApprovalRequested?: boolean;
  availableStockAtOrder?: string;
  note?: string;
};

export function CatalogOrderView(props: CatalogOrderViewProps) {
  const isPurchase = props.mode === "purchase";
  const { snapshot, mode, title, eyebrow, persistKey, searchRequestToken = 0, products, parties, warehouses, paymentMethods, stockSummary, purchaseOrders = [], orderForm: rawForm, setOrderForm, onCreateParty, onUpdateParty, onUploadProof, onSubmit, rightPanel } = props;
  const orderForm = isPurchase ? rawForm : { ...rawForm, deliveryMode: rawForm.deliveryMode || "Delivery" };
  const emptyDraft = {
    collectorUsername:"",
    wantedQuantities:{} as Record<string,string>,
    partySearch: "",
    activeDivision: "",
    activeDepartment: "",
    activeSection: "",
    flowStep: (mode === "sales" ? "landing" : "catalog") as "landing" | "existing" | "new" | "catalog",
    cartOpen: false,
    cartStep: "cart" as "cart" | "payment" | "summary",
    billTaxOverride: { enabled: false, gstRate: "0" as GstRateInput, taxMode: "Exclusive" as TaxModeInput },
    cartErrors: {} as Record<string, boolean>,
    cartLines: [] as CartLine[],
    partyDraft: { name: "", gstNumber: "", bankName: "", bankAccountNumber: "", ifscCode: "", mobileNumber: "", address: "", city: "Bhopal", contactPerson: "" },
    advancePayment: { enabled: false, amount: "", mode: "" as PaymentMode | "", cashTiming: "In Hand", referenceNumber: "", voucherNumber: "", utrNumber: "", proofName: "" },
    checkoutDate: "",
    partyDraftErrors: { name: false, gstNumber: false, bankAccountNumber: false, ifscCode: false }
  };
  const persisted = props.draftState?{...emptyDraft,...props.draftState} as typeof emptyDraft:persistKey?readStoredJson(persistKey,emptyDraft):null;
  const [stockApprovalContext,setStockApprovalContext]=useState<StockBookingContext|undefined>();
  const restoredApproval=useRef('');
  const [stockApprovalDraft,setStockApprovalDraft]=useState<StockApprovalLine[]|null>(null);
  const [newCatalogPage,setNewCatalogPage]=useState(1);
  const [wantedQuantities,setWantedQuantities]=useState<Record<string,string>>(persisted?.wantedQuantities||{});
  const [search, setSearch] = useState("");
  const [partySearch, setPartySearch] = useState(persisted?.partySearch || "");
  const [categoryBrowse,setCategoryBrowse]=useState(true);
  const [activeDivision, setActiveDivision] = useState(persisted?.activeDivision || "");
  const [activeDepartment, setActiveDepartment] = useState(persisted?.activeDepartment || "");
  const [activeSection, setActiveSection] = useState(persisted?.activeSection || "");
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [suggestionOpen, setSuggestionOpen] = useState(false);
  const [quickStart,setQuickStart]=useState(0);
  const quickRowHeight=80;
  useEffect(()=>setQuickStart(0),[search,suggestionOpen]);
  const [partySuggestionOpen, setPartySuggestionOpen] = useState(false);
  const [searchSheetOpen, setSearchSheetOpen] = useState(false);
  const [catalogSort, setCatalogSort] = useState<"relevance" | "brand" | "price-asc" | "price-desc" | "margin-desc" | "margin-asc">("relevance");
  const [catalogScope, setCatalogScope] = useState<"all" | "seasonal" | "offers" | "special">("all");
  const [brandFilter, setBrandFilter] = useState("");
  const [flowStep, setFlowStep] = useState<"landing" | "existing" | "new" | "catalog">(persisted?.flowStep || (mode === "sales" ? "landing" : "catalog"));
  const [cartOpen, setCartOpen] = useState(Boolean(persisted?.cartOpen));
  const [cartStep, setCartStep] = useState<"cart" | "payment" | "summary">(persisted?.cartStep || "cart");
  const [billTaxOverride, setBillTaxOverride] = useState<{ enabled: boolean; gstRate: GstRateInput; taxMode: TaxModeInput }>(persisted?.billTaxOverride || { enabled: false, gstRate: "0", taxMode: "Exclusive" });
  const [cartErrors, setCartErrors] = useState<Record<string, boolean>>(persisted?.cartErrors || {});
  const [cartLines, setCartLines] = useState<CartLine[]>(persisted?.cartLines || []);
  const reservation=useSalesReservation(props.salesControlsToken,persistKey||"sales-cart",orderForm.warehouseId||"",cartLines);
  const availabilityIndex=useMemo(()=>{const byWarehouse=new Map<string,number>(),total=new Map<string,number>(),forCart=new Map<string,number>(),cartTotal=new Map<string,number>();const rows=props.salesControlsToken&&reservation.availability.length?reservation.availability.map(r=>({...r,quantity:r.available,cart:r.availableForCart})):stockSummary.map(r=>({warehouseId:r.warehouseId,productSku:r.productSku,quantity:r.availableQuantity,cart:r.availableQuantity}));for(const r of rows){const key=r.warehouseId+'|'+r.productSku;byWarehouse.set(key,r.quantity);forCart.set(key,r.cart);cartTotal.set(r.productSku,(cartTotal.get(r.productSku)||0)+r.cart);total.set(r.productSku,(total.get(r.productSku)||0)+r.quantity);}return {byWarehouse,total,forCart,cartTotal};},[props.salesControlsToken,reservation.availability,stockSummary]);
  const latestSales=useMemo(()=>{const map=new Map<string,AppSnapshot['salesOrders'][number]>();for(const order of snapshot.salesOrders){if(order.status==='Cancelled')continue;const old=map.get(order.productSku);if(!old||Date.parse(order.createdAt)>Date.parse(old.createdAt))map.set(order.productSku,order);}return map;},[snapshot.salesOrders]);
  const latestPurchases=useMemo(()=>{const map=new Map<string,AppSnapshot['purchaseOrders'][number]>();for(const order of purchaseOrders){const old=map.get(order.productSku);if(!old||Date.parse(order.createdAt)>Date.parse(old.createdAt))map.set(order.productSku,order);}return map;},[purchaseOrders]);
  const matchScores=useMemo(()=>new Map(products.map(product=>[product.sku,catalogSearchScore(product,search)])),[products,search]);

  const [specialPrices,setSpecialPrices]=useState<SpecialPrice[]>([]);
  useEffect(()=>{if(!props.salesControlsToken)return;let active=true;const load=async()=>{try{const {data}=await api.get<SpecialPrice[]>("/sales-controls/special-prices",{headers:{authorization:"Bearer "+props.salesControlsToken}});if(active)setSpecialPrices(data.filter(offer=>!offer.targetIds.length||offer.targetIds.includes(props.salesControlsUserId||0)));}catch{/* Existing catalogue stays usable; checkout validates any saved promotion. */}};void load();const timer=setInterval(()=>{if(document.visibilityState==='visible')void load();},15000);return()=>{active=false;clearInterval(timer);};},[props.salesControlsToken]);
  useEffect(()=>{if(props.stockWorkspace?.specialPrices)setSpecialPrices(props.stockWorkspace.specialPrices);},[props.stockWorkspace?.specialPrices]);
  function specialPrice(sku:string){return specialPrices.find(offer=>offer.productSku===sku&&offer.active&&Date.parse(offer.expiresAt)>Date.now());}
  const [catalogVariantSelection, setCatalogVariantSelection] = useState<Record<string, string>>({});
  const deferCollector=props.deferDeliveryCollection&&orderForm.deliveryMode!=='Self Collection';
  const [collectorUsername,setCollectorUsername]=useState(persisted?.collectorUsername||'');
  const [collectionPeople,setCollectionPeople]=useState<{id:number;username:string;fullName:string}[]>(()=>snapshot.users.filter(u=>u.active&&[u.role,...(u.roles||[])].some(r=>['Collection Agent','Delivery','Out Delivery'].includes(r))));
  const collectionToken=props.collectionToken||props.salesControlsToken;
  useEffect(()=>{if(mode!=='sales'||!collectionToken)return;let active=true;void api.get<{staff:{id:number;username:string;fullName:string}[]}>('/collection-desk/staff',{headers:{authorization:'Bearer '+collectionToken}}).then(({data})=>{if(active)setCollectionPeople(data.staff);}).catch(()=>{if(active)notify('Unable to load collection people. Refresh before booking.','error');});return()=>{active=false;};},[mode,collectionToken]);
  const [cartAction,setCartAction]=useState("");
  const [submittingCart, setSubmittingCart] = useState(false);
  const [ratePopup, setRatePopup] = useState<{
    product: AppSnapshot["products"][number];
    specialPriceId?:string;
    quantity: string;
    rate: string;
    mrp: string;
    cdTodRate: string;
    lastRate: number;
    gstRate: GstRateInput;
    taxMode: TaxModeInput;
    confirmHighRate: boolean;
  } | null>(null);
  const [partyDraft, setPartyDraft] = useState(persisted?.partyDraft || { name: "", gstNumber: "", bankName: "", bankAccountNumber: "", ifscCode: "", mobileNumber: "", address: "", city: "Bhopal", contactPerson: "" });
  const [advancePayment, setAdvancePayment] = useState(persisted?.advancePayment || { enabled: false, amount: "", mode: "" as PaymentMode | "", cashTiming: "In Hand", referenceNumber: "", voucherNumber: "", utrNumber: "", proofName: "" });
  const [advanceUploading, setAdvanceUploading] = useState(false);
  const [checkoutDate, setCheckoutDate] = useState(persisted?.checkoutDate || "");
  const [partyDraftErrors, setPartyDraftErrors] = useState(persisted?.partyDraftErrors || { name: false, gstNumber: false, bankAccountNumber: false, ifscCode: false });
  const [b2bGstEntry, setB2bGstEntry] = useState("");
  const catalogSearchInputRef = useRef<HTMLInputElement | null>(null);
  const flowCardRef = useRef<HTMLDivElement | null>(null);
  const ratePopupSheetRef = useRef<HTMLDivElement | null>(null);
  const checkoutSheetRef = useRef<HTMLDivElement | null>(null);
  const [completedOrder, setCompletedOrder] = useState<{ orderId: string; kind: "purchase" | "sales" } | null>(null);
  const [completedOrderBillAsset, setCompletedOrderBillAsset] = useState<{ orderId: string; kind: "purchase" | "sales"; fileName: string; blob: Blob } | null>(null);
  const completedOrderDownloadRef = useRef<string>("");

  const partyType = isPurchase ? "Supplier" : "Shop";
  const partyLabel = isPurchase ? "supplier / vendor" : "customer / shop";
  const partyDraftGstNa = partyDraft.gstNumber.trim().toUpperCase() === "N/A";
  const partyDraftBankNa = [partyDraft.bankName, partyDraft.bankAccountNumber, partyDraft.ifscCode].every((value) => value.trim().toUpperCase() === "N/A");
  const billingType = String(orderForm.billingType || "") as "" | "B2B" | "B2C";

  function hasValidGstin(value?: string) {
    return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test((value || "").trim());
  }
  const divisions = Array.from(new Set(products.map((item) => productCategoryLabel(item)).filter(Boolean)));
  const brands = Array.from(new Set(products.map((item) => item.brand?.trim()).filter((item): item is string => Boolean(item)))).sort((left, right) => left.localeCompare(right, "en-IN"));
  const normalizedSearch = search.trim().toLowerCase();
  useEffect(()=>{if(activeDivision&&!divisions.includes(activeDivision)){setActiveDivision('');setActiveDepartment('');setActiveSection('');setCategoryBrowse(false);}},[products,activeDivision]);
  const showingCategoryLanding = categoryBrowse && activeDivision === "" && normalizedSearch === "" && catalogScope!=="special";
  const stockAlternative=ratePopup&&!isPurchase&&getLineAvailableStock(ratePopup.product.sku,orderForm.warehouseId||'')<=0?products.filter(p=>p.sku!==ratePopup.product.sku&&p.barcode&&Number(p.mrp)>0&&(!Number(ratePopup.product.mrp)||Number(p.mrp)===Number(ratePopup.product.mrp))&&normalizeCatalogFamilyLabel(p)===normalizeCatalogFamilyLabel(ratePopup.product)&&normalizeStaplesWeightLabel(p)===normalizeStaplesWeightLabel(ratePopup.product)&&getLineAvailableStock(p.sku,orderForm.warehouseId||'')>0).sort((a,b)=>getLineAvailableStock(b.sku,orderForm.warehouseId||'')-getLineAvailableStock(a.sku,orderForm.warehouseId||''))[0]:undefined;

  useEffect(() => {
    if (!persistKey&&!props.onDraftChange) return;
    const draft = {
      collectorUsername,
      wantedQuantities,
      partySearch,
      activeDivision,
      activeDepartment,
      activeSection,
      flowStep,
      cartOpen,
      cartStep,
      billTaxOverride,
      cartErrors,
      cartLines,
      partyDraft,
      advancePayment,
      checkoutDate,
      partyDraftErrors
    };
    if(persistKey)writeStoredJson(persistKey,draft);
    props.onDraftChange?.(draft);
  }, [persistKey, collectorUsername, wantedQuantities, partySearch, activeDivision, activeDepartment, activeSection, flowStep, cartOpen, cartStep, billTaxOverride, cartErrors, cartLines, partyDraft, advancePayment, checkoutDate, partyDraftErrors]);
  useEffect(()=>{if(!props.stockWorkspace)return;setCartLines(lines=>{let changed=false;const next=lines.map(line=>{const request=props.stockWorkspace!.requests.find(r=>r.variantId===line.productSku&&r.status==='Approved');if(!request||Number(line.quantity)===request.requestedTotal)return line;changed=true;const quantity=String(request.requestedTotal),totals=calculateLineTotals(quantity,line.rate,line.gstRate,line.taxMode),discount=calculateCdTodBreakdown(quantity,line.rate,line.cdTodRate||line.rate);return {...line,quantity,...totals,...discount};});return changed?next:lines;});},[props.stockWorkspace?.requests]);
  useEffect(() => {
    if (!searchRequestToken) return;
    setFlowStep("catalog");
    setSuggestionOpen(false);
    setSearchSheetOpen(true);
  }, [searchRequestToken]);
  useEffect(() => {
    if (!searchSheetOpen) return;
    const timeout = window.setTimeout(() => catalogSearchInputRef.current?.focus(), 80);
    return () => window.clearTimeout(timeout);
  }, [searchSheetOpen]);
  function productMatchScore(product:AppSnapshot['products'][number],query:string){return query===search?matchScores.get(product.sku)||0:catalogSearchScore(product,query);}
  function productPurchasePrice(product: AppSnapshot["products"][number]) {
    return getLastPurchaseRate(product);
  }

  function latestProductSale(product:AppSnapshot['products'][number]){return latestSales.get(product.sku);}

  function productSalePrice(product: AppSnapshot["products"][number]) {
    const special=specialPrice(product.sku);if(special&&!isPurchase)return special.specialRate;
    if(props.stockWorkspace)return product.rsp??productPurchasePrice(product);
    const latestSale = latestProductSale(product)?.rate;
    return product.offerPrice && product.offerPrice > 0
      ? product.offerPrice
      : latestSale || product.mrp || product.rsp || productPurchasePrice(product);
  }

  function productCdTodPrice(product: AppSnapshot["products"][number]) {
    const special=specialPrice(product.sku);if(special&&!isPurchase)return special.specialRate;
    const latestSale = latestProductSale(product);
    return Number(latestSale?.cdTodRate || latestSale?.rate || productSalePrice(product) || 0);
  }

  function mrpDiscountPercent(product: AppSnapshot["products"][number], rate = productCdTodPrice(product)) {
    const mrp = Number(product.mrp || 0);
    return mrp > 0 && rate > 0 ? Math.max(0, ((mrp - rate) / mrp) * 100) : null;
  }

  function productMargin(product: AppSnapshot["products"][number]) {
    return productSalePrice(product) - productPurchasePrice(product);
  }

  function matchesCatalogControls(product: AppSnapshot["products"][number]) {
    const matchesBrand = brandFilter === "" || product.brand === brandFilter;
    const matchesScope = catalogScope === "all"
      || (catalogScope === "special" && Boolean(specialPrice(product.sku)))
      || (catalogScope === "seasonal" && Boolean(product.isSeasonal))
      || (catalogScope === "offers" && Boolean(product.offerLabel || (product.offerPrice && product.offerPrice > 0)));
    return matchesBrand && matchesScope;
  }

  function sortProducts(left: AppSnapshot["products"][number], right: AppSnapshot["products"][number]) {
    if(!isPurchase){const available=(sku:string)=>orderForm.warehouseId?getWarehouseStock(sku,orderForm.warehouseId):getAvailableStock(sku);const stockOrder=Number(available(left.sku)<=0)-Number(available(right.sku)<=0);if(stockOrder)return stockOrder;}
    if(!isPurchase&&search.trim()){
      const scoreDiff=productMatchScore(right,search)-productMatchScore(left,search);
      const stock=(sku:string)=>orderForm.warehouseId?getWarehouseStock(sku,orderForm.warehouseId):getAvailableStock(sku);
      return scoreDiff||stock(right.sku)-stock(left.sku)||left.name.localeCompare(right.name,"en-IN");
    }
    if (catalogSort === "brand") return (left.brand || "Unbranded").localeCompare(right.brand || "Unbranded", "en-IN") || left.name.localeCompare(right.name, "en-IN");
    if (catalogSort === "price-asc") return productSalePrice(left) - productSalePrice(right) || left.name.localeCompare(right.name, "en-IN");
    if (catalogSort === "price-desc") return productSalePrice(right) - productSalePrice(left) || left.name.localeCompare(right.name, "en-IN");
    if (catalogSort === "margin-desc") return productMargin(right) - productMargin(left) || left.name.localeCompare(right.name, "en-IN");
    if (catalogSort === "margin-asc") return productMargin(left) - productMargin(right) || left.name.localeCompare(right.name, "en-IN");
    const scoreDiff = productMatchScore(right, search) - productMatchScore(left, search);
    return scoreDiff || left.name.localeCompare(right.name, "en-IN");
  }

  const filteredProducts = products.filter((product) => {
    const matchesDivision = normalizedSearch !== "" || activeDivision === "" || productCategoryLabel(product) === activeDivision;
    const matchesDepartment = normalizedSearch !== "" || activeDepartment === "" || product.department === activeDepartment;
    const matchesSection = normalizedSearch !== "" || activeSection === "" || product.section === activeSection;
    const matchesSearch = normalizedSearch === "" || productMatchScore(product, search) > 0;
    return matchesDivision && matchesDepartment && matchesSection && matchesSearch && matchesCatalogControls(product);
  }).sort(sortProducts);
  // Navigation filters cards, never rebuilds their variant identities.
  const articleFamilies = buildCatalogDisplayProducts(products.filter(matchesCatalogControls));
  const matchingSkus = new Set(filteredProducts.map(product => product.sku));
  const catalogProducts = articleFamilies.filter(item => item.variants.some(product => matchingSkus.has(product.sku)))
    .sort((left, right) => sortProducts(resolveCatalogProduct(left), resolveCatalogProduct(right)));
  useEffect(()=>setNewCatalogPage(1),[search,activeDivision,activeDepartment,activeSection,catalogSort,catalogScope,brandFilter]);
  const currentCatalogPage=Math.min(newCatalogPage,Math.max(1,Math.ceil(catalogProducts.length/10)));
  const shownCatalogProducts=catalogProducts.slice((currentCatalogPage-1)*10,currentCatalogPage*10);
  const indexedSearchProducts = articleFamilies.filter(item => item.variants.some(product => normalizedSearch === "" || productMatchScore(product, search) > 0))
    .sort((left, right) => sortProducts(resolveCatalogProduct(left), resolveCatalogProduct(right)));
  const firstQuickMatch=Math.min(quickStart,Math.max(0,indexedSearchProducts.length-10));
  const partySuggestions = parties
    .filter((party) => {
      const query = partySearch.trim().toLowerCase();
      const haystack = [party.name, party.gstNumber, party.mobileNumber, party.city, party.contactPerson].join(" ").toLowerCase();
      return query === "" || haystack.includes(query);
    })
    .slice(0, 8);

  function applySearchSuggestion(item: CatalogDisplayProduct) {
    openSearchProductRateEntry(resolveCatalogProduct(item));
    setSuggestionOpen(false);
  }

  function applyIndexedSearch(item: CatalogDisplayProduct) {
    openSearchProductRateEntry(resolveCatalogProduct(item));
  }

  function openSearchProductRateEntry(product: AppSnapshot["products"][number]) {
    setSearchSheetOpen(false);
    selectProduct(product);
  }

  function selectSavedParty(party: Counterparty) {
    if (!isPurchase && cartLines.length > 0 && selectedPartyId && selectedPartyId !== party.id) {
      showCartToast("This cart is locked to the selected customer. Clear cart to change customer.");
      return;
    }
    setPartySearch(party.name);
    setB2bGstEntry(hasValidGstin(party.gstNumber) ? "" : party.gstNumber.trim().toUpperCase() === "N/A" ? "" : party.gstNumber);
    setPartySuggestionOpen(false);
    setCartErrors((current) => ({ ...current, supplierId: false }));
    setOrderForm((current: any) => isPurchase ? ({
      ...current,
      supplierId: party.id,
      locationAddress: party.deliveryAddress || party.address || "",
      locationCity: party.deliveryCity || party.city || ""
    }) : ({
      ...current,
      shopId: party.id,
      locationAddress: party.deliveryAddress || party.address || "",
      locationCity: party.deliveryCity || party.city || ""
    }));
    if (!isPurchase && billingType === "B2B" && !hasValidGstin(party.gstNumber)) {
      showCartToast("Enter and save this customer's GSTIN before continuing with a B2B bill.");
    }
  }

  function chooseBillingType(nextType: "B2B" | "B2C") {
    setOrderForm((current: any) => ({ ...current, billingType: nextType, shopId: "" }));
    setPartySearch("");
    setB2bGstEntry("");
  }

  function continueWithSelectedParty() {
    if (!selectedPartyId) return;
    if (!isPurchase && billingType === "B2B" && !hasValidGstin(selectedParty?.gstNumber)) {
      showCartToast("A valid customer GSTIN is required before continuing with a B2B bill.");
      return;
    }
    setFlowStep("catalog");
  }

  async function saveSelectedCustomerGstin() {
    if (!selectedParty || !onUpdateParty) return;
    const gstNumber = b2bGstEntry.trim().toUpperCase();
    if (!hasValidGstin(gstNumber)) {
      showCartToast("Enter a valid 15-character GSTIN.");
      return;
    }
    const updated = await onUpdateParty(selectedParty, gstNumber);
    if (!updated) return;
    setB2bGstEntry("");
    showCartToast("Customer GSTIN saved. You can continue with the B2B bill.");
  }

  function setVoiceSearch() {
    const speechWindow = window as Window & { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any };
    const SpeechRecognitionCtor = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor || voiceBusy) {
      if (!SpeechRecognitionCtor) {
        showCartToast("Voice search is not supported in this browser");
      }
      return;
    }
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setVoiceBusy(true);
    recognition.onresult = (event: any) => {
      const transcript = String(event?.results?.[0]?.[0]?.transcript || "").trim();
      if (transcript) {
        setSearch(transcript);
        setSuggestionOpen(true);
        const matchedProduct = products.find((product) => [product.name, product.brand, product.shortName, product.barcode, ...(product.additionalBarcodes||[])].join(" ").toLowerCase().includes(transcript.toLowerCase()));
        if (matchedProduct) {
          setActiveDivision(productCategoryLabel(matchedProduct));
          setActiveDepartment(matchedProduct.department || "");
          setActiveSection(matchedProduct.section || "");
        }
      }
    };
    recognition.onerror = () => {
      setVoiceBusy(false);
      showCartToast("Voice search could not capture your input");
    };
    recognition.onend = () => setVoiceBusy(false);
    recognition.start();
  }

  function getLastPurchaseRate(product:AppSnapshot['products'][number]){return latestPurchases.get(product.sku)?.rate||product.rsp||product.slabs[0]?.purchaseRate||0;}

  function resolveCatalogProduct(item:CatalogDisplayProduct){
    if(!item.familyKey)return item.product;
    const stock=(p:AppSnapshot['products'][number])=>orderForm.warehouseId?getWarehouseStock(p.sku,orderForm.warehouseId):getAvailableStock(p.sku);
    const ranked=[...item.variants].sort((a,b)=>(search?productMatchScore(b,search)-productMatchScore(a,search):0)||(!isPurchase?Number(stock(a)<=0)-Number(stock(b)<=0)||stock(b)-stock(a):0)||Number(Boolean(b.barcode)&&Number(b.mrp)>0)-Number(Boolean(a.barcode)&&Number(a.mrp)>0));
    const selected=item.variants.find(v=>v.sku===catalogVariantSelection[item.familyKey!]);
    if(selected&&(!search||productMatchScore(selected,search)>=productMatchScore(ranked[0],search)))return selected;
    const inCart=!search?item.variants.find(v=>cartLines.some(line=>line.productSku===v.sku)):undefined;
    return inCart||ranked[0];
  }

  function setCatalogFamilyVariant(familyKey: string, sku: string) {
    setCatalogVariantSelection((current) => ({ ...current, [familyKey]: sku }));
  }

  function selectProduct(product: AppSnapshot["products"][number]) {
      if (!isPurchase && !selectedPartyId && cartLines.length === 0) {
        setFlowStep("existing");
        showCartToast("Select customer first");
        return false;
      }
      const special=!isPurchase?specialPrice(product.sku):undefined;
      const lastRate = getLastPurchaseRate(product);
      const saleRate = productSalePrice(product);
      const cdTodRate = productCdTodPrice(product);
      const existingLine = cartLines.find((line) => line.productSku === product.sku);
      setRatePopup({
        product,
        specialPriceId:special?.id||existingLine?.specialPriceId,
        quantity: existingLine?.quantity || "1",
        rate: special?String(special.specialRate):existingLine?.rate || String(isPurchase ? (lastRate || getSuggestedRate(product) || 0) : saleRate),
        mrp: existingLine?.mrp || String(product.mrp || ""),
        cdTodRate: special?String(special.specialRate):existingLine?.cdTodRate || String(cdTodRate || saleRate),
        lastRate,
        gstRate: existingLine?.gstRate === "NA" ? "0" : (existingLine?.gstRate || (billTaxOverride.enabled ? billTaxOverride.gstRate : String(product.defaultGstRate === "NA" ? 0 : product.defaultGstRate || 0) as GstRateInput)),
        taxMode: existingLine?.taxMode === "NA" ? "Exclusive" : (existingLine?.taxMode || (billTaxOverride.enabled ? billTaxOverride.taxMode : (product.defaultTaxMode === "NA" ? "Exclusive" : product.defaultTaxMode || "Exclusive"))),
        confirmHighRate: false
      });
      return true;
  }

  function getOrderQuantity() {
    const value = Number(isPurchase ? orderForm.quantityOrdered : orderForm.quantity);
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  }

  function getOrderQuantityText() {
    return isPurchase ? String(orderForm.quantityOrdered ?? "") : String(orderForm.quantity ?? "");
  }

  function calculateLineTotals(quantity: string, rate: string, gstRate: GstRateInput, taxMode: TaxModeInput) {
    const lineAmount = Math.max(0, Number(quantity || 0)) * Math.max(0, Number(rate || 0));
    return calculateTax(String(lineAmount), gstRate, taxMode);
  }

  function calculateCdTodBreakdown(quantity: string, rate: string, cdTodRate: string) {
    const qty = Math.max(0, Number(quantity || 0));
    const grossRate = Math.max(0, Number(rate || 0));
    const subsidyRate = Math.max(0, Number(cdTodRate || 0));
    const differencePerUnit = Math.max(0, grossRate - subsidyRate);
    const totalDifference = differencePerUnit * qty;
    const cdAmount = totalDifference / 2;
    const todAmount = totalDifference - cdAmount;
    return {
      cdAmount: cdAmount.toFixed(2),
      todAmount: todAmount.toFixed(2)
    };
  }

  function updateCartLineQuantity(productSku: string, quantity: string) {
    if(props.stockWorkspace){const available=getLineAvailableStock(productSku,orderForm.warehouseId||''),approved=props.stockWorkspace.requests.some(r=>r.variantId===productSku&&r.status==='Approved'&&r.requestedTotal===Number(quantity));const wanted=quantity;setWantedQuantities(current=>({...current,[productSku]:wanted}));if(Number(quantity)>available&&!approved)quantity=String(available);}

    setCartLines((current) => current.map((line) => {
      if (line.productSku !== productSku) return line;
      const totals = calculateLineTotals(quantity, line.rate, line.gstRate, line.taxMode);
      const subsidyBreakdown = isPurchase ? { cdAmount: "0.00", todAmount: "0.00" } : calculateCdTodBreakdown(quantity, line.rate, line.cdTodRate || line.rate);
      if (isPurchase) {
        return { ...line, quantity, taxableAmount: totals.taxableAmount, gstAmount: totals.gstAmount };
      }
      const availableStockAtOrder = getLineAvailableStock(line.productSku, orderForm.warehouseId || "");
      return {
        ...line,
        quantity,
        cdAmount: subsidyBreakdown.cdAmount,
        todAmount: subsidyBreakdown.todAmount,
        taxableAmount: totals.taxableAmount,
        gstAmount: totals.gstAmount,
        availableStockAtOrder: String(availableStockAtOrder),
        stockApprovalRequested: Number(quantity || 0) > availableStockAtOrder
      };
    }));
  }

  function updateCartLineTax(productSku: string, updates: Partial<Pick<CartLine, "gstRate" | "taxMode">>) {
    setCartLines((current) => current.map((line) => {
      if (line.productSku !== productSku) return line;
      const gstRate = (updates.gstRate ?? line.gstRate) === "NA" ? "0" : (updates.gstRate ?? line.gstRate);
      const taxMode = (updates.taxMode ?? line.taxMode) === "NA" ? "Exclusive" : (updates.taxMode ?? line.taxMode);
      const totals = calculateLineTotals(line.quantity, line.rate, gstRate, taxMode);
      return { ...line, gstRate, taxMode, taxableAmount: totals.taxableAmount, gstAmount: totals.gstAmount };
    }));
  }

  function applyBillTaxToAllLines(gstRate: GstRateInput, taxMode: TaxModeInput) {
    setCartLines((current) => current.map((line) => {
      const nextRate = gstRate === "NA" ? "0" : gstRate;
      const nextMode = taxMode === "NA" ? "Exclusive" : taxMode;
      const totals = calculateLineTotals(line.quantity, line.rate, nextRate, nextMode);
      return { ...line, gstRate: nextRate, taxMode: nextMode, taxableAmount: totals.taxableAmount, gstAmount: totals.gstAmount };
    }));
    setOrderForm((current: any) => {
      const amount = cartLines.reduce((sum, line) => sum + (Number(line.quantity || 0) * Number(line.rate || 0)), 0);
      const nextRate = gstRate === "NA" ? "0" : gstRate;
      const nextMode = taxMode === "NA" ? "Exclusive" : taxMode;
      return applyTaxCalculation({ ...current, gstRate: nextRate, taxMode: nextMode }, String(amount), nextMode);
    });
  }

  function getCartLineTotal(line: CartLine) {
    return Math.max(0, Number(line.taxableAmount || 0) + Number(line.gstAmount || 0) - getCartLineCdAmount(line) - getCartLineTodAmount(line));
  }

  function setOrderQuantity(quantity: number | string) {
    const quantityText = String(quantity);
    const quantityValue = Number(quantityText || 0);
    const safeQuantityForMath = Number.isFinite(quantityValue) ? Math.max(0, quantityValue) : 0;
    setOrderForm((current: any) => {
      const next = isPurchase ? ({ ...current, quantityOrdered: quantityText }) : ({ ...current, quantity: quantityText, stockApprovalRequested: false, availableStockAtOrder: "0" });
      return applyTaxCalculation(next, String(safeQuantityForMath * Number(current.rate || 0)), "Exclusive");
    });
  }

  function calculateTax(amountText: string, gstRateText: string, taxMode: TaxModeInput) {
    return calculateTaxPreview(amountText, gstRateText, taxMode);
  }

  function applyTaxCalculation(form: any, amountText: string, taxMode: TaxModeInput = form.taxMode || "Exclusive") {
    const tax = calculateTax(amountText, form.gstRate || "0", taxMode);
    return {
      ...form,
      taxMode,
      taxableAmount: tax.taxableAmount,
      gstAmount: tax.gstAmount
    };
  }

  function updateTaxField(field: "taxableAmount" | "totalAmount" | "gstRate" | "taxMode", value: string) {
    setOrderForm((current: any) => {
      const next = { ...current, [field]: value };
      const mode = field === "taxMode" ? value as TaxModeInput : next.taxMode === "NA" ? "Exclusive" : next.taxMode;
      next.taxMode = mode;
      const amount = field === "totalAmount" || mode === "Inclusive" ? (field === "totalAmount" ? value : String(Number(next.taxableAmount || 0) + Number(next.gstAmount || 0))) : next.taxableAmount;
      return applyTaxCalculation(next, amount, mode);
    });
  }

  function adjustProductQuantity(product: AppSnapshot["products"][number], delta: number) {
    const existingLine = cartLines.find((line) => line.productSku === product.sku);
    if (existingLine) {
      updateCartLineQuantity(product.sku, String(Math.max(1, Number(existingLine.quantity || 0) + delta)));
      return;
    }
    if (orderForm.productSku !== product.sku) {
      if (selectProduct(product)) {
        setRatePopup((current) => current ? { ...current, quantity: String(Math.max(1, 1 + delta)) } : current);
      }
      return;
    }
    setOrderQuantity(Math.max(1, getOrderQuantity() + delta));
  }

  function addProductToOrder(product: AppSnapshot["products"][number]) {
    if (!selectProduct(product)) return;
    if ((isPurchase ? orderForm.quantityOrdered : orderForm.quantity) === "0") {
      setOrderQuantity(1);
    }
  }

  async function confirmProductRate(options?: { openCart?: boolean }) {
    if(reservation.busy)return;
    if (!ratePopup) return;
    const popup = ratePopup;
    if(popup.specialPriceId&&!specialPrices.some(offer=>offer.id===popup.specialPriceId&&offer.active&&Date.parse(offer.expiresAt)>Date.now())){notify("This special price expired or was stopped. Refresh and choose the product again.","error");return;}
    const openCartAfterSave = options?.openCart ?? true;
    const nextRate = Number(popup.rate || 0);
    const nextQuantity = Number(popup.quantity || 0);
    const lineTotals = calculateLineTotals(popup.quantity, popup.rate, popup.gstRate, popup.taxMode);
    if (nextRate <= 0) {
      scrollToFieldError(ratePopupSheetRef.current, '[data-error-key="rate"]');
      showCartToast("Enter product rate");
      return;
    }
    if (isPurchase && Number(popup.mrp || 0) <= 0) {
      scrollToFieldError(ratePopupSheetRef.current, '[data-error-key="mrp"]');
      showCartToast("Enter product MRP from supplier invoice or pack");
      return;
    }
    if (isPurchase && Number(popup.mrp || 0) < nextRate) {
      scrollToFieldError(ratePopupSheetRef.current, '[data-error-key="mrp"]');
      showCartToast("MRP cannot be lower than purchase rate");
      return;
    }
    if (!isPurchase && Number(popup.cdTodRate || 0) > nextRate) {
      scrollToFieldError(ratePopupSheetRef.current, '[data-error-key="cdTodRate"]');
      showCartToast("CD/TOD rate cannot be higher than sale rate");
      return;
    }
    if (!isPurchase && Number(popup.cdTodRate || 0) <= 0) {
      scrollToFieldError(ratePopupSheetRef.current, '[data-error-key="cdTodRate"]');
      showCartToast("CD/TOD rate must be greater than zero");
      return;
    }
    if (!Number.isFinite(nextQuantity) || nextQuantity <= 0) {
      scrollToFieldError(ratePopupSheetRef.current, '[data-error-key="quantity"]');
      showCartToast("Enter quantity");
      return;
    }
    if (isPurchase) {
      if (popup.lastRate > 0 && nextRate > popup.lastRate && !popup.confirmHighRate) {
        setRatePopup((current) => current ? { ...current, confirmHighRate: true } : current);
        showCartToast("Rate is higher than last purchase rate. Tap your add action again to confirm.");
        return;
      }
    }
    const quantityText = String(popup.quantity);
    const resolvedWarehouseId = orderForm.warehouseId || preferredWarehouseId(popup.product.allowedWarehouseIds);
    const lineNote = orderForm.note;
    const subsidyBreakdown = isPurchase ? { cdAmount: "0.00", todAmount: "0.00" } : calculateCdTodBreakdown(popup.quantity, popup.rate, popup.cdTodRate);
    const cartLine: CartLine = {
      productSku: popup.product.sku,
      specialPriceId:popup.specialPriceId,
      quantity: quantityText,
      rate: String(nextRate),
      mrp: isPurchase ? popup.mrp : String(popup.product.mrp || ""),
      cdTodRate: isPurchase ? "0" : popup.cdTodRate,
      cdAmount: subsidyBreakdown.cdAmount,
      todAmount: subsidyBreakdown.todAmount,
      previousRate: String(popup.lastRate || 0),
      taxableAmount: lineTotals.taxableAmount,
      gstRate: popup.gstRate,
      gstAmount: lineTotals.gstAmount,
      taxMode: popup.taxMode,
      priceApprovalRequested: false,
      minimumAllowedRate: "0",
      stockApprovalRequested: false,
      availableStockAtOrder: "0",
      note: lineNote
    };
    if (!isPurchase) {
      const availableStockAtOrder = getLineAvailableStock(popup.product.sku, resolvedWarehouseId);
      cartLine.availableStockAtOrder = String(availableStockAtOrder);
      cartLine.stockApprovalRequested = nextQuantity > availableStockAtOrder;
    }
    if(props.stockWorkspace&&!isPurchase){
      setWantedQuantities(current=>({...current,[popup.product.sku]:popup.quantity}));
      const available=getLineAvailableStock(popup.product.sku,resolvedWarehouseId);
      const approved=props.stockWorkspace.requests.some(r=>r.variantId===popup.product.sku&&r.requestedTotal===nextQuantity&&r.status==='Approved');
      if(nextQuantity>available&&!approved){await props.stockWorkspace.request(popup.product.sku,nextQuantity);cartLine.quantity=String(available);Object.assign(cartLine,calculateLineTotals(cartLine.quantity,cartLine.rate,cartLine.gstRate,cartLine.taxMode),calculateCdTodBreakdown(cartLine.quantity,cartLine.rate,cartLine.cdTodRate||cartLine.rate));cartLine.stockApprovalRequested=true;}
    }
    if(props.salesControlsToken){
      const nextLines=[...cartLines.filter(line=>line.productSku!==cartLine.productSku),cartLine];
      try{await reservation.reserve(nextLines,resolvedWarehouseId);}catch(error){notify(error instanceof Error?error.message:"Stock unavailable","error");return;}
    }
    setCartLines((lines) => {
      const exists = lines.some((line) => line.productSku === cartLine.productSku);
      const baseLines = lines.filter((line) => line.productSku !== cartLine.productSku);
      return exists ? [...baseLines, cartLine] : [...lines, cartLine];
    });
    setOrderForm((current: any) => ({
      ...current,
      ...(isPurchase ? { quantityOrdered: quantityText } : { quantity: quantityText, stockApprovalRequested: false, availableStockAtOrder: "0" }),
      productSku: popup.product.sku,
      rate: String(nextRate),
      previousRate: String(popup.lastRate || 0),
      warehouseId: current.warehouseId || preferredWarehouseId(popup.product.allowedWarehouseIds),
      taxableAmount: lineTotals.taxableAmount,
      gstRate: popup.gstRate,
      gstAmount: lineTotals.gstAmount,
      taxMode: popup.taxMode,
      ...(isPurchase ? {} : {
        priceApprovalRequested: false,
        minimumAllowedRate: "0",
        note: lineNote
      })
    }));
    if ((isPurchase ? orderForm.quantityOrdered : orderForm.quantity) === "0") {
      setOrderQuantity(1);
    }
    setRatePopup(null);
    setCartOpen(openCartAfterSave);
  }

  function openStockApproval(lines:{productSku:string;quantity:number}[],warehouseId=orderForm.warehouseId){

    setStockApprovalContext({orderForm:{...orderForm,warehouseId},cartLines:lines.map(requested=>{const existing=cartLines.find(l=>l.productSku===requested.productSku);const popup=ratePopup?.product.sku===requested.productSku?ratePopup:null;const rate=String(popup?.rate||existing?.rate||'0'),cdTodRate=String(popup?.cdTodRate||existing?.cdTodRate||rate),quantity=String(requested.quantity),gstRate=popup?.gstRate||existing?.gstRate||'0',taxMode=popup?.taxMode||existing?.taxMode||'Exclusive';return {...existing,productSku:requested.productSku,quantity,rate,cdTodRate,mrp:String(popup?.product.mrp||existing?.mrp||0),gstRate,taxMode,...calculateLineTotals(quantity,rate,gstRate,taxMode),...calculateCdTodBreakdown(quantity,rate,cdTodRate)};})});
    setStockApprovalDraft(lines.map(line=>{const product=products.find(p=>p.sku===line.productSku);return {...line,warehouseId,name:product?.name||line.productSku,barcode:product?.barcode,mrp:product?.mrp,available:getLineAvailableStock(line.productSku,warehouseId)};}));
  }
  async function requestPopupStock(){
    if(!ratePopup||!needsStockRequest(ratePopup.product.sku,Number(ratePopup.quantity),orderForm.warehouseId||preferredWarehouseId(ratePopup.product.allowedWarehouseIds)))return;
    try{if(props.stockWorkspace)await props.stockWorkspace.request(ratePopup.product.sku,Number(ratePopup.quantity));else await askSmStock();}
    catch(error:any){notify(error.response?.data?.message||'Unable to send stock request.','error');}
  }
  async function askSmStock(watch=false){
    if(!ratePopup||!props.salesControlsToken)return;
    const wh=orderForm.warehouseId||preferredWarehouseId(ratePopup.product.allowedWarehouseIds);
    const line={warehouseId:wh,productSku:ratePopup.product.sku,quantity:Number(ratePopup.quantity)};
    try{
      if(watch){await api.post("/sales-controls/watch",line,{headers:{authorization:"Bearer "+props.salesControlsToken}});notify("Book mode enabled. You will be notified when this quantity becomes available.","success");}
      else{openStockApproval([...cartLines.filter(item=>item.productSku!==line.productSku).map(item=>({productSku:item.productSku,quantity:Number(item.quantity)})),line],wh);}
    }catch(error:any){notify(error.response?.data?.message||"Unable to send request.","error");}
  }

  useEffect(()=>{const approved=props.approvedStockRequest;if(!approved||restoredApproval.current===approved.id||!props.salesControlsToken||isPurchase)return;let live=true;
    void (async()=>{try{let context=approved.booking_context;if(!context){const matches=reservation.id===approved.target&&approved.payload.length===cartLines.length&&approved.payload.every(l=>cartLines.some(c=>c.productSku===l.productSku&&Number(c.quantity)===l.quantity)&&l.warehouseId===orderForm.warehouseId);if(!matches)throw Error('This older request has no saved cart. Open its original cart and keep the approved quantities.');context={orderForm,cartLines:cartLines as unknown as Record<string,unknown>[]};}
      if(persistKey)localStorage.setItem(persistKey+':before-stock-resume',JSON.stringify({orderForm,cartLines,advancePayment,billTaxOverride,collectorUsername,cartId:reservation.id,savedAt:new Date().toISOString()}));await reservation.resume(approved.target);if(!live)return;
      setOrderForm((current:any)=>({...current,paymentMode:'',cashTiming:'',deliveryMode:'',note:'',location:null,locationAddress:'',locationCity:'',...context!.orderForm}));setAdvancePayment({...emptyDraft.advancePayment});setBillTaxOverride({...emptyDraft.billTaxOverride});setCollectorUsername('');setCheckoutDate('');setCartErrors({...emptyDraft.cartErrors});setCartLines(context.cartLines as unknown as CartLine[]);setFlowStep('catalog');setCartStep('cart');setCartOpen(true);setRatePopup(null);setSearch('');restoredApproval.current=approved.id;notify('SM approved your stock request. Review this cart and proceed to book.','success');props.onApprovalResumed?.();
    }catch(error:any){if(live){notify(error.response?.data?.message||error.message||'Approved cart could not open.','error');props.onApprovalResumed?.();}}})();return()=>{live=false;};
  },[props.approvedStockRequest?.id]);

  function getSuggestedRate(product: AppSnapshot["products"][number]) {
    return product.rsp ?? product.slabs[0]?.purchaseRate ?? 0;
  }

  function getCartLineCdAmount(line: CartLine) {
    return Number(line.cdAmount || 0);
  }

  function getCartLineTodAmount(line: CartLine) {
    return Number(line.todAmount || 0);
  }

  function resetCurrentOrder() {
    setCollectorUsername('');
    setOrderForm((current: any) => isPurchase
      ? {
          ...current,
          supplierId: "",
          productSku: "",
          warehouseId: "",
          quantityOrdered: "0",
          rate: "0",
          previousRate: "0",
          taxableAmount: "0",
          gstRate: "0",
          gstAmount: "0",
          taxMode: "Exclusive",
            deliveryMode: "",
            paymentMode: "",
            cashTiming: "",
            note: "",
            locationAddress: "",
            locationCity: "",
            location: null
          }
        : {
          ...current,
          shopId: "",
          billingType: "B2C",
          productSku: "",
          warehouseId: "",
          quantity: "0",
          rate: "0",
          taxableAmount: "0",
          gstRate: "0",
          gstAmount: "0",
          taxMode: "Exclusive",
          deliveryMode: "",
            paymentMode: "",
            cashTiming: "",
            note: "",
            locationAddress: "",
            locationCity: "",
            location: null,
            priceApprovalRequested: false,
          minimumAllowedRate: "0",
          stockApprovalRequested: false,
          availableStockAtOrder: "0"
        });
    setActiveDivision("");
    setActiveDepartment("");
    setActiveSection("");
    setSearch("");
    setPartySearch("");
    setFlowStep(isPurchase ? "catalog" : "landing");
    setCartOpen(false);
    setCartStep("cart");
    setCartErrors({});
    setCartLines([]);
    setRatePopup(null);
    setPartySuggestionOpen(false);
    setAdvancePayment({ enabled: false, amount: "", mode: "", cashTiming: "In Hand", referenceNumber: "", voucherNumber: "", utrNumber: "", proofName: "" });
    setAdvanceUploading(false);
    setCheckoutDate("");
    setBillTaxOverride({ enabled: false, gstRate: "0", taxMode: "Exclusive" });
    setSubmittingCart(false);
  }

  async function clearCartDraft() {
    if(props.stockWorkspace)await props.stockWorkspace.onDiscard();
    if(props.salesControlsToken){try{await reservation.release();}catch{notify("Unable to release cart. Please try again.","error");return;}}
    resetCurrentOrder();
    showCartToast("Cart cleared");
  }

  function showCartToast(message: string) {
    const kind = /^(?:enter|select|upload|add product|a valid|could not|current location is not|voice search.*not|mrp cannot|cd\/tod.*(?:cannot|must))|required|failed/i.test(message) ? "error" : /saved|cleared|added/i.test(message) ? "success" : "info";
    notify(message, kind);
  }

  function scrollToFieldError(container: HTMLElement | null, selector = ".field-error") {
    if (typeof document === "undefined") return;
    window.requestAnimationFrame(() => {
      const root = container ?? document.body;
      const target = root.querySelector<HTMLElement>(selector);
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      const control = target.matches("input, select, textarea, button")
        ? target
        : target.querySelector<HTMLElement>("input, select, textarea, button");
      control?.focus({ preventScroll: true });
    });
  }

  function markCurrentLocation() {
    void currentDevicePosition({enableHighAccuracy:true,timeout:10000}).then(
      (position) => {
        const latitude = Number(position.coords.latitude.toFixed(6));
        const longitude = Number(position.coords.longitude.toFixed(6));
        const currentAddress = String(orderForm.locationAddress || "").trim();
        const currentCity = String(orderForm.locationCity || "").trim();
        setOrderForm((current: any) => ({
          ...current,
          location: {
            latitude,
            longitude,
            address: currentAddress,
            city: currentCity,
            label: [currentAddress, currentCity].filter(Boolean).join(", ") || `${latitude},${longitude}`
          }
        }));
        showCartToast(isPurchase ? "Supplier pickup location saved" : "Shop delivery location saved");
      }).catch(() => showCartToast("Could not capture current location"));
  }

  function latestRequest(line:CartLine){
    return props.stockWorkspace?.requests.slice().reverse().find(r=>r.variantId===line.productSku);
  }
  async function resolveBlockedItem(line:CartLine,action:"resend"|"skip"){
    const workspace=props.stockWorkspace;
    if(!workspace||cartAction||submittingCart)return;
    const request=latestRequest(line);
    setCartAction(line.productSku);
    try{
      if(action==="resend"){
        const wanted=Number(wantedFor(line));
        if(!(wanted>0&&Number.isFinite(wanted)))return;
        const resendId=request&&["Pending","Rejected"].includes(request.status)?request.id:undefined;
        await workspace.request(line.productSku,wanted,resendId);
        notify(resendId?"Marked urgent in SM approvals.":"Sent to SM for approval.","success");
        return;
      }
      if(request?.id&&["Pending","Approved"].includes(request.status))await workspace.cancelRequest?.(request.id);
      setWantedQuantities(current=>{const next={...current};delete next[line.productSku];return next;});
      setCartLines(current=>current.filter(item=>item.productSku!==line.productSku));
      setCartStep("cart");
      if(cartLines.length===1)setCartOpen(false);
      notify(cartLines.length===1?"Cart is empty. Add another product to continue.":"Item removed. Review the updated total and proceed.","info");
    }catch(error:any){
      notify(error.response?.data?.message||error.message||"Request failed. Your cart is unchanged.","error",{scope:null});
    }finally{setCartAction("");}
  }
  function stockChoices(line:CartLine){
    const request=latestRequest(line);
    const wanted=Number(wantedFor(line));
    const resend=request&&["Pending","Rejected"].includes(request.status);
    return <div className="cart-stock-choices">
      {request?.status==="Pending"&&request.urgentAt&&<strong>Urgent &middot; Waiting for SM</strong>}
      <button type="button" disabled={!!cartAction||submittingCart||!(wanted>0)} onClick={()=>void resolveBlockedItem(line,"resend")}>
       {resend?"Resend SM Request":"Request SM approval"}
      </button>
      <button type="button" disabled={!!cartAction||submittingCart} onClick={()=>void resolveBlockedItem(line,"skip")}>Continue without this product</button>
    </div>;
  }

  function lineIssue(line:CartLine) {
    if(!cartProductIndex.has(line.productSku))return {field:"article",message:"This article is no longer in the catalogue. Remove it and select the current pack."};
    const quantity=Number(line.quantity),rate=Number(line.rate);
    if(props.stockWorkspace&&!isPurchase&&quantity>0&&quantity>getLineAvailableStock(line.productSku,orderForm.warehouseId||"")+1e-8&&
      !props.stockWorkspace.requests.some(r=>r.variantId===line.productSku&&r.status==="Approved"&&r.requestedTotal===quantity)){
      return {field:"approval",message:"Available stock is below the order quantity. Reduce Qty or get SM approval."};
    }
    if(!Number.isFinite(quantity)||quantity<=0){
      const available=getLineAvailableStock(line.productSku,orderForm.warehouseId||"");
      const wanted=Number(wantedFor(line));
      if(props.stockWorkspace&&!isPurchase&&available<=0){
        const request=props.stockWorkspace.requests.find(r=>r.variantId===line.productSku&&r.status==="Pending");
        if(request)return {field:"approval",message:"No stock available. SM approval pending for "+request.requestedTotal+" units."};
        return {field:"approval",message:"No stock available. "+(wanted>0?"Request SM approval":"Enter the wanted quantity and request SM approval")+" or remove this item."};
      }
      return {field:"quantity",message:"Enter a Qty greater than zero or remove this item."};
    }
    if(!Number.isFinite(rate)||rate<=0)return {field:"rate",message:"Rate must be greater than zero. Remove this item and add it again with the correct rate."};
    return null;
  }

  function validateCartStep() {
    const cartHasLines = cartLines.length > 0;
    const invalidLine = cartLines.find(line=>lineIssue(line));
    const nextErrors = {
      supplierId: isPurchase ? !orderForm.supplierId : !orderForm.shopId,
      billingType: !isPurchase && !billingType,
      customerGstin: !isPurchase && billingType === "B2B" && !hasValidGstin(selectedParty?.gstNumber),
      warehouseId: !orderForm.warehouseId,
      quantityOrdered: !cartHasLines || Boolean(invalidLine),
      rate: Boolean(invalidLine)
    };
    setCartErrors((current) => ({ ...current, ...nextErrors }));
    if (nextErrors.supplierId) {
      scrollToFieldError(checkoutSheetRef.current, '[data-error-key="supplierId"]');
      showCartToast(isPurchase ? "Select supplier" : "Select customer");
      return false;
    }
    if (nextErrors.billingType) {
      setFlowStep("landing");
      showCartToast("Select the B2B or B2C sales path.");
      return false;
    }
    if (nextErrors.customerGstin) {
      setFlowStep("existing");
      showCartToast("Enter and save a valid customer GSTIN before continuing with a B2B bill.");
      return false;
    }
    if (nextErrors.warehouseId) {
      scrollToFieldError(checkoutSheetRef.current, '[data-error-key="warehouseId"]');
      showCartToast(isPurchase ? "Select delivery warehouse" : "Select dispatch warehouse");
      return false;
    }
    if (nextErrors.quantityOrdered) {
      if(!invalidLine){showCartToast("Add product to cart");return false;}
      const issue=lineIssue(invalidLine)!;
      const product=products.find(p=>p.sku===invalidLine.productSku);
      const name=product?productDisplayLabel(product):"Cart item "+(cartLines.indexOf(invalidLine)+1);
      const target=Array.from(checkoutSheetRef.current?.querySelectorAll<HTMLElement>(".cart-product-line")||[])
        .find(row=>row.dataset.productSku===invalidLine.productSku);
      target?.scrollIntoView?.({block:"center",behavior:"smooth"});
      notify(name+" - "+issue.message,"error",{target,scope:null});
      return false;
    }
    return true;
  }

  function validatePaymentStep() {
    const advanceAmount = Number(advancePayment.amount || 0);
    const nextErrors = {
      paymentMode: isPurchase && !orderForm.paymentMode,
      cashTiming: isPurchase ? orderForm.paymentMode === "Cash" && !orderForm.cashTiming : !["In Hand","At Delivery","Later"].includes(orderForm.cashTiming),
      deliveryMode: isPurchase ? !orderForm.deliveryMode : !["Delivery","Self Collection"].includes(orderForm.deliveryMode),
      advanceAmount: advancePayment.enabled && (advanceAmount <= 0 || advanceAmount > cartTotal),
      advanceMode: advancePayment.enabled && !advancePayment.mode,
      advanceCashProof: advancePayment.enabled && advancePayment.mode === "Cash" && !advancePayment.proofName
    };
    setCartErrors((current) => ({ ...current, ...nextErrors }));
    if (nextErrors.paymentMode) {
      scrollToFieldError(checkoutSheetRef.current, '[data-error-key="paymentMode"]');
      showCartToast("Select payment method");
      return false;
    }
    if (nextErrors.cashTiming) {
      scrollToFieldError(checkoutSheetRef.current, '[data-error-key="cashTiming"]');
      showCartToast("Select cash timing");
      return false;
    }
    if (nextErrors.deliveryMode) {
      scrollToFieldError(checkoutSheetRef.current, '[data-error-key="deliveryMode"]');
      showCartToast("Select delivery mode");
      return false;
    }
    if (nextErrors.advanceAmount) {
      scrollToFieldError(checkoutSheetRef.current, '[data-error-key="advanceAmount"]');
      showCartToast(`Enter advance amount between 1 and ${cartTotal.toFixed(2)}`);
      return false;
    }
    if (nextErrors.advanceMode) {
      scrollToFieldError(checkoutSheetRef.current, '[data-error-key="advanceMode"]');
      showCartToast("Select advance payment mode");
      return false;
    }
    if (nextErrors.advanceCashProof) {
      scrollToFieldError(checkoutSheetRef.current, '[data-error-key="advanceCashProof"]');
      showCartToast("Upload cash advance photo");
      return false;
    }
    return true;
  }

  function buildAdvancePaymentPayload() {
    if (!advancePayment.enabled) return undefined;
    const amount = Number(advancePayment.amount || 0);
    if (amount <= 0 || !advancePayment.mode) return undefined;
    return {
      amount,
      mode: advancePayment.mode,
      cashTiming: advancePayment.mode === "Cash" ? advancePayment.cashTiming : undefined,
      referenceNumber: advancePayment.referenceNumber || undefined,
      voucherNumber: advancePayment.voucherNumber || undefined,
      utrNumber: advancePayment.utrNumber || undefined,
      proofName: advancePayment.proofName || undefined,
      verificationNote: isPurchase ? "Advance given to dealer at order finalization." : "Advance taken from dealer at order finalization."
    };
  }

  async function uploadAdvanceProof(file: File | null) {
    if (!file) return;
    setAdvanceUploading(true);
    const uploaded = await onUploadProof(file);
    if (uploaded && typeof uploaded === "object" && "fileName" in uploaded) {
      setAdvancePayment((current) => ({ ...current, proofName: String((uploaded as { fileName: string }).fileName) }));
      setCartErrors((current) => ({ ...current, advanceCashProof: false }));
    }
    setAdvanceUploading(false);
  }

  function getSelectedProduct() {
    return products.find((item) => item.sku === orderForm.productSku) || null;
  }

  function getAvailableStock(sku:string){return availabilityIndex.total.get(sku)||0;}
  function getWarehouseStock(sku:string,warehouseId:string){return availabilityIndex.byWarehouse.get(warehouseId+'|'+sku)||0;}

  function getLineAvailableStock(sku:string,warehouseId:string){return warehouseId?availabilityIndex.forCart.get(warehouseId+'|'+sku)||0:availabilityIndex.cartTotal.get(sku)||0;}

  function needsStockRequest(sku: string, quantity: number, warehouseId: string) {
    if (isPurchase || !Number.isFinite(quantity) || quantity <= 0 ||
        quantity <= getLineAvailableStock(sku, warehouseId) + 1e-8) return false;
    return !props.stockWorkspace?.requests.some(r => r.variantId === sku &&
      r.requestedTotal === quantity && (r.status === "Approved" || r.status === "Pending"));
  }

  function wantedFor(line: CartLine) {
    return wantedQuantities[line.productSku] ?? props.stockWorkspace?.requests.find(r =>
      r.variantId === line.productSku && (r.status === "Pending" || r.status === "Approved")
    )?.requestedTotal ?? line.quantity;
  }

  function getProbationaryQuantity(line: CartLine) {
    return Math.max(0, Number(line.quantity || 0) - getLineAvailableStock(line.productSku, orderForm.warehouseId || ""));
  }

  function getWarehouseName(warehouseId: string) {
    return warehouses.find((item) => item.id === warehouseId)?.name || warehouseId;
  }

  function getWarehouseLabel(warehouseId: string) {
    return getWarehouseName(warehouseId).replace(/\s+(warehouse|yard)$/i, "").trim() || warehouseId;
  }

  function updateSalesCartStockState(nextWarehouseId: string) {
    if (isPurchase) return;
    setCartLines((current) => current.map((line) => {
      const availableStockAtOrder = getLineAvailableStock(line.productSku, nextWarehouseId);
      const requestedQuantity = Number(line.quantity || 0);
      return {
        ...line,
        availableStockAtOrder: String(availableStockAtOrder),
        stockApprovalRequested: requestedQuantity > availableStockAtOrder
      };
    }));
  }

  function buildStockApprovalNote(productSku: string, requestedQuantity: number, availableQuantity: number, warehouseId: string) {
    return `Stock warning: sales quantity ${requestedQuantity} exceeds available stock ${availableQuantity} for ${productSku} at ${warehouseId}.`;
  }

  async function savePartyAndContinue() {
    const name = partyDraft.name.trim();
    const gstNumber = partyDraft.gstNumber.trim();
    const bankAccountNumber = partyDraft.bankAccountNumber.trim();
    const ifscCode = partyDraft.ifscCode.trim();
    const nextErrors = {
      name: !name || parties.some((item) => item.name.trim().toLowerCase() === name.toLowerCase()),
      gstNumber: !gstNumber || (!isPurchase && billingType === "B2B" && !hasValidGstin(gstNumber)) || (gstNumber.toUpperCase() !== "N/A" && parties.some((item) => item.gstNumber.trim().toLowerCase() === gstNumber.toLowerCase())),
      bankAccountNumber: !bankAccountNumber || (bankAccountNumber.toUpperCase() !== "N/A" && parties.some((item) => item.bankAccountNumber.trim().toLowerCase() === bankAccountNumber.toLowerCase())),
      ifscCode: !ifscCode
    };
    setPartyDraftErrors(nextErrors);
    if (nextErrors.name || nextErrors.gstNumber || nextErrors.bankAccountNumber || nextErrors.ifscCode) {
      scrollToFieldError(
        flowCardRef.current,
        nextErrors.name
          ? '[data-error-key="name"]'
          : nextErrors.gstNumber
            ? '[data-error-key="gstNumber"]'
            : nextErrors.bankAccountNumber
              ? '[data-error-key="bankAccountNumber"]'
              : '[data-error-key="ifscCode"]'
      );
      showCartToast(
        nextErrors.name
          ? `${isPurchase ? "Supplier" : "Customer"} name is required and must be unique`
          : nextErrors.gstNumber
            ? (!isPurchase && billingType === "B2B" ? "A valid, unique GSTIN is required for a B2B customer." : "GST number is required and must be unique. Use N/A for unregistered parties.")
            : nextErrors.bankAccountNumber
              ? "Bank account number is required and must be unique. Use N/A when not available."
              : "IFSC code is required. Use N/A when not available."
      );
      return;
    }
    const created = await onCreateParty({ ...partyDraft, type: partyType });
    if (!created) return;
    setOrderForm((current: any) => isPurchase ? ({ ...current, supplierId: created.id, locationAddress: created.deliveryAddress || created.address || "", locationCity: created.deliveryCity || created.city || "" }) : ({ ...current, shopId: created.id, locationAddress: created.deliveryAddress || created.address || "", locationCity: created.deliveryCity || created.city || "" }));
    setPartyDraft({ name: "", gstNumber: "", bankName: "", bankAccountNumber: "", ifscCode: "", mobileNumber: "", address: "", city: "Bhopal", contactPerson: "" });
    setPartyDraftErrors({ name: false, gstNumber: false, bankAccountNumber: false, ifscCode: false });
    setFlowStep("catalog");
  }

  const selectedPartyId = isPurchase ? orderForm.supplierId : orderForm.shopId;
  const selectedParty = parties.find((item) => item.id === selectedPartyId);
  useBusyAction(submittingCart||advanceUploading||Boolean(cartAction));
  const holdButton=props.onHoldCart&&cartLines.length>0?<button type="button" className="hold-cart-button" disabled={!!cartAction||submittingCart||advanceUploading} onClick={()=>props.onHoldCart?.(selectedParty?.name||partySearch)}>Hold Cart</button>:null;
  const selectedWarehouse = warehouses.find((item) => item.id === orderForm.warehouseId) || null;
  const liveAddressText = String(orderForm.locationAddress || selectedParty?.deliveryAddress || selectedParty?.address || "");
  const liveCityText = String(orderForm.locationCity || selectedParty?.deliveryCity || selectedParty?.city || "");
  const selectedProduct = getSelectedProduct();
  const cartProductIndex=useMemo(()=>new Map(products.map(p=>[p.sku,p])),[products]);
  const cartProducts = cartLines.map((line) => ({ line, product: cartProductIndex.get(line.productSku) })).filter((item): item is { line: CartLine; product: AppSnapshot["products"][number] } => Boolean(item.product));
  const cartTaxable = cartLines.reduce((sum, line) => sum + Number(line.taxableAmount || 0), 0);
  const cartGstAmount = cartLines.reduce((sum, line) => sum + Number(line.gstAmount || 0), 0);
  const cartCdAmount = cartLines.reduce((sum, line) => sum + getCartLineCdAmount(line), 0);
  const cartTodAmount = cartLines.reduce((sum, line) => sum + getCartLineTodAmount(line), 0);
  const cartTotal = Math.max(0, cartTaxable + cartGstAmount - cartCdAmount - cartTodAmount);
  const totalWeightKg = cartProducts.reduce((sum, item) => sum + productUnitWeightKg(item.product) * Number(item.line.quantity || 0), 0);
  const popupWarehouse = ratePopup ? orderForm.warehouseId || preferredWarehouseId(ratePopup.product.allowedWarehouseIds) : "";
  function checkoutBack() {
    if (cartStep === "cart") setCartOpen(false);
    else setCartStep(cartStep === "summary" ? "payment" : "cart");
  }
  const cartStepTitle = cartStep === "cart" ? "Cart" : cartStep === "payment" ? "Payment" : "Bill Summary";
  const completedPurchaseGroup = completedOrder?.kind === "purchase"
    ? groupPurchaseOrders(snapshot.purchaseOrders).find((group) => group.id === completedOrder.orderId)
    : null;
  const completedSalesGroup = completedOrder?.kind === "sales"
    ? groupSalesOrders(snapshot.salesOrders).find((group) => group.id === completedOrder.orderId)
    : null;
  const checkoutSteps = [
    { key: "cart", label: "Cart" },
    { key: "payment", label: "Payment" },
    { key: "summary", label: "Summary" }
  ] as const;

  useEffect(() => {
    if (!isPurchase && cartLines.length === 0 && !selectedPartyId && flowStep === "catalog") {
      setFlowStep("landing");
    }
  }, [cartLines.length, flowStep, isPurchase, selectedPartyId]);

  useEffect(() => {
    if (!completedOrder||props.orderDocumentOnly) {
      setCompletedOrderBillAsset(null);
      completedOrderDownloadRef.current = "";
      return;
    }
    const currentCompletedOrder = completedOrder;
    const key = `${currentCompletedOrder.kind}:${currentCompletedOrder.orderId}`;
    let cancelled = false;
    async function prepareCompletedBill() {
      if (currentCompletedOrder.kind === "purchase") {
        if (!completedPurchaseGroup) return;
        const blob = await buildPurchaseInvoicePdf(snapshot, completedPurchaseGroup);
        const fileName = safePdfFileName(`${completedPurchaseGroup.id}.pdf`);
        if (cancelled) return;
        setCompletedOrderBillAsset({ orderId: completedPurchaseGroup.id, kind: currentCompletedOrder.kind, fileName, blob });
        if (completedOrderDownloadRef.current !== key) {
          downloadBlobFile(fileName, blob);
          completedOrderDownloadRef.current = key;
        }
        return;
      }
      if (!completedSalesGroup) return;
      const blob = await buildSalesInvoicePdf(snapshot, completedSalesGroup);
      const fileName = safePdfFileName(`${completedSalesGroup.id}.pdf`);
      if (cancelled) return;
      setCompletedOrderBillAsset({ orderId: completedSalesGroup.id, kind: currentCompletedOrder.kind, fileName, blob });
      if (completedOrderDownloadRef.current !== key) {
        downloadBlobFile(fileName, blob);
        completedOrderDownloadRef.current = key;
      }
    }
    void prepareCompletedBill();
    return () => {
      cancelled = true;
    };
  }, [completedOrder, completedPurchaseGroup, completedSalesGroup, snapshot]);

  const mainPanel = (
        <Panel title={title} eyebrow={eyebrow}>
          {props.stockWorkspace&&props.stockWorkspace.requests.length>0?<div className="message" role="status">{<PaginatedList items={props.stockWorkspace.requests} getKey={r=>r.id||r.variantId} renderItem={(r,i)=><p key={r.id||`${r.variantId}:${i}`}>{products.find(p=>p.sku===r.variantId)?.name||r.variantId}: {r.requestedTotal} wanted / SM {r.status}</p>}/>}</div>:null}
          {props.salesControlsToken ? <p className={reservation.error?"message error":"message"} role="status">{reservation.error||reservation.status||"Stock will be reserved when you add products to your cart."}</p> : null}
          <div className={`${cartLines.length > 0 ? "catalog-shell checkout-visible" : "catalog-shell"} enterprise-catalog ${isPurchase ? "purchase-catalog" : "sales-catalog"}`}>
            {flowStep !== "catalog" ? <div ref={flowCardRef} className={`flow-card${!isPurchase ? " sales-flow-card" : ""}`}>
              {!isPurchase ? <div className="sales-flow-progress" aria-label="Order progress">{["Sales type","Customer","Products"].map((label,index)=><span key={label} className={(index===0&&flowStep==="landing")||(index===1&&flowStep!=="landing")?"is-current":""}><b>{String(index+1).padStart(2,"0")}</b>{label}</span>)}</div> : null}
              {flowStep === "landing" ? <>
                {isPurchase ? <><span className="eyebrow">Start</span><h3>Choose supplier first</h3><p>Choose a saved supplier or create a new supplier to continue.</p><div className="flow-action-row"><button className="primary-button" type="button" onClick={()=>setFlowStep("existing")}>Existing Supplier</button><button className="ghost-button" type="button" onClick={()=>setFlowStep("new")}>New Supplier</button></div></> : <>
                  <div className="sales-path-heading"><div><span className="sales-path-kicker">A NEW SALE STARTS HERE</span><h3>Good business.<br/><em>One order at a time.</em></h3><p>Choose your sales type, then find your customer.</p></div><span className="sales-path-seal" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none"><path d="M10 17h28l-3 23H13l-3-23Z" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/><path d="M17 18v-6a7 7 0 0 1 14 0v6M18 28l4 4 8-8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg></span></div>
                  <div className="sales-path-options" role="group" aria-label="Sales type">{([{id:"B2B",title:"Business to business",description:"For GST-registered customers",detail:"GSTIN required"},{id:"B2C",title:"Business to consumer",description:"For individual & consumer sales",detail:"GSTIN optional"}] as const).map(option=><button key={option.id} type="button" className={`sales-path-option${billingType===option.id?" is-selected":""}`} aria-pressed={billingType===option.id} onClick={()=>chooseBillingType(option.id)}><span className="sales-path-option-top"><span className="sales-path-code">{option.id}</span><span className="sales-path-radio" aria-hidden="true">{billingType===option.id?"✓":""}</span></span><strong>{option.title}</strong><span className="sales-path-description">{option.description}</span><small>{option.detail}</small></button>)}</div>
                  {billingType ? <div className="sales-customer-step"><div><span className="sales-path-kicker">NEXT UP</span><h4>Who are we selling to?</h4><p>{billingType} sale / Choose a customer to continue</p></div><div className="sales-customer-actions"><button className="sales-customer-existing" type="button" onClick={()=>setFlowStep("existing")}><span>Existing customer<small>Find a saved customer</small></span><span aria-hidden="true">&rarr;</span></button><button className="sales-customer-new" type="button" onClick={()=>setFlowStep("new")}><span aria-hidden="true">+</span><span>New customer<small>Create a customer profile</small></span></button></div></div> : null}
                </>}
              </> : null}
              {flowStep === "existing" ? <>
                <span className="eyebrow">Selection</span>
                <h3>Select existing {partyLabel}</h3>
                {!isPurchase ? <p>Sales path: <strong>{billingType}</strong>{billingType === "B2B" ? " — customer GSTIN is mandatory." : ""}</p> : null}
                <div className="form-grid top-gap">
                  <label className="wide-field supplier-search-field">Search saved {isPurchase ? "supplier" : "customer"}<div className="search-box"><input value={partySearch} onChange={(e) => { setPartySearch(e.target.value); setPartySuggestionOpen(true); }} onFocus={() => setPartySuggestionOpen(true)} onBlur={() => window.setTimeout(() => setPartySuggestionOpen(false), 120)} placeholder={`Type saved ${isPurchase ? "supplier" : "customer"} name, GST, city, or mobile`} />{partySuggestionOpen ? <div className="search-suggestion-list">{partySuggestions.length > 0 ? partySuggestions.map((party) => <button key={party.id} type="button" className="search-suggestion-item" onMouseDown={() => selectSavedParty(party)}><strong>{party.contactPerson.trim() ? `${party.name} (${party.contactPerson.trim()})` : party.name}</strong><span>{party.gstNumber || "GST pending"} / {party.mobileNumber || "Mobile pending"} / {party.city || "City pending"}</span></button>) : <div className="search-suggestion-item empty-suggestion"><strong>No saved {isPurchase ? "supplier" : "customer"} found</strong><span>Create one first.</span></div>}</div> : null}</div></label>
                  <label className="wide-field">{isPurchase ? "Supplier" : "Customer"}<select value={selectedPartyId} onChange={(e) => { const party = parties.find((item) => item.id === e.target.value); if (party) selectSavedParty(party); }}><option value="">Select</option>{parties.map((party) => <option key={party.id} value={party.id}>{party.contactPerson.trim() ? `${party.name} (${party.contactPerson.trim()})` : party.name}</option>)}</select></label>
                  {!isPurchase && billingType === "B2B" && selectedParty && !hasValidGstin(selectedParty.gstNumber) ? <div className="wide-field message pending">
                    <strong>GSTIN required for {selectedParty.name}</strong>
                    <div className="inline-input-action top-gap">
                      <input value={b2bGstEntry} onChange={(e) => setB2bGstEntry(e.target.value.toUpperCase())} placeholder="Enter 15-character GSTIN" maxLength={15} />
                      <button type="button" className="primary-button" onClick={() => void saveSelectedCustomerGstin()}>Save GSTIN</button>
                    </div>
                  </div> : null}
                </div>
                <div className="flow-action-row">
                  <button className="ghost-button" type="button" onClick={() => setFlowStep("landing")}>Back</button>
                  {!isPurchase ? <button className="ghost-button" type="button" onClick={() => setFlowStep("new")}>New Customer</button> : null}
                  <button className="primary-button" type="button" onClick={continueWithSelectedParty} disabled={!selectedPartyId || (!isPurchase && billingType === "B2B" && !hasValidGstin(selectedParty?.gstNumber))}>{isPurchase ? "Back to purchase order page" : "Continue to sales order"}</button>
                </div>
              </> : null}
              {flowStep === "new" ? <>
                <span className="eyebrow">Registration</span>
                <h3>{isPurchase ? "Vendor registration page" : "Customer registration page"}</h3>
                {!isPurchase ? <p>Sales path: <strong>{billingType}</strong>{billingType === "B2B" ? " — enter the customer's GSTIN below." : ""}</p> : null}
                <div className="form-grid top-gap">
                  <label data-error-key="name" className={partyDraftErrors.name ? "field-error" : ""}>Name<input value={partyDraft.name} onChange={(e) => { setPartyDraftErrors((c) => ({ ...c, name: false })); setPartyDraft((c) => ({ ...c, name: e.target.value })); }} /></label>
                  <label data-error-key="gstNumber" className={partyDraftErrors.gstNumber ? "field-error" : ""}>GST<input value={partyDraft.gstNumber} onChange={(e) => { setPartyDraftErrors((c) => ({ ...c, gstNumber: false })); setPartyDraft((c) => ({ ...c, gstNumber: e.target.value.toUpperCase() })); }} placeholder={!isPurchase && billingType === "B2B" ? "15-character GSTIN" : "GST number or N/A"} maxLength={!isPurchase && billingType === "B2B" ? 15 : undefined} /></label>
                  {(isPurchase || billingType !== "B2B") ? <label className="checkbox-line"><input type="checkbox" checked={partyDraftGstNa} onChange={(e) => { setPartyDraftErrors((c) => ({ ...c, gstNumber: false })); setPartyDraft((c) => ({ ...c, gstNumber: e.target.checked ? "N/A" : "" })); }} />GST N/A</label> : null}
                  <label>Bank name<input value={partyDraft.bankName} onChange={(e) => setPartyDraft((c) => ({ ...c, bankName: e.target.value }))} placeholder="Bank name or N/A" /></label>
                  <label data-error-key="bankAccountNumber" className={partyDraftErrors.bankAccountNumber ? "field-error" : ""}>Bank account<input value={partyDraft.bankAccountNumber} onChange={(e) => { setPartyDraftErrors((c) => ({ ...c, bankAccountNumber: false })); setPartyDraft((c) => ({ ...c, bankAccountNumber: e.target.value })); }} placeholder="Account number or N/A" /></label>
                  <label data-error-key="ifscCode" className={partyDraftErrors.ifscCode ? "field-error" : ""}>IFSC<input value={partyDraft.ifscCode} onChange={(e) => { setPartyDraftErrors((c) => ({ ...c, ifscCode: false })); setPartyDraft((c) => ({ ...c, ifscCode: e.target.value.toUpperCase() })); }} placeholder="IFSC code or N/A" /></label>
                  <label className="checkbox-line"><input type="checkbox" checked={partyDraftBankNa} onChange={(e) => { setPartyDraftErrors((c) => ({ ...c, bankAccountNumber: false, ifscCode: false })); setPartyDraft((c) => ({ ...c, bankName: e.target.checked ? "N/A" : "", bankAccountNumber: e.target.checked ? "N/A" : "", ifscCode: e.target.checked ? "N/A" : "" })); }} />Bank details N/A</label>
                  <label>Mobile<input value={partyDraft.mobileNumber} onChange={(e) => setPartyDraft((c) => ({ ...c, mobileNumber: e.target.value }))} /></label>
                  <label>Contact<input value={partyDraft.contactPerson} onChange={(e) => setPartyDraft((c) => ({ ...c, contactPerson: e.target.value }))} /></label>
                  <label>City<input value={partyDraft.city} onChange={(e) => setPartyDraft((c) => ({ ...c, city: e.target.value }))} /></label>
                  <label className="wide-field">Address<input value={partyDraft.address} onChange={(e) => setPartyDraft((c) => ({ ...c, address: e.target.value }))} /></label>
                </div>
                <div className="flow-action-row">
                  <button className="ghost-button" type="button" onClick={() => setFlowStep("landing")}>Back</button>
                  <button className="primary-button" type="button" onClick={() => void savePartyAndContinue()}>Save and continue</button>
                </div>
              </> : null}
            </div> : null}

            {flowStep === "catalog" ? <>
            <div className="catalog-toolbar">
              <div className="catalog-search">
                <span className="small-label">Search product</span>
                <div className="catalog-search-row">
                  <div className="search-box" onBlur={e=>{
                    if(!e.currentTarget.contains(e.relatedTarget))setSuggestionOpen(false);
                  }} onKeyDown={e=>{if(e.key==='Escape')setSuggestionOpen(false);}}>
                    <input
                      value={search}
                      onChange={(e) => { setSearch(e.target.value); setSuggestionOpen(true); }}
                      onFocus={() => setSuggestionOpen(true)}
                      aria-label="Search product"
                      placeholder="Type saved product name, barcode, brand, or division"
                    />
                    {suggestionOpen && search.trim() ? <div key={normalizedSearch} className="search-suggestion-list catalog-quick-results"
                      onScroll={e=>setQuickStart(Math.max(0,Math.floor(e.currentTarget.scrollTop/quickRowHeight)-2))}>
                      {indexedSearchProducts.length>0&&<div className="quick-result-count" role="status">{indexedSearchProducts.length} {indexedSearchProducts.length===1?'match':'matches'}</div>}
                      {indexedSearchProducts.length > 0 ? <div style={{paddingTop:firstQuickMatch*quickRowHeight,paddingBottom:Math.max(0,indexedSearchProducts.length-firstQuickMatch-10)*quickRowHeight}}>
                      {indexedSearchProducts.slice(firstQuickMatch,firstQuickMatch+10).map((item) => {
                        const product = resolveCatalogProduct(item);
                        return <button key={item.key} type="button" className="search-suggestion-item" title={item.displayName} style={{height:quickRowHeight}} onMouseDown={e=>e.preventDefault()} onClick={() => applySearchSuggestion(item)}>
                          <strong>{item.displayName}</strong>
                          <span>{Number(product.mrp)>0?'MRP '+product.mrp:'MRP pending'} &middot; {orderForm.warehouseId?getWarehouseStock(product.sku,orderForm.warehouseId):getAvailableStock(product.sku)} available</span>
                        </button>;
                      })}</div> : <div className="search-suggestion-item empty-suggestion"><strong>No saved product found</strong><span>Create product first from Products.</span></div>}
                      </div> : null}
                  </div>
                  <button className="ghost-button catalog-search-launch" type="button" onClick={() => setSearchSheetOpen(true)} title="Open search page" aria-label="Open search page">
                    <SidebarVectorIcon view="Search" />
                  </button>
                  <button className={voiceBusy ? "ghost-button active-voice" : "ghost-button"} type="button" onClick={setVoiceSearch}>{voiceBusy ? "Listening..." : "Voice"}</button>
                </div>
              </div>
              {(!isPurchase || !selectedPartyId || cartLines.length === 0) ? <div className="selected-party-bar">
                <span className="small-label">{isPurchase ? "Selected supplier" : "Selected customer"}</span>
                <strong>{parties.find((item) => item.id === selectedPartyId)?.name || "Not selected"}</strong>
                {isPurchase ? <div className="selected-party-actions">
                  <button className="ghost-button" type="button" onClick={() => setFlowStep("existing")}>Select supplier</button>
                  <button className="ghost-button" type="button" onClick={() => setFlowStep("new")}>New supplier</button>
                </div> : cartLines.length === 0 ? <button className="ghost-button" type="button" onClick={() => setFlowStep("existing")}>{selectedPartyId ? "Change customer" : "Select customer"}</button> : holdButton||<span className="small-label">Cart locked to this customer</span>}
              </div> : null}
            </div>

            {searchSheetOpen ? <div data-workspace={props.stockWorkspace||props.orderDocumentOnly?"new":"old"} className="cart-overlay catalog-search-overlay" onClick={() => setSearchSheetOpen(false)}>
              <div className="cart-sheet catalog-search-sheet" onClick={(e) => e.stopPropagation()}>
                <div className="cart-head">
                  <div>
                    <span className="eyebrow">Search Index</span>
                    <h3>{isPurchase ? "Find purchase products" : "Find sales products"}</h3>
                  </div>
                  <button type="button" className="ghost-button" onClick={() => setSearchSheetOpen(false)}>Close</button>
                </div>
                <label className="catalog-search catalog-search-sheet-field">
                  <span className="small-label">Best matching to loose</span>
                  <div className="catalog-search-row">
                    <div className="search-box">
                      <input
                        ref={catalogSearchInputRef}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Type saved product name, barcode, brand, or division"
                      />
                    </div>
                    <button className={voiceBusy ? "ghost-button active-voice" : "ghost-button"} type="button" onClick={setVoiceSearch}>{voiceBusy ? "Listening..." : "Voice"}</button>
                  </div>
                </label>
                <div className="catalog-search-controls">
                  <label>
                    Brand
                    <select value={brandFilter} onChange={(event) => setBrandFilter(event.target.value)}>
                      <option value="">All brands</option>
                      {brands.map((brand) => <option key={brand} value={brand}>{brand}</option>)}
                    </select>
                  </label>
                  <label>
                    Sort products
                    <select value={catalogSort} onChange={(event) => setCatalogSort(event.target.value as typeof catalogSort)}>
                      <option value="relevance">Best match</option>
                      <option value="brand">Brand A–Z</option>
                      <option value="price-asc">Price low to high</option>
                      <option value="price-desc">Price high to low</option>
                      {isPurchase?<option value="margin-desc">Margin high to low</option>:null}
                      {isPurchase?<option value="margin-asc">Margin low to high</option>:null}
                    </select>
                  </label>
                </div>
                <div className="chip-row catalog-scope-row" aria-label="Product promotion filter">
                  <button type="button" className={catalogScope === "all" ? "chip-button active" : "chip-button"} onClick={() => setCatalogScope("all")}>All items</button>
                  <button type="button" className={catalogScope === "seasonal" ? "chip-button active" : "chip-button"} onClick={() => setCatalogScope("seasonal")}>Seasonal items</button>
                  <button type="button" className={catalogScope === "offers" ? "chip-button active" : "chip-button"} onClick={() => setCatalogScope("offers")}>Offers</button>
                </div>
                <div className="catalog-search-sheet-meta">
                  <span className="small-label">{normalizedSearch ? "Ranked results" : "Indexed products"}</span>
                  <strong>{indexedSearchProducts.length} item{indexedSearchProducts.length === 1 ? "" : "s"}</strong>
                </div>
                <div className="catalog-search-sheet-results">
                  {indexedSearchProducts.length > 0 ? <PaginatedList searchable={false} resetKey={normalizedSearch} items={indexedSearchProducts} getKey={item=>item.key} renderItem={(item) => {
                    const product = resolveCatalogProduct(item);
                    return <button key={`indexed-${item.key}`} type="button" className="search-suggestion-item catalog-search-sheet-item" onClick={() => applyIndexedSearch(item)}>
                      <span className="catalog-result-heading"><strong>{item.displayName}</strong>{product.isSeasonal ? <em>Seasonal</em> : null}{product.offerLabel || product.offerPrice ? <em>Offer</em> : null}</span>
                      <span>MRP {product.mrp || "—"} / {product.brand || "Unbranded"} / {product.subCategory || product.category || "General"}</span>
                      <span className="catalog-result-prices">Sale {productSalePrice(product).toFixed(2)}{isPurchase?` / Purchase ${productPurchasePrice(product).toFixed(2)} / Margin ${productMargin(product).toFixed(2)}`:""}{product.offerLabel?` / ${product.offerLabel}`:""}</span>
                    </button>;
                  }}/> : <div className="search-suggestion-item empty-suggestion"><strong>No matching product found</strong><span>Try a broader name, barcode, or brand.</span></div>}
                </div>
              </div>
            </div> : null}

            {completedOrder && typeof document !== "undefined" ? createPortal(<div data-workspace={props.stockWorkspace||props.orderDocumentOnly?"new":"old"} className="cart-overlay checkout-modal-overlay bill-modal-overlay" onClick={() => setCompletedOrder(null)}>
              <div className="cart-sheet checkout-modal-sheet bill-modal-sheet" onClick={(e) => e.stopPropagation()}>
                <div className="cart-head">
                  <div>
                    <span className="eyebrow">{completedOrder.kind === "purchase" ? "Purchase Bill" : "Sales Bill"}</span>
                    <h3>{completedOrder.orderId}</h3>
                  </div>
                  <button type="button" className="ghost-button" onClick={() => setCompletedOrder(null)}>Back</button>
                </div>
                <div className="payment-meta-grid">
                  <div><span className="small-label">Document</span><strong>{completedOrder.kind === "purchase" ? "PO / Tax invoice ready" : "SO / Tax invoice ready"}</strong></div>
                  <div><span className="small-label">Download</span><strong>{completedOrderBillAsset?.orderId === completedOrder.orderId ? "Saved to device" : "Preparing PDF..."}</strong></div>
                  <div><span className="small-label">Share</span><strong>WhatsApp or PDF</strong></div>
                </div>
                <div className="cart-actions top-gap">
                  {completedPurchaseGroup ? <button
                    type="button"
                    className="ghost-button"
                    onClick={() => completedOrderBillAsset?.orderId === completedPurchaseGroup.id
                      ? void shareInvoicePdfFile(completedOrderBillAsset.fileName, completedOrderBillAsset.blob, `Purchase invoice ${completedPurchaseGroup.id}`)
                      : void sharePurchaseInvoicePdf(snapshot, completedPurchaseGroup)}
                  >WhatsApp Share</button> : null}
                  {completedPurchaseGroup ? <button
                    type="button"
                    className="ghost-button"
                    onClick={() => completedOrderBillAsset?.orderId === completedPurchaseGroup.id
                      ? downloadBlobFile(completedOrderBillAsset.fileName, completedOrderBillAsset.blob)
                      : void downloadPurchaseInvoicePdf(snapshot, completedPurchaseGroup)}
                  >Download PDF</button> : null}
                  {completedPurchaseGroup ? <button type="button" className="primary-button" onClick={() => void printPurchaseInvoice(snapshot, completedPurchaseGroup)}>Open Bill</button> : null}
                  {completedSalesGroup ? <button
                    type="button"
                    className="ghost-button"
                    onClick={() => completedOrderBillAsset?.orderId === completedSalesGroup.id
                      ? void shareInvoicePdfFile(completedOrderBillAsset.fileName, completedOrderBillAsset.blob, `Sales invoice ${completedSalesGroup.id}`)
                      : void shareSalesInvoicePdf(snapshot, completedSalesGroup)}
                  >WhatsApp Share</button> : null}
                  {completedSalesGroup ? <button
                    type="button"
                    className="ghost-button"
                    onClick={() => completedOrderBillAsset?.orderId === completedSalesGroup.id
                      ? downloadBlobFile(completedOrderBillAsset.fileName, completedOrderBillAsset.blob)
                      : void downloadSalesInvoicePdf(snapshot, completedSalesGroup)}
                  >Download PDF</button> : null}
                  {completedSalesGroup ? <button type="button" className="primary-button" onClick={() => void printSalesInvoice(snapshot, completedSalesGroup)}>Open Tax Invoice</button> : null}
                </div>
              </div>
            </div>, document.body) : null}

            {props.salesControlsToken?<div className="sales-person-filter" role="group" aria-label="Sales price categories"><button type="button" className={catalogScope!=="special"?"primary-button":"ghost-button"} onClick={()=>{setCatalogScope("all");setCategoryBrowse(false);setActiveDivision("");setActiveDepartment("");setActiveSection("");setSearch("");}}>All products</button><button type="button" className={catalogScope==="special"?"primary-button":"ghost-button"} onClick={()=>{setCatalogScope("special");setActiveDivision("");setActiveDepartment("");setActiveSection("");setSearch("");}}>Special Prices ({specialPrices.filter(offer=>offer.active&&Date.parse(offer.expiresAt)>Date.now()).length})</button></div>:null}
            {showingCategoryLanding ? <div className="category-section">
              <div className="category-section-head">
                <div>
                  <span className="small-label">Categories</span>
                  <h3>Choose a category</h3>
                </div>
              </div>
              <div className="category-grid">
                <button type="button" className="category-card" onClick={()=>{setCategoryBrowse(false);setActiveDivision("");setActiveDepartment("");setActiveSection("");}}><div className="category-card-thumb">All</div><div className="category-card-copy"><strong>All articles</strong><span>{products.length} articles across categories</span></div></button>
                {divisions.map((division) => {
                  const divisionProducts = products.filter((item) => productCategoryLabel(item) === division);
                  const sample = divisionProducts[0];
                  const initials = division
                    .split(" ")
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((item) => item[0]?.toUpperCase() || "")
                    .join("") || "CT";
                  return (
                    <button key={division} type="button" className="category-card" onClick={() => { setCategoryBrowse(false);setActiveDivision(division); setActiveDepartment(""); setActiveSection(""); }}>
                      <div className="category-card-thumb">{initials}</div>
                      <div className="category-card-copy">
                        <strong>{division}</strong>
                        <span>{divisionProducts.length} product{divisionProducts.length === 1 ? "" : "s"}</span>
                        <p>{sample?.department || "Browse this category"}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div> : <>
            <div className="catalog-subhead">
                <button className="ghost-button" type="button" onClick={() => { setCategoryBrowse(!normalizedSearch);setActiveDivision(""); setActiveDepartment(""); setActiveSection(""); setSearch(""); }}>{normalizedSearch ? "Clear search" : "Back to categories"}</button>
                <div className="chip-row chip-row-scroll">
                  <button type="button" className={activeDivision === "" ? "chip-button active" : "chip-button"} onClick={() => { setCategoryBrowse(false);setActiveDivision(""); setActiveDepartment(""); setActiveSection(""); }}>All</button>
                  {divisions.map((division) => (
                    <button key={division} type="button" className={division === activeDivision ? "chip-button active" : "chip-button"} onClick={() => { setCategoryBrowse(false);setActiveDivision(division); setActiveDepartment(""); setActiveSection(""); }}>
                      {division}
                    </button>
                  ))}
              </div>
            </div>

            {<nav className="table-pagination" aria-label="Article pages"><button type="button" className="ghost-button" disabled={currentCatalogPage<=1} onClick={()=>setNewCatalogPage(currentCatalogPage-1)}>Previous articles</button><span>Page {currentCatalogPage} of {Math.max(1,Math.ceil(catalogProducts.length/10))} / 10 articles per page</span><button type="button" className="ghost-button" disabled={currentCatalogPage*10>=catalogProducts.length} onClick={()=>setNewCatalogPage(currentCatalogPage+1)}>Next articles</button></nav>}
            <div className="catalog-grid">
              {shownCatalogProducts.map((item) => {
                const product = resolveCatalogProduct(item);
                const sizes=[...new Set(item.variants.map(normalizeStaplesWeightLabel))];
                const sizeVariants=item.variants.filter(v=>normalizeStaplesWeightLabel(v)===normalizeStaplesWeightLabel(product));
                const stockFor=(v:typeof product)=>orderForm.warehouseId?getWarehouseStock(v.sku,orderForm.warehouseId):getAvailableStock(v.sku);
                const byPrice=new Map<number,typeof sizeVariants>();
                for(const variant of sizeVariants){
                  const price=Number(variant.mrp||0);
                  const group=byPrice.get(price)||[];
                  group.push(variant);
                  byPrice.set(price,group);
                }
                const sources=byPrice.get(Number(product.mrp||0))||[];
                const preferred=(variants:typeof sizeVariants)=>variants.find(v=>v.sku===product.sku)||variants.find(v=>stockFor(v)>0)||variants[0];
                const selected=cartLines.some(line=>line.productSku===product.sku);
                const outOfStock=!isPurchase&&stockFor(product)<=0;
                const stockedWarehouses=warehouses.map(w=>({id:w.id,quantity:getWarehouseStock(product.sku,w.id)})).filter(w=>w.quantity>0);
                const metaLabelSource = product.brand || product.shortName || product.unit;
                const normalizedName = item.displayName.trim().toLowerCase();
                const metaLabel = metaLabelSource && metaLabelSource.trim().toLowerCase() !== normalizedName
                  ? metaLabelSource
                  : product.sku;
                const cardQuantity = cartLines.find((line) => line.productSku === product.sku)?.quantity || 1;
                const initials = item.displayName
                  .split(" ")
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((item) => item[0]?.toUpperCase() || "")
                  .join("") || "PR";
                return (
                  <div key={item.key} className={selected ? "product-card selected" : "product-card"} onClick={() => selectProduct(product)}>
                    <div className="product-card-main">
                    <div className="product-thumb">{initials}</div>
                    <div className="product-card-copy">
                    <div className="product-card-top">
                      <span className="eyebrow">{product.division || "General"}</span>
                      <strong>{catalogCardTitle(item, product)}</strong>
                      {specialPrice(product.sku)||product.isSeasonal||product.offerLabel||product.offerPrice?<span className="product-promo-badge">{specialPrice(product.sku)?.title||product.offerLabel||(product.isSeasonal?"Seasonal":"Offer")}</span>:null}
                    </div>
                    <div className="product-meta compact">
                      <span>{metaLabel}</span>
                      <span>{normalizeStaplesWeightLabel(product)}</span>
                      {product.piecesPerBox ? <span className="product-box-pack">1 box = {product.piecesPerBox} {product.piecesPerBox === 1 ? "piece" : "pieces"}</span> : null}
                    </div>
                    {item.familyKey&&<div className="catalog-pack-picker" onClick={e=>e.stopPropagation()}>
                      <label hidden={sizes.length<2}>Size / weight
                        <select aria-label="Article size / weight" value={normalizeStaplesWeightLabel(product)} onChange={e=>{
                          const next=preferred(item.variants.filter(v=>normalizeStaplesWeightLabel(v)===e.target.value));
                          if(next)setCatalogFamilyVariant(item.familyKey||'',next.sku);
                        }}>{sizes.map(size=><option key={size} value={size}>{size}</option>)}</select>
                      </label>
                      {byPrice.size>1&&<label aria-label="MRP stock split">MRP
                        <select aria-label="Article MRP variant" value={product.sku} onChange={e=>setCatalogFamilyVariant(item.familyKey||'',e.target.value)}>
                          {Array.from(byPrice,([price,variants])=>{
                            const choice=preferred(variants);
                            return <option key={price} value={choice.sku}>{price>0?'MRP '+price.toFixed(2):'MRP pending'}{variants.length===1?' / '+stockFor(choice)+' units':''}</option>;
                          })}
                        </select>
                      </label>}
                      {sources.length>1&&<div role="group" aria-label="Stock entries" className="catalog-stock-entries">
                        <span>Choose stock for this pack</span>
                        {sources.map((v,i)=><button key={v.sku} type="button" aria-pressed={v.sku===product.sku}
                          onClick={()=>setCatalogFamilyVariant(item.familyKey||'',v.sku)}>
                          Stock {i+1}<strong>{stockFor(v).toLocaleString('en-IN')} units</strong>
                        </button>)}
                      </div>}
                    </div>}
                    <div className="product-pricing compact">
                      {isPurchase?<strong>{`PUR ${getLastPurchaseRate(product).toFixed(2)}`}</strong>:null}
                      <span>{Number(product.mrp || 0) > 0 ? `MRP ${Number(product.mrp).toFixed(2)}` : "MRP pending"}</span>
                    </div>
                    <div className="product-footer stacked">
                      {outOfStock?<span className="stock-out-badge" role="status">Out of stock</span>:null}
                      <span className="product-inline-stock">{orderForm.warehouseId?getWarehouseLabel(orderForm.warehouseId):'All warehouses'} available: {stockFor(product).toLocaleString('en-IN')}</span>
                      {!orderForm.warehouseId&&stockedWarehouses.length>1&&<div className="product-stock-chips">
                        {stockedWarehouses.map(w=><span key={w.id} className="stock-chip">{getWarehouseLabel(w.id)} {w.quantity}</span>)}
                      </div>}
                    </div>
                    </div>
                    </div>
                    <div className="product-action-row">
                      <button type="button" className="qty-button" onClick={(e) => { e.stopPropagation(); adjustProductQuantity(product, -1); }}>-</button>
                      <div className="qty-pill">{cardQuantity}</div>
                      <button type="button" className="qty-button" onClick={(e) => { e.stopPropagation(); adjustProductQuantity(product, 1); }}>+</button>
                      <button type="button" className="add-button" onClick={(e) => { e.stopPropagation(); addProductToOrder(product); }}>
                        {selected ? "Added" : "Add"}
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredProducts.length === 0 ? <div className="empty-card">No products matched the search.</div> : null}
            </div>
            </>}

            {cartLines.length > 0 && !cartOpen && !ratePopup ? <button type="button" className="floating-checkout-button" onClick={() => setCartOpen(true)}>
              <strong>Checkout</strong>
              <span>{cartLines.length} product{cartLines.length === 1 ? "" : "s"} · Total {cartTotal.toFixed(2)}</span>
            </button> : null}
            {stockApprovalDraft&&props.salesControlsToken&&<StockApprovalDialog token={props.salesControlsToken} cartId={reservation.id} bookingContext={stockApprovalContext} lines={stockApprovalDraft} onClose={()=>setStockApprovalDraft(null)}/>}
            {ratePopup && typeof document !== "undefined" ? createPortal(<div data-workspace={props.stockWorkspace||props.orderDocumentOnly?"new":"old"} className="cart-overlay rate-popup-overlay" onClick={() => setRatePopup(null)}>
              <div ref={ratePopupSheetRef} className="cart-sheet rate-popup-sheet" onClick={(e) => e.stopPropagation()}>
                <div className="cart-head">
                  <div>
                    <span className="eyebrow">Rate Entry</span>
                    <h3>{productDisplayLabel(ratePopup.product)}</h3>
                  </div>
                  <button type="button" className="ghost-button" onClick={() => setRatePopup(null)}>Back</button>
                </div>
                {!isPurchase?<p className="message">{props.salesControlsToken ? "Available to book" : "Available"}: {getLineAvailableStock(ratePopup.product.sku,popupWarehouse)}</p>:null}
                {stockAlternative?<div className="message success"><p>This legacy article has no available stock. A matching barcode/MRP variant is available.</p><button type="button" className="ghost-button" onClick={()=>{const quantity=ratePopup.quantity;selectProduct(stockAlternative);setRatePopup(next=>next?{...next,quantity}:next);}}>Use stocked variant - MRP {Number(stockAlternative.mrp).toFixed(2)}</button></div>:null}
                {ratePopup.specialPriceId?<p className="message success">SM Special Price - {specialPrices.find(offer=>offer.id===ratePopup.specialPriceId)?.title}. Fixed unit rate; no extra CD/TOD discount.</p>:null}

                {(() => {
                  const taxPreview = calculateLineTotals(ratePopup.quantity, ratePopup.rate, ratePopup.gstRate, ratePopup.taxMode);
                  const subsidyPreview = isPurchase ? { cdAmount: "0.00", todAmount: "0.00" } : calculateCdTodBreakdown(ratePopup.quantity, ratePopup.rate, ratePopup.cdTodRate);
                  const finalPreviewAmount = (Math.max(0, Number(taxPreview.totalAmount || 0) - Number(subsidyPreview.cdAmount || 0) - Number(subsidyPreview.todAmount || 0))).toFixed(2);
                  const popupMrpDiscount = mrpDiscountPercent(ratePopup.product, Number(ratePopup.cdTodRate || ratePopup.rate || 0));
                  return <>
                <div className="cart-line">
                  {isPurchase?<div>
                    <span className="small-label">Last Purchase Rate</span>
                    <strong>{ratePopup.lastRate > 0 ? ratePopup.lastRate : "No history"}</strong>
                  </div>:null}
                  <div>
                    <span className="small-label">Division</span>
                    <strong>{ratePopup.product.division || "General"}</strong>
                  </div>
                  {!isPurchase ? <div>
                    <span className="small-label">Available Qty</span>
                    <strong>{popupWarehouse ? `${getLineAvailableStock(ratePopup.product.sku, popupWarehouse)} at ${getWarehouseLabel(popupWarehouse)}` : `${getLineAvailableStock(ratePopup.product.sku,"")} total`}</strong>
                  </div> : null}
                </div>
                <div className="cart-edit-grid">
                  <label data-error-key="quantity" className={Number(ratePopup.quantity || 0) <= 0 ? "field-error" : ""}>
                    Enter Qty
                    <input type="number" step="any" value={ratePopup.quantity} onChange={(e) => setRatePopup((current) => current ? { ...current, quantity: e.target.value } : current)} />
                  </label>
                  {(props.salesControlsToken||props.stockWorkspace)&&needsStockRequest(ratePopup.product.sku,Number(ratePopup.quantity),popupWarehouse)?<div className="stock-approval-actions"><button type="button" className="primary-button" disabled={reservation.busy||Number(ratePopup.quantity)<=0} onClick={()=>void requestPopupStock()}>Request stock approval from SM</button>{props.salesControlsToken&&<button type="button" className="ghost-button" onClick={()=>void askSmStock(true)}>Notify when stock arrives</button>}{reservation.strictStock&&<p>For shortages, request SM approval before booking.</p>}{reservation.error&&<p className="message error" role="alert">{reservation.error}</p>}</div>:null}
                  <label data-error-key="rate" className={Number(ratePopup.rate || 0) <= 0 ? "field-error" : ""}>
                    Enter Rate
                    <input type="number" step="any" value={ratePopup.rate} readOnly={Boolean(ratePopup.specialPriceId)} onChange={(e) => setRatePopup((current) => current ? { ...current, rate: e.target.value, confirmHighRate: false } : current)} />
                  </label>
                  {isPurchase ? <label data-error-key="mrp" className={Number(ratePopup.mrp || 0) <= 0 || Number(ratePopup.mrp || 0) < Number(ratePopup.rate || 0) ? "field-error" : ""}>
                    Product MRP
                    <input type="number" step="any" min={ratePopup.rate || "0"} value={ratePopup.mrp} onChange={(e) => setRatePopup((current) => current ? { ...current, mrp: e.target.value } : current)} placeholder="From pack / supplier invoice" />
                  </label> : null}
                  {!isPurchase ? <label data-error-key="cdTodRate" className={Number(ratePopup.cdTodRate || 0) <= 0 || Number(ratePopup.cdTodRate || 0) > Number(ratePopup.rate || 0) ? "field-error" : ""}>
                    CD/TOD Rate
                    <input type="number" step="any" min="0.01" value={ratePopup.cdTodRate} readOnly={Boolean(ratePopup.specialPriceId)} onChange={(e) => setRatePopup((current) => current ? { ...current, cdTodRate: e.target.value } : current)} />
                  </label> : null}
                </div>
                <div className="cart-edit-grid">
                  <label>
                    GST Rate
                    <select value={ratePopup.gstRate === "NA" ? "0" : ratePopup.gstRate} onChange={(e) => setRatePopup((current) => current ? { ...current, gstRate: e.target.value as GstRateInput, taxMode: current.taxMode === "NA" ? "Exclusive" : current.taxMode } : current)}>
                      <option value="0">0%</option>
                      <option value="5">5%</option>
                      <option value="12">12%</option>
                      <option value="18">18%</option>
                      <option value="40">40%</option>
                    </select>
                  </label>
                  <label>
                    Calculation
                    <select value={ratePopup.taxMode === "NA" ? "Exclusive" : ratePopup.taxMode} onChange={(e) => setRatePopup((current) => current ? { ...current, taxMode: e.target.value as TaxModeInput } : current)}>
                      <option value="Exclusive">GST Extra</option>
                      <option value="Inclusive">GST Included</option>
                    </select>
                  </label>
                </div>
                <div className="payment-meta-grid top-gap">
                  <div><span className="small-label">MRP</span><strong>{Number(isPurchase ? ratePopup.mrp : ratePopup.product.mrp || 0) > 0 ? Number(isPurchase ? ratePopup.mrp : ratePopup.product.mrp).toFixed(2) : "Pending"}</strong></div>
                  {!isPurchase ? <div><span className="small-label">Off MRP</span><strong>{popupMrpDiscount !== null ? `${popupMrpDiscount.toFixed(1)}%` : "—"}</strong></div> : null}
                  <div><span className="small-label">Taxable</span><strong>{taxPreview.taxableAmount}</strong></div>
                  <div><span className="small-label">GST</span><strong>{taxPreview.gstAmount}</strong></div>
                  {!isPurchase ? <div><span className="small-label">CD</span><strong>{subsidyPreview.cdAmount}</strong></div> : null}
                  {!isPurchase ? <div><span className="small-label">TOD</span><strong>{subsidyPreview.todAmount}</strong></div> : null}
                  <div><span className="small-label">Final Amount</span><strong>{isPurchase ? taxPreview.totalAmount : finalPreviewAmount}</strong></div>
                </div>
                {isPurchase && ratePopup.lastRate > 0 && Number(ratePopup.rate || 0) > ratePopup.lastRate ? <div className="rate-warning-box">
                  Entered rate is higher than the last purchase rate. This will be reported to admin and added to the purchase-order notes for warehouse and accounts.
                </div> : null}

                <div className="cart-actions">
                  <button type="button" className="ghost-button" onClick={() => confirmProductRate({ openCart: false })}>Add &amp; continue shopping</button>
                  <button type="button" className="ghost-button" onClick={() => setRatePopup(null)}>Cancel</button>
                  <button type="button" className="primary-button" onClick={() => confirmProductRate({ openCart: true })}>
                    {isPurchase
                      ? (ratePopup.lastRate > 0 && Number(ratePopup.rate || 0) > ratePopup.lastRate && ratePopup.confirmHighRate ? "Confirm & open cart" : "Add & open cart")
                      : "Add & open cart"}
                  </button>
                </div>
                </>;
                })()}
              </div>
            </div>, document.body) : null}
            {cartOpen && cartLines.length > 0 && typeof document !== "undefined" ? createPortal(<div data-workspace={props.stockWorkspace||props.orderDocumentOnly?"new":"old"} className="cart-overlay checkout-modal-overlay" onClick={() => setCartOpen(false)}>
              <div ref={checkoutSheetRef} className="cart-sheet checkout-modal-sheet" onClick={(e) => e.stopPropagation()}>
                <div className="cart-head">
                  <div>
                    <span className="eyebrow">{cartStepTitle}</span>
                    <h3>{cartLines.length} product cart</h3>
                  </div>
                  <div className="checkout-cart-tools">{holdButton}<button type="button" className="ghost-button" onClick={checkoutBack}>Back</button></div>
                </div>
                {props.salesControlsToken&&cartLines.some(line=>needsStockRequest(line.productSku,Number(line.quantity),orderForm.warehouseId||""))&&<div className="stock-approval-actions"><button type="button" className="primary-button" disabled={reservation.busy||submittingCart} onClick={()=>openStockApproval(cartLines.map(line=>({productSku:line.productSku,quantity:Number(line.quantity)})))}>Request stock approval from SM</button>{reservation.strictStock&&<p>For shortages, request SM approval before booking.</p>}{reservation.error&&<p className="message error" role="alert">{reservation.error}</p>}</div>}
                <div className="checkout-progress" aria-label="Checkout progress">
                  {checkoutSteps.map((step, index) => (
                    <span key={step.key} className={cartStep === step.key ? "active" : ""}>
                      {index + 1}. {step.label}
                    </span>
                  ))}
                </div>
                {cartStep === "cart" ? <>
                <div className="stack-list">
                  {cartLines.map((line,index) => {
                    const product=cartProductIndex.get(line.productSku);
                    const issue=lineIssue(line);
                    if(!product)return <article key={line.productSku} className="list-card cart-product-line" tabIndex={-1} data-product-sku={line.productSku} data-cart-issue="article">
                      <strong>Cart item {index+1} &middot; Qty {line.quantity} &middot; Rate {line.rate}</strong>
                      <div className="cart-line-issue">{issue?.message}</div>
                      <button type="button" className="ghost-button danger-button" onClick={()=>setCartLines(lines=>lines.filter(item=>item.productSku!==line.productSku))}>Remove</button>
                    </article>;
                    return <article tabIndex={-1} className="list-card cart-product-line" data-cart-issue={issue?.field} data-product-sku={line.productSku} key={line.productSku}>
                    <div className="cart-product-overview">
                      <div className="payment-update-head">
                        <div><strong>{productDisplayLabel(product)}</strong><p>{product.division} / {product.section}</p></div>
                        {issue?.field!=="approval"&&<button type="button" className="ghost-button danger-button" disabled={!!cartAction} onClick={() => props.stockWorkspace?void resolveBlockedItem(line,"skip"):setCartLines((current) => current.filter((item) => item.productSku !== line.productSku))}>Remove</button>}
                      </div>
                      {!isPurchase ? <div className="cart-line cart-product-stock">
                        <div>
                          <span className="small-label">Available Qty</span>
                          <strong>{getLineAvailableStock(line.productSku, orderForm.warehouseId || "")}</strong>
                        </div>
                        <div>
                          <span className="small-label">Warehouse</span>
                          <strong>{orderForm.warehouseId ? getWarehouseLabel(orderForm.warehouseId) : "All"}</strong>
                        </div>
                      </div> : null}
                    </div>
                    {issue&&<div className="cart-line-issue" role="status">{issue.message}</div>}
                    {issue?.field==="approval"?stockChoices(line):props.stockWorkspace&&latestRequest(line)?.status==="Pending"&&Number(wantedFor(line))>Number(line.quantity)?
                      <div className="cart-line-issue">SM approval pending for {wantedFor(line)} units. Proceed will book only {line.quantity}.{stockChoices(line)}</div>:null}
                    <div className="cart-product-details">
                      <div className="payment-meta-grid cart-product-values">
                        {props.stockWorkspace?<div className="v2-stock-request"><label>Wanted quantity<input type="number" min="0" step="any" value={wantedFor(line)} onChange={e=>setWantedQuantities(v=>({...v,[line.productSku]:e.target.value}))}/></label>{issue?.field!=="approval"&&needsStockRequest(line.productSku,Number(wantedFor(line)),orderForm.warehouseId||"")&&<button type="button" className="ghost-button" disabled={submittingCart} onClick={()=>void props.stockWorkspace!.request(line.productSku,Number(wantedFor(line)))}>Request extra quantity from SM</button>}</div>:null}
                        <label>Qty<input type="number" aria-invalid={issue?.field==="quantity"||undefined} step="any" value={line.quantity} onChange={(e) => updateCartLineQuantity(line.productSku, e.target.value)} /></label>
                        <div><span className="small-label">MRP</span><strong>{Number(isPurchase ? line.mrp : product.mrp || 0) > 0 ? Number(isPurchase ? line.mrp : product.mrp).toFixed(2) : "Pending"}</strong></div>
                        <div><span className="small-label">Rate</span><strong>{Number(line.rate || 0).toFixed(2)}</strong></div>
                        {!isPurchase ? <div><span className="small-label">CD/TOD Rate</span><strong>{Number(line.cdTodRate || 0).toFixed(2)}</strong></div> : null}
                        {!isPurchase ? <div><span className="small-label">Off MRP</span><strong>{mrpDiscountPercent(product, Number(line.cdTodRate || line.rate || 0)) !== null ? `${mrpDiscountPercent(product, Number(line.cdTodRate || line.rate || 0))!.toFixed(1)}%` : "—"}</strong></div> : null}
                        <label>GST<select value={line.gstRate === "NA" ? "0" : line.gstRate} onChange={(e) => updateCartLineTax(line.productSku, { gstRate: e.target.value as GstRateInput })} disabled={billTaxOverride.enabled}><option value="0">0%</option><option value="5">5%</option><option value="12">12%</option><option value="18">18%</option><option value="40">40%</option></select></label>
                        <label>Calculation<select value={line.taxMode === "NA" ? "Exclusive" : line.taxMode} onChange={(e) => updateCartLineTax(line.productSku, { taxMode: e.target.value as TaxModeInput })} disabled={billTaxOverride.enabled}><option value="Exclusive">GST Extra</option><option value="Inclusive">GST Included</option></select></label>
                        <div><span className="small-label">Taxable</span><strong>{Number(line.taxableAmount || 0).toFixed(2)}</strong></div>
                        <div><span className="small-label">GST Amt</span><strong>{Number(line.gstAmount || 0).toFixed(2)}</strong></div>
                        {!isPurchase ? <div><span className="small-label">CD</span><strong>{getCartLineCdAmount(line).toFixed(2)}</strong></div> : null}
                        {!isPurchase ? <div><span className="small-label">TOD</span><strong>{getCartLineTodAmount(line).toFixed(2)}</strong></div> : null}
                        <div><span className="small-label">Line total</span><strong>{getCartLineTotal(line).toFixed(2)}</strong></div>
                      </div>
                      <div className="cart-product-flags">
                        {isPurchase && Number(line.previousRate || 0) > 0 && Number(line.rate || 0) > Number(line.previousRate || 0) ? <div className="rate-warning-box">Rate flag: purchase rate {Number(line.rate || 0).toFixed(2)} is higher than last purchase {Number(line.previousRate || 0).toFixed(2)}.</div> : null}

                        {!isPurchase && getProbationaryQuantity(line) > 0 ? <div className="rate-warning-box">Stock flag: requested qty {Number(line.quantity || 0)} exceeds available qty {getLineAvailableStock(line.productSku, orderForm.warehouseId || "")}. Extra {getProbationaryQuantity(line)} will go to probationary sales after confirmation.</div> : null}
                        {billTaxOverride.enabled ? <div className="message success">Whole bill tax override is active for all products in this cart.</div> : null}
                      </div>
                    </div>
                  </article>;})}
                </div>
                <div className="cart-edit-grid">
                  {isPurchase ? <>
                  <label className="wide-field supplier-search-field">
                    Search Saved Supplier
                    <div className="search-box">
                      <input
                        value={partySearch}
                        onChange={(e) => { setPartySearch(e.target.value); setPartySuggestionOpen(true); }}
                        onFocus={() => setPartySuggestionOpen(true)}
                        onBlur={() => window.setTimeout(() => setPartySuggestionOpen(false), 120)}
                        placeholder="Type saved supplier name, GST, city, or mobile"
                      />
                      {partySuggestionOpen ? <div className="search-suggestion-list">
                        {partySuggestions.length > 0 ? partySuggestions.map((party) => <button key={party.id} type="button" className="search-suggestion-item" onMouseDown={() => selectSavedParty(party)}>
                          <strong>{party.contactPerson.trim() ? `${party.name} (${party.contactPerson.trim()})` : party.name}</strong>
                          <span>{party.gstNumber || "GST pending"} / {party.mobileNumber || "Mobile pending"} / {party.city || "City pending"}</span>
                        </button>) : <div className="search-suggestion-item empty-suggestion"><strong>No saved supplier found</strong><span>Create supplier first from Parties.</span></div>}
                      </div> : null}
                    </div>
                  </label>
                  <label data-error-key="supplierId" className={cartErrors.supplierId ? "field-error" : ""}>
                    Supplier
                    <select value={orderForm.supplierId} onChange={(e) => { setCartErrors((current) => ({ ...current, supplierId: false })); const selected = parties.find((party) => party.id === e.target.value); if (selected) setPartySearch(selected.name); setOrderForm((current: any) => ({ ...current, supplierId: e.target.value, locationAddress: selected?.deliveryAddress || selected?.address || "", locationCity: selected?.deliveryCity || selected?.city || "" })); }}>
                      {renderOptions(parties)}
                    </select>
                  </label>
                  </> : <div className="list-card">
                    <span className="small-label">Customer</span>
                    <strong>{selectedParty?.name || "Not selected"}</strong>
                    <span>{selectedParty?.gstNumber || "GST pending"} / {selectedParty?.mobileNumber || "Mobile pending"} / {selectedParty?.city || "City pending"}</span>
                  </div>}
                  <label data-error-key="warehouseId" className={cartErrors.warehouseId ? "field-error" : ""}>
                    {isPurchase ? "Delivery To" : "Dispatch From"}
                    <select value={orderForm.warehouseId} onChange={(e) => { const nextWarehouseId = e.target.value; setCartErrors((current) => ({ ...current, warehouseId: false })); setOrderForm((current: any) => isPurchase ? ({ ...current, warehouseId: nextWarehouseId }) : ({ ...current, warehouseId: nextWarehouseId, stockApprovalRequested: false, availableStockAtOrder: "0" })); if (!isPurchase) updateSalesCartStockState(nextWarehouseId); }}>
                      {renderWarehouseOptions(warehouses)}
                    </select>
                  </label>
                  <label className="wide-field">
                    Notes
                    <input value={orderForm.note} onChange={(e) => setOrderForm((current: any) => ({ ...current, note: e.target.value }))} placeholder={isPurchase ? "Delivery or supplier note" : "Delivery or customer note"} />
                  </label>
                </div>
                <div className="cart-line">
                  <div>
                    <span className="small-label">{isPurchase ? "Warehouse" : "Customer"}</span>
                    <strong>{isPurchase ? (warehouses.find((item) => item.id === orderForm.warehouseId)?.name || "Select destination") : (parties.find((item) => item.id === orderForm.shopId)?.name || "Select customer")}</strong>
                  </div>
                  {!isPurchase ? <div>
                    <span className="small-label">Dispatch stock</span>
                    <strong>{orderForm.warehouseId ? `${cartLines.reduce((sum, line) => sum + getLineAvailableStock(line.productSku, orderForm.warehouseId || ""), 0)} units visible` : "Select warehouse"}</strong>
                  </div> : null}
                  <div>
                    <span className="small-label">Total</span>
                    <strong>{cartTotal.toFixed(2)}</strong>
                  </div>
                  <div>
                    <span className="small-label">Total weight</span>
                    <strong>{totalWeightKg.toFixed(2)} kg</strong>
                  </div>
                </div>
                <div className="cart-actions">
                  <button type="button" className="ghost-button danger-button" onClick={clearCartDraft}>Clear cart</button>
                  <button type="button" className="primary-button" disabled={!!cartAction} onClick={() => { if (validateCartStep()) setCartStep("payment"); }}>Proceed</button>
                </div>
                </> : cartStep === "payment" ? <>
                <div className="cart-edit-grid">
                  <label className="wide-field">
                    Entry Date
                    <input type="date" value={checkoutDate} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setCheckoutDate(e.target.value)} />
                  </label>
                  {isPurchase && <label data-error-key="paymentMode" className={cartErrors.paymentMode ? "field-error" : ""}>
                    Payment Method
                    <select value={orderForm.paymentMode} onChange={(e) => { setCartErrors((current) => ({ ...current, paymentMode: false })); setOrderForm((current: any) => ({ ...current, paymentMode: e.target.value as PaymentMode | "" })); }}>
                      <option value="">Select</option>
                      {paymentMethods.map((method) => <option key={method.code} value={method.code}>{method.code}</option>)}
                    </select>
                  </label>}
                  {!isPurchase || orderForm.paymentMode === "Cash" ? <label data-error-key="cashTiming" className={cartErrors.cashTiming ? "field-error" : ""}>
                    Cash Timing
                    <select required value={orderForm.cashTiming || ""} onChange={(e) => { setCartErrors((current) => ({ ...current, cashTiming: false })); setOrderForm((current: any) => ({ ...current, cashTiming: e.target.value })); }}>
                      <option value="">Select</option>
                      <option>In Hand</option>
                      <option>At Delivery</option>
                      {!isPurchase ? <option>Later</option> : null}
                    </select>
                  </label> : null}
                  <label data-error-key="deliveryMode" className={cartErrors.deliveryMode ? "field-error" : ""}>
                    Delivery Mode
                    <select required value={orderForm.deliveryMode} onChange={(e) => { setCartErrors((current) => ({ ...current, deliveryMode: false })); setOrderForm((current: any) => ({ ...current, deliveryMode: e.target.value })); }}>
                      {isPurchase && <option value="">Select</option>}
                      {isPurchase ? <><option>Dealer Delivery</option><option>Self Collection</option></> : <><option>Delivery</option><option>Self Collection</option></>}
                    </select>
                  </label>
                  <label className="wide-field">
                    Saved address
                    <input value={[selectedParty?.address, selectedParty?.city].filter(Boolean).join(", ")} readOnly />
                  </label>
                  <label className="wide-field">
                    Run address
                    <div className="inline-input-action">
                      <input value={liveAddressText} onChange={(e) => setOrderForm((current: any) => ({ ...current, locationAddress: e.target.value, location: current.location ? { ...current.location, address: e.target.value, label: [e.target.value, current.locationCity || ""].filter(Boolean).join(", ") || current.location.label } : current.location }))} placeholder={selectedParty?.deliveryAddress || selectedParty?.address || "Enter current address"} />
                      <button type="button" className="ghost-button" onClick={markCurrentLocation}>Mark current location</button>
                    </div>
                  </label>
                  <label>
                    City
                    <input value={liveCityText} onChange={(e) => setOrderForm((current: any) => ({ ...current, locationCity: e.target.value, location: current.location ? { ...current.location, city: e.target.value, label: [current.locationAddress || "", e.target.value].filter(Boolean).join(", ") || current.location.label } : current.location }))} placeholder={selectedParty?.deliveryCity || selectedParty?.city || "City"} />
                  </label>
                  <label className="checkbox-line wide-field">
                    <input type="checkbox" checked={billTaxOverride.enabled} onChange={(e) => {
                      const enabled = e.target.checked;
                      setBillTaxOverride((current) => ({ ...current, enabled }));
                      if (!enabled) return;
                      applyBillTaxToAllLines(billTaxOverride.gstRate, billTaxOverride.taxMode);
                    }} />
                    Override GST calculation for the whole bill
                  </label>
                  {billTaxOverride.enabled ? <>
                    <label>
                      GST Rate
                      <select value={billTaxOverride.gstRate === "NA" ? "0" : billTaxOverride.gstRate} onChange={(e) => {
                        const nextGstRate = e.target.value as GstRateInput;
                        const nextTaxMode = billTaxOverride.taxMode === "NA" ? "Exclusive" : billTaxOverride.taxMode;
                        setBillTaxOverride({ enabled: true, gstRate: nextGstRate, taxMode: nextTaxMode });
                        applyBillTaxToAllLines(nextGstRate, nextTaxMode);
                      }}>
                        <option value="0">0%</option>
                        <option value="5">5%</option>
                        <option value="12">12%</option>
                        <option value="18">18%</option>
                        <option value="40">40%</option>
                      </select>
                    </label>
                    <label>
                      Calculation
                      <select value={billTaxOverride.taxMode === "NA" ? "Exclusive" : billTaxOverride.taxMode} onChange={(e) => {
                        const nextTaxMode = e.target.value as TaxModeInput;
                        setBillTaxOverride({ enabled: true, gstRate: billTaxOverride.gstRate, taxMode: nextTaxMode });
                        applyBillTaxToAllLines(billTaxOverride.gstRate, nextTaxMode);
                      }}>
                        <option value="Exclusive">GST Extra</option>
                        <option value="Inclusive">GST Included</option>
                      </select>
                    </label>
                  </> : null}
                  <label className="checkbox-line wide-field">
                    <input type="checkbox" checked={advancePayment.enabled} onChange={(e) => {
                      setCartErrors((current) => ({ ...current, advanceAmount: false, advanceMode: false, advanceCashProof: false }));
                      setAdvancePayment((current) => ({ ...current, enabled: e.target.checked, amount: e.target.checked ? current.amount : "", mode: e.target.checked ? current.mode : "", proofName: e.target.checked ? current.proofName : "" }));
                    }} />
                    {isPurchase ? "Advance given to dealer now" : "Advance taken from dealer now"}
                  </label>
                  {advancePayment.enabled ? <>
                    <label data-error-key="advanceAmount" className={cartErrors.advanceAmount ? "field-error" : ""}>
                      Advance Amount
                      <input type="number" step="any" value={advancePayment.amount} onChange={(e) => { setCartErrors((current) => ({ ...current, advanceAmount: false })); setAdvancePayment((current) => ({ ...current, amount: e.target.value })); }} />
                    </label>
                    <label data-error-key="advanceMode" className={cartErrors.advanceMode ? "field-error" : ""}>
                      Advance Mode
                      <select value={advancePayment.mode} onChange={(e) => { setCartErrors((current) => ({ ...current, advanceMode: false, advanceCashProof: false })); setAdvancePayment((current) => ({ ...current, mode: e.target.value as PaymentMode | "" })); }}>
                        <option value="">Select</option>
                        {paymentMethods.map((method) => <option key={method.code} value={method.code}>{method.code}</option>)}
                      </select>
                    </label>
                    {advancePayment.mode === "Cash" ? <label>
                      Cash Timing
                      <select value={advancePayment.cashTiming} onChange={(e) => setAdvancePayment((current) => ({ ...current, cashTiming: e.target.value }))}>
                        <option>In Hand</option>
                        <option>At Delivery</option>
                        {!isPurchase ? <option>Later</option> : null}
                      </select>
                    </label> : null}
                    {advancePayment.mode && advancePayment.mode !== "Cash" ? <label>
                      Reference / UTR
                      <input value={advancePayment.referenceNumber} onChange={(e) => setAdvancePayment((current) => ({ ...current, referenceNumber: e.target.value, utrNumber: e.target.value }))} />
                    </label> : null}
                    {advancePayment.mode === "Cash" ? <label data-error-key="advanceCashProof" className={cartErrors.advanceCashProof ? "field-error wide-field" : "wide-field"}>
                      Cash photo proof
                      <input type="file" accept="image/*" onChange={(e) => void uploadAdvanceProof(e.target.files?.[0] || null)} />
                    </label> : null}
                    {advanceUploading ? <span className="small-label">Uploading cash proof...</span> : null}
                    {advancePayment.proofName ? <a className="ghost-button" href={`${API_BASE}/uploads/payment-proofs/${advancePayment.proofName}`} target="_blank" rel="noreferrer">Show advance proof</a> : null}
                  </> : null}
                </div>
                <div className="cart-line cart-line-summary">
                  <div>
                    <span className="small-label">{isPurchase ? "Supplier" : "Customer"}</span>
                    <strong>{parties.find((item) => item.id === (isPurchase ? orderForm.supplierId : orderForm.shopId))?.name || `Select ${isPurchase ? "supplier" : "customer"}`}</strong>
                  </div>
                  <div>
                    <span className="small-label">Warehouse</span>
                    <strong>{orderForm.warehouseId ? getWarehouseLabel(orderForm.warehouseId) : "Select"}</strong>
                  </div>
                  <div>
                    <span className="small-label">Total</span>
                    <strong>{cartTotal.toFixed(2)}</strong>
                  </div>
                  <div>
                    <span className="small-label">Total weight</span>
                    <strong>{totalWeightKg.toFixed(2)} kg</strong>
                  </div>
                </div>
                <div className="cart-actions">
                  <button type="button" className="ghost-button danger-button" onClick={clearCartDraft}>Clear cart</button>
                  <button type="button" className="ghost-button" onClick={() => setCartStep("cart")}>Back</button>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => {
                      if (!validatePaymentStep()) return;
                      setCartStep("summary");
                    }}
                  >
                    Continue
                  </button>
                </div>
                </> : <>
                <div className="cart-line cart-line-summary">
                  <div>
                    <span className="small-label">{isPurchase ? "Supplier" : "Customer"}</span>
                    <strong>{parties.find((item) => item.id === (isPurchase ? orderForm.supplierId : orderForm.shopId))?.name || "-"}</strong>
                  </div>
                  <div>
                    <span className="small-label">Warehouse</span>
                    <strong>{orderForm.warehouseId ? getWarehouseLabel(orderForm.warehouseId) : "-"}</strong>
                  </div>
                </div>
                {!isPurchase&&!deferCollector?<label className="wide-field">Tag payment collection person<select value={collectorUsername} onChange={e=>setCollectorUsername(e.target.value)}><option value="">Choose collection person</option>{collectionPeople.map(u=><option key={u.id} value={u.username}>{u.fullName} ({u.username})</option>)}</select><small>Choose who handles delivery and collection for this SO. SM can change the tag later.</small></label>:null}
                <div className="payment-meta-grid cart-summary-grid">
                  <div><span className="small-label">Products</span><strong>{cartLines.length}</strong></div>
                  {!isPurchase ? <div><span className="small-label">Sales type</span><strong>{billingType || "Not selected"}</strong></div> : null}
                  <div><span className="small-label">Quantity</span><strong>{cartLines.reduce((sum, line) => sum + Number(line.quantity || 0), 0)}</strong></div>
                  <div><span className="small-label">Total weight</span><strong>{totalWeightKg.toFixed(2)} kg</strong></div>
                  <div><span className="small-label">Taxable</span><strong>{cartTaxable.toFixed(2)}</strong></div>
                  <div><span className="small-label">{isPurchase ? "Input GST" : "Output GST"}</span><strong>{cartGstAmount.toFixed(2)}</strong></div>
                  {!isPurchase ? <div><span className="small-label">CD</span><strong>{cartCdAmount.toFixed(2)}</strong></div> : null}
                  {!isPurchase ? <div><span className="small-label">TOD</span><strong>{cartTodAmount.toFixed(2)}</strong></div> : null}
                  <div><span className="small-label">Bill total</span><strong>{cartTotal.toFixed(2)}</strong></div>
                  <div><span className="small-label">Entry date</span><strong>{checkoutDate || "Today"}</strong></div>
                  <div><span className="small-label">{isPurchase ? "Payment" : "Cash Timing"}</span><strong>{isPurchase ? orderForm.paymentMode + (orderForm.paymentMode === "Cash" && orderForm.cashTiming ? ` / ${orderForm.cashTiming}` : "") : orderForm.cashTiming}</strong></div>
                  {billTaxOverride.enabled ? <div><span className="small-label">Bill tax override</span><strong>{billTaxOverride.gstRate === "NA" ? "0" : billTaxOverride.gstRate}% / {billTaxOverride.taxMode === "NA" ? "Exclusive" : billTaxOverride.taxMode}</strong></div> : null}
                  {advancePayment.enabled ? <div><span className="small-label">{isPurchase ? "Advance given" : "Advance taken"}</span><strong>{Number(advancePayment.amount || 0).toFixed(2)} / {advancePayment.mode}{advancePayment.mode === "Cash" ? " / cash photo attached" : ""}</strong></div> : null}
                  <div><span className="small-label">Delivery mode</span><strong>{orderForm.deliveryMode}</strong></div>
                  <div><span className="small-label">{isPurchase ? "Pickup location" : "Delivery location"}</span><strong>{orderForm.location?.label || [liveAddressText, liveCityText].filter(Boolean).join(", ") || selectedParty?.locationLabel || "Not marked"}</strong></div>
                </div>
                <div className="stack-list top-gap">
                  {cartProducts.map(({ line, product }) => <article className="list-card cart-summary-line" key={line.productSku}>
                    <strong>{productDisplayLabel(product)}</strong>
                    <p>{line.quantity} x {Number(line.rate || 0).toFixed(2)} = {getCartLineTotal(line).toFixed(2)} · {line.gstRate === "NA" ? 0 : line.gstRate}% / {line.taxMode === "NA" ? "Exclusive" : line.taxMode}{!isPurchase ? ` · CD ${getCartLineCdAmount(line).toFixed(2)} · TOD ${getCartLineTodAmount(line).toFixed(2)}` : ""}</p>
                  </article>)}
                </div>
                {orderForm.note ? <div className="cart-line"><div><span className="small-label">Note</span><strong>{orderForm.note}</strong></div></div> : null}
                <div className="cart-actions">
                  <button type="button" className="ghost-button danger-button" onClick={clearCartDraft}>Clear cart</button>
                  <button type="button" className="ghost-button" onClick={() => setCartStep("payment")}>Back</button>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={submittingCart}
                    onClick={async () => {
                      if (submittingCart||cartAction) return;
                      if(props.stockWorkspace&&cartLines.some(line=>lineIssue(line))){
                        setCartStep("cart");
                        window.setTimeout(()=>validateCartStep(),0);
                        return;
                      }
                      if(!isPurchase&&!deferCollector&&!collectorUsername&&cartTotal>Number(advancePayment.enabled?advancePayment.amount||0:0)){notify("Choose a payment collection person before finalizing.","error");return;}
                      setSubmittingCart(true);
                      const probationaryLines = !isPurchase ? cartLines
                        .map((line) => ({ line, probationaryQuantity: getProbationaryQuantity(line) }))
                        .filter((item) => item.probationaryQuantity > 0) : [];
                      const allowProbationarySale = !props.salesControlsToken && !props.stockWorkspace && probationaryLines.length > 0
                        ? window.confirm(`Probationary warning:\n${probationaryLines.map((item) => `${item.line.productSku}: sold ${Number(item.line.quantity || 0)}, available ${getLineAvailableStock(item.line.productSku, orderForm.warehouseId || "")}, probationary ${item.probationaryQuantity}`).join("\n")}\n\nContinue and record the extra quantity in probationary sales for accounts review?`)
                        : false;
                      if (!props.salesControlsToken && !props.stockWorkspace && probationaryLines.length > 0 && !allowProbationarySale) {
                        setSubmittingCart(false);
                        return;
                      }
                      if(props.salesControlsToken){try{await reservation.reserve(cartLines);}catch(error){notify(error instanceof Error?error.message:"Reserve stock first","error");setSubmittingCart(false);return;}}
                      const success = await onSubmit(buildAdvancePaymentPayload(), checkoutDate || undefined, cartLines, { allowProbationarySale,collectorUsername:!isPurchase&&!deferCollector?collectorUsername:undefined,reservationId:props.salesControlsToken?reservation.id:undefined });
                      if (success === false) {
                        setSubmittingCart(false);
                        return;
                      }
                      if (success && typeof success === "object" && "orderId" in success) {
                        setCompletedOrder({ orderId: success.orderId, kind: success.kind });
                      }
                      if(props.salesControlsToken)reservation.reset();
                      setCollectorUsername('');
                      resetCurrentOrder();
                    }}
                  >
                    {submittingCart ? "Booking..." : "Continue and finalize"}
                  </button>
                </div>
                </>}
              </div>
            </div>, document.body) : null}
            </> : null}
          </div>
        </Panel>
  );

  return rightPanel ? <TwoCol left={mainPanel} right={rightPanel} /> : <section>{mainPanel}</section>;
}
