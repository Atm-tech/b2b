import { measureTraffic, flushTraffic, snapshotReply } from "./bandwidth.js";
import { proofLink } from "./object-storage.js";
import {matchSicOrders,readGenesisSalesInvoice,readGenesisTransferOut,type SicLine} from './genesis-sic.js';
import {canUseBulkProcess,isManagedSalesAccount,isSalesTeamManager} from '@aapoorti-b2b/domain';
import { bulkClosePurchaseOrders } from "./db.js";
import {createWarehousePickingRouter,recoverStagedDeliveries} from './warehouse-picking.js';
import {sendPushToUser} from './push-notifications.js';
import {createBillQrRouter} from './bill-qr.js';
import {createOwnerLedgerRouter} from './owner-ledger.js';
import {analystReadOnly} from './analyst-access.js';
import {initialPasswordBoundary,createInitialPasswordRouter} from './initial-password-routes.js';
import {createStockV2Router} from './stock-v2-routes.js';
import {createPosRouter} from './pos-routes.js';
import {claimUserTerminal,userTerminalStatus} from './db.js';
import {ownerBoundary,createOwnerRouter} from "./owner-dashboard.js";
import {createUatRouter,uatBoundary} from "./uat-routes.js";
import {createWorkflowChannelRouter,workflowMutationBoundary} from "./workflow-channel-routes.js";
import {assignCollection,collectionDesk,reportCollectionVisit,decideCollectionVisit} from "./collection-operations.js";
import {createSystemErrorLogRouter} from "./system-error-log-routes.js";
import {createSystemErrorCapture} from "./system-error-capture.js";
import {recordSystemError} from "./system-error-log.js";
import { createReturnTransfersRouter } from "./sales-return-transfers-routes.js";
import { createSalesControlsRouter, salesTeamResponseBoundary } from "./sales-controls-routes.js";
import { bootstrapGenesisSnapshot } from "./genesis-bootstrap.js";
import {createRetailerFinanceService} from './retailer-finance.js';
import { createGenesisRouter, genesisBoundary } from "./genesis-routes.js";
import {createOpenCaseService} from './whatsapp-open-cases.js';
import {databaseReadiness,executeDatabaseTransaction,executeDatabaseReadTransaction} from './db.js';
import { isWhatsAppWarehouseUser } from "./warehouse-order-visibility.js";
import {royalRangersRouter} from './royal-rangers-routes.js';
import cors from "cors";
import compression from "compression";
import express from "express";
import { createGuideRouter } from "./guide-routes.js";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { rm } from "node:fs/promises";
import path from "node:path";
import multer from "multer";
import type { CounterpartyType, DeliveryTask, NoteRecord, PaymentMethodSetting, PaymentMode, ProductMaster, UserRole, Warehouse } from "@aapoorti-b2b/domain";
import {
  authenticate,
  executeDatabaseQuery,
  clearGoodsWarrants,
  bulkCreateProducts,
  clearSalesOperationalData,
  clearPurchaseAdvancePayments,
  createSessionForUser,
  createCounterparty,
  createSalesDockets,
  createBulkGoodsWarrants,
  createDeliveryConsignment,
  createDeliveryTask,
  createVoiceTrainingExample,
  createGoodsWarrant,
  updateGoodsWarrant,
  mergeDeliveryTasks,
  createNote,
  createPayment,
  createPurchaseAdvancePayment,
  createProduct,
  createPurchaseCart,
  createPurchaseOrder,
  createReceiptCheck,
  createPurchaseReturn,
  createSalesCart,
  createSalesOrder,
  createSalesReturn,
  createUser,
  createWarehouse,
  databasePath,
  deleteProduct,
  deleteSession,
  deleteVoiceTrainingExample,
  getSnapshot,
  getVoiceTrainingAudio,
  getVoiceTrainingExamples,
  getUserBySessionToken,
  updateCounterparty,
  updateDeliveryTask,
  updatePayment,
  updateProduct,
  updatePurchaseOrder,
  updateReceiptCheck,
  updateSalesOrder,
  updateSalesOrderGroup,
  updateSettings,
  updateVoiceTrainingExample,
  verifyPayment
} from "./db.js";
import { isWorkbookFile, parseCsvRows, parseWorkbookRows } from "./product-import.js";
import { getProofObject, putProofObject, r2Enabled, type ProofCategory } from "./object-storage.js";
import { runAssistant } from "./assistant-service.js";
import { savePushSubscription, webPushPublicKey } from "./push-notifications.js";
import { transcribeLocalAudio, warmLocalSpeechModel } from "./local-speech.js";
import {
  approveWhatsAppRegistration,
  ensureDcoCheckboxFlow,
  autoCloseInactiveWhatsAppLiveChats,
  clearWhatsAppOrderDrafts,
  clearWhatsAppTestActivity,
  configureWhatsAppCommerce,
  createWhatsAppDraftFromLiveChat,
  createWhatsAppOffer,
  denyWhatsAppDraft,
  getWhatsAppCatalogFeed,
  getWhatsAppCatalogImage,
  getWhatsAppDashboard,
  getWhatsAppLiveChat,
  getWhatsAppMetaDiagnostics,
  getWhatsAppPendingOrderCount,
  importWhatsAppCatalogImages,
  markWhatsAppLiveChatRead,
  handleWhatsAppWebhook,
  isWhatsAppAdminUser,
  notifyWhatsAppOrderLifecycle,
  packingService,
  deliveryExceptionService,
  processDeliveryExceptions,
  whatsappOutbox,
  orderClosureService,
  processWhatsAppPackingReviews,
  confirmationService,
  processWhatsAppConfirmations,
  shortageService,
  processWhatsAppShortages,
  removeWhatsAppRetailer,
  removeWhatsAppStaffUser,
  reviewWhatsAppDraft,
  replyWhatsAppServiceTicket,
  resolveWhatsAppWishlist,
  saveWhatsAppPriceRule,
  saveWhatsAppRetailer,
  seedWhatsAppTestProducts,
  seedWhatsAppTestRetailers,
  sendWhatsAppBroadcast,
  sendWhatsAppInvoiceSummary,
  sendWhatsAppOrderUpdate,
  subscribeWhatsAppBusinessAccount,
  updateWhatsAppRetailerPreferences,
  updateWhatsAppLiveChat,
  verifyWhatsAppSignature,
  verifyWhatsAppWebhook
} from "./whatsapp-integration.js";

const app = express();
const errorCapture=createSystemErrorCapture({getUser:getUserBySessionToken,write:(event,actor)=>recordSystemError({query:executeDatabaseQuery} as any,event,actor)});
errorCapture.installProcessCapture();
app.use(measureTraffic);
setInterval(flushTraffic,300000).unref();
app.use(errorCapture.middleware);
const isProduction = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 8080);
const serverDir = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(process.env.UPLOADS_DIR || path.resolve(process.cwd(), "uploads"));
// Resolve from this source/dist file rather than cwd: Render starts workspace
// scripts from a different directory than local development.
const trainingPdfDir = path.resolve(serverDir, "../../..", "output", "pdf");
const csvDir = path.join(uploadsDir, "csv");
const paymentDir = path.join(uploadsDir, "payment-proofs");
const deliveryDir = path.join(uploadsDir, "delivery-proofs");
const receiptDir = path.join(uploadsDir, "receipt-proofs");
const returnDir = path.join(uploadsDir, "return-proofs");
const goodsWarrantLogoPath = path.resolve("D:/AAPOORTI/ASSETS/Apoorti Logo/Aapurti Mart Logo.png");
const assistantAudioDir = path.join(uploadsDir, "assistant-audio");
const requestBodyLimit = process.env.REQUEST_BODY_LIMIT || "2mb";
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "http://localhost:5173")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

function isLocalDevelopmentOrigin(origin: string) {
  if (isProduction) return false;
  try {
    const url = new URL(origin);
    const hostname = url.hostname.toLowerCase();
    if (hostname === "localhost" || hostname === "::1" || hostname.startsWith("127.")) return true;
    if (hostname.startsWith("10.") || hostname.startsWith("192.168.")) return true;
    const match = hostname.match(/^172\.(\d+)\./);
    return Boolean(match && Number(match[1]) >= 16 && Number(match[1]) <= 31);
  } catch {
    return false;
  }
}

mkdirSync(csvDir, { recursive: true });
mkdirSync(paymentDir, { recursive: true });
mkdirSync(deliveryDir, { recursive: true });
mkdirSync(receiptDir, { recursive: true });
mkdirSync(returnDir, { recursive: true });
mkdirSync(assistantAudioDir, { recursive: true });

const csvUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, csvDir),
    filename: (_req, file, cb) => {
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "-");
      cb(null, `${Date.now()}-${safeName}`);
    }
  }),
  limits: {
    fileSize: Number(process.env.MAX_UPLOAD_BYTES || 8 * 1024 * 1024)
  }
});

const assistantAudioUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, assistantAudioDir),
    filename: (_req, file, cb) => {
      const extension = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, "") || ".webm";
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${extension}`);
    }
  }),
  fileFilter: (_req, file, cb) => {
    const allowed = new Set(["audio/webm", "audio/ogg", "audio/wav", "audio/x-wav", "audio/mp4", "video/webm"]);
    if (!allowed.has(file.mimetype.split(";")[0])) return cb(new Error("Unsupported assistant audio format."));
    cb(null, true);
  },
  limits: { fileSize: Number(process.env.LOCAL_WHISPER_MAX_AUDIO_BYTES || 12 * 1024 * 1024) }
});

const voiceTrainingUpload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (_req, file, cb) => {
    const allowed = new Set(["audio/webm", "audio/ogg", "audio/wav", "audio/x-wav", "audio/mp4", "video/webm"]);
    if (!allowed.has(file.mimetype.split(";")[0])) return cb(new Error("Unsupported voice training audio format."));
    cb(null, true);
  },
  limits: { fileSize: Number(process.env.VOICE_TRAINING_MAX_AUDIO_BYTES || 4 * 1024 * 1024) }
});

const proofDirectories: Record<ProofCategory, string> = {
  "payment-proofs": paymentDir,
  "delivery-proofs": deliveryDir,
  "receipt-proofs": receiptDir,
  "return-proofs": returnDir
};

const proofFieldCategories: Record<string, ProofCategory> = {
  proof: "payment-proofs",
  deliveryProof: "delivery-proofs",
  receiptProof: "receipt-proofs",
  returnProof: "return-proofs"
};

const allowedProofMimeTypes = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const proofUpload = multer({
  storage: r2Enabled
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: (_req, file, cb) => cb(null, proofDirectories[proofFieldCategories[file.fieldname] || "payment-proofs"]),
        filename: (_req, file, cb) => {
          const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "-");
          cb(null, `${Date.now()}-${safeName}`);
        }
      }),
  fileFilter: (_req, file, cb) => {
    if (!allowedProofMimeTypes.has(file.mimetype)) {
      cb(new Error("Only JPEG, PNG, WebP, or PDF proof files are allowed."));
      return;
    }
    cb(null, true);
  },
  limits: {
    fileSize: Number(process.env.MAX_UPLOAD_BYTES || 8 * 1024 * 1024)
  }
});

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
  if (isProduction) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});
app.use("/pos",createPosRouter(authenticate));
app.use(ownerBoundary(getUserBySessionToken));
app.use("/royal-rangers", royalRangersRouter);
app.use(cors({
  maxAge:600,
  exposedHeaders:["X-Request-Id","X-Error-Id"],
  origin: (origin: string | undefined, callback: (error: Error | null, allow?: boolean) => void) => {
    if (!origin || allowedOrigins.includes("*") || ["capacitor://localhost","https://localhost"].includes(origin) || allowedOrigins.includes(origin) || isLocalDevelopmentOrigin(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error("Origin not allowed by CORS."));
  },
  credentials: true
}));
app.use(compression({ threshold: 1024 }));
app.use(express.json({
  limit: requestBodyLimit,
  verify: (req, _res, buffer) => {
    (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
  }
}));
app.use(initialPasswordBoundary(getUserBySessionToken));
app.use('/auth',createInitialPasswordRouter({getUser:getUserBySessionToken,transaction:executeDatabaseTransaction}));
if (r2Enabled) {
  app.get("/uploads/:category/:fileName", async (req, res) => {
    const category = req.params.category as ProofCategory;
    if (!Object.hasOwn(proofDirectories, category) || [".",".."].includes(req.params.fileName) || !/^[a-zA-Z0-9._-]+$/.test(req.params.fileName)) {
      res.status(404).json({ message: "Proof file not found." });
      return;
    }

    const localPath = path.join(proofDirectories[category], req.params.fileName);
    if (existsSync(localPath)) {
      res.sendFile(localPath);
      return;
    }

    try {
      // Keep authenticated fetches, HEAD and cross-origin API clients on the proxy.
      if (req.method === "GET" && ["image","document"].includes(req.get("sec-fetch-dest") || "") &&
          !req.get("authorization") && process.env.R2_DIRECT_PROOFS !== "false") {
        try {
          const url = await proofLink(category,req.params.fileName);
          res.setHeader("Cache-Control","private, max-age=120");
          res.setHeader("Referrer-Policy","no-referrer");
          res.status(302).location(url).end();
          return;
        } catch { /* Signer unavailable. Use the original download path. */ }
      }
      const object = await getProofObject(category, req.params.fileName);
      res.setHeader("Content-Type", object.contentType);
      res.setHeader("Content-Length", String(object.contentLength ?? object.body.length));
      res.setHeader("Cache-Control", "private, max-age=300");
      if (object.etag) res.setHeader("ETag", object.etag);
      res.send(object.body);
    } catch (error) {
      const statusCode = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
      if (statusCode === 404 || (error as { name?: string })?.name === "NoSuchKey") {
        res.status(404).json({ message: "Proof file not found." });
        return;
      }
      console.error("R2 proof read failed", error);
      res.status(502).json({ message: "Proof storage is temporarily unavailable." });
    }
  });
}

app.use("/uploads", express.static(uploadsDir, {
  fallthrough: false,
  maxAge: isProduction ? "7d" : 0
}));
app.use("/training-pdfs", express.static(trainingPdfDir, {
  fallthrough: false,
  maxAge: isProduction ? "7d" : 0,
  setHeaders(res) { res.setHeader("Content-Disposition", "inline"); }
}));

app.get("/", (_req, res) => {
  res.json({
    name: "Aapoorti B2B Platform API",
    version: "0.4.0",
    environment: process.env.NODE_ENV || "development",
    databasePath: isProduction ? undefined : databasePath
  });
});

app.get("/health", (_req, res) => {
  const state=databaseReadiness();
  res.status(state==='ready'?200:503).json({
    ok: state==='ready',
    database: state,
    service: "api",
    environment: process.env.NODE_ENV || "development",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    proofStorage: r2Enabled ? "cloudflare-r2" : "local-filesystem"
  });
});

app.get("/goods-warrants/logo", (_req, res) => {
  if (!existsSync(goodsWarrantLogoPath)) {
    res.status(404).json({ message: "Goods warrant logo not found." });
    return;
  }
  res.sendFile(goodsWarrantLogoPath);
});

app.get('/auth/session',async(req,res)=>{const token=getBearerToken(req);if(!token){res.status(401).json({code:'SESSION_EXPIRED',message:'Sign in again.'});return;}try{const status=await userTerminalStatus(token);res.setHeader('Cache-Control','no-store');res.status(status.active?200:401).json(status);}catch{res.status(503).json({message:'Unable to verify terminal session.'});}});

// Restricted operators cannot reach existing B2B reads or mutations, even by URL.
app.use("/owner",createOwnerRouter({getUser:getUserBySessionToken,read:executeDatabaseReadTransaction}));
app.use("/system-error-log",createSystemErrorLogRouter({getUser:getUserBySessionToken,transaction:executeDatabaseTransaction}));
app.use('/admin/workflow-tracker',createWorkflowTrackerRouter({getUser:getUserBySessionToken,transaction:executeDatabaseReadTransaction}));
app.use("/uat",createUatRouter({getUser:getUserBySessionToken,transaction:executeDatabaseTransaction}));
app.use(uatBoundary({getUser:getUserBySessionToken,transaction:executeDatabaseReadTransaction}));
app.use(genesisBoundary(getUserBySessionToken));
app.use(salesTeamResponseBoundary(getUserBySessionToken,executeDatabaseTransaction));
app.use('/ana-ledger',createOwnerLedgerRouter({getUser:getUserBySessionToken,transaction:executeDatabaseTransaction}));
app.use(analystReadOnly(getUserBySessionToken));
app.use('/stock-v2',createStockV2Router({push:sendPushToUser,getUser:getUserBySessionToken,transaction:executeDatabaseTransaction}));
app.use("/workflow-channel",createWorkflowChannelRouter({getUser:getUserBySessionToken,transaction:executeDatabaseTransaction}));
app.use(workflowMutationBoundary({getUser:getUserBySessionToken,transaction:executeDatabaseTransaction}));
app.use("/sales-return-transfers",createReturnTransfersRouter({getUser:getUserBySessionToken,transaction:executeDatabaseTransaction}));
app.use("/sales-controls",createSalesControlsRouter({getUser:getUserBySessionToken,transaction:executeDatabaseTransaction,push:sendPushToUser}));
app.use("/genesis-backup", createGenesisRouter({ getUserByToken: getUserBySessionToken, query: executeDatabaseQuery }));
app.use("/guides", createGuideRouter({ isAdmin: isWhatsAppAdminUser, query: executeDatabaseQuery, getUserByToken: getUserBySessionToken }));

app.post("/auth/login", async (req, res) => {
  const user = await authenticate(requiredString(req.body?.username, "Username"), requiredString(req.body?.password, "Password"),true);
  if (!user) {
    res.status(401).json({ message: "Invalid credentials." });
    return;
  }
  const claimed=await claimUserTerminal(user.id,{terminalId:String(req.body?.terminalId||''),terminalLabel:String(req.body?.terminalLabel||''),useHereFor:typeof req.body?.useHereFor==='string'?req.body.useHereFor:undefined});
  if(claimed.conflict){res.status(409).json({code:'SESSION_IN_USE',message:'This ID is already open on '+claimed.terminalLabel+'.',...claimed});return;}
  const token=claimed.token;
  res.json({ user, token, snapshot: user.mustChangePassword?null:await getSnapshot(user) });
});

app.post("/auth/logout", async (req, res) => wrap(res, async () => {
  const token = getBearerToken(req);
  if (token) {
    await deleteSession(token);
  }
  return { ok: true };
}));

app.use('/warehouse-picking',createWarehousePickingRouter({getUser:getUserBySessionToken,transaction:executeDatabaseTransaction}));

app.use('/bill-qr',createBillQrRouter({getUser:getUserBySessionToken,transaction:executeDatabaseReadTransaction,snapshot:user=>getSnapshot(user,{fromDate:'1900-01-01',toDate:'2999-12-31'})}));

app.get("/snapshot", async (req, res) => {
  try {
    const currentUser = await getCurrentUser(req);
    const ordersFrom = optionalString(req.query.ordersFrom);
    const ordersTo = optionalString(req.query.ordersTo);
    if ((ordersFrom && !/^\d{4}-\d{2}-\d{2}$/.test(ordersFrom)) || (ordersTo && !/^\d{4}-\d{2}-\d{2}$/.test(ordersTo))) {
      throw new Error("Order date filters must use YYYY-MM-DD.");
    }
    const snapshot = await getSnapshot(currentUser, { fromDate: ordersFrom, toDate: ordersTo });
    res.setHeader("Cache-Control","private, no-store");
    if (req.query.delta === "1") {
      const scope = JSON.stringify([req.headers.authorization,currentUser.id,ordersFrom,ordersTo]);
      res.json(snapshotReply(snapshot,scope,optionalString(req.query.base)));
    } else res.json(snapshot);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized.";
    res.status(401).json({ message });
  }
});

app.post("/users", async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Admin"]);
  const roles = Array.isArray(req.body?.roles) ? req.body.roles.map((item: unknown) => String(item) as UserRole) : [];
  return createUser({
    username: requiredString(req.body?.username, "Username"),
    fullName: requiredString(req.body?.fullName, "Full name"),
    mobileNumber: requiredString(req.body?.mobileNumber, "Mobile number"),
    role: roles[0] || (requiredString(req.body?.role, "Role") as UserRole),
    roles,
    warehouseIds: Array.isArray(req.body?.warehouseIds) ? req.body.warehouseIds.map((item: unknown) => String(item)) : [],
    password: optionalString(req.body?.password)
  });
}));

app.post("/warehouses", async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Admin"]);
  return createWarehouse({
    id: requiredString(req.body?.id, "Warehouse code"),
    name: requiredString(req.body?.name, "Warehouse name"),
    city: requiredString(req.body?.city, "City"),
    address: requiredString(req.body?.address, "Address"),
    type: requiredString(req.body?.type, "Type") as Warehouse["type"]
  });
}));

app.post("/products", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Admin"]);
  return createProduct(
    {
      sku: requiredString(req.body?.sku, "SKU"),
      name: requiredString(req.body?.name, "Product name"),
      barcode: req.body?.barcode === undefined ? undefined : optionalString(req.body.barcode) || "",
      additionalBarcodes: req.body?.additionalBarcodes,
      division: requiredString(req.body?.division, "Division"),
      department: requiredString(req.body?.department, "Department"),
      section: requiredString(req.body?.section, "Section"),
      category: requiredString(req.body?.category, "Category"),
      subCategory: requiredString(req.body?.subCategory, "Sub category"),
      unit: requiredString(req.body?.unit, "Unit"),
      defaultGstRate: parseOptionalGstRate(req.body?.defaultGstRate) ?? 0,
      defaultTaxMode: (optionalString(req.body?.defaultTaxMode) || (String(req.body?.defaultGstRate || "").trim().toUpperCase() === "NA" ? "NA" : "Exclusive")) as ProductMaster["defaultTaxMode"],
      defaultWeightKg: requiredNumber(req.body?.defaultWeightKg || 0, "Default weight"),
      toleranceKg: requiredNumber(req.body?.toleranceKg, "Tolerance kg"),
      tolerancePercent: requiredNumber(req.body?.tolerancePercent, "Tolerance percent"),
      allowedWarehouseIds: requiredStringArray(req.body?.allowedWarehouseIds, "Allowed warehouses"),
      slabs: normalizeSlabs(req.body?.slabs, optionalNumber(req.body?.rsp) ?? 0),
      brand: optionalString(req.body?.brand),
      rsp: optionalNumber(req.body?.rsp),
      mrp: optionalNumber(req.body?.mrp),
      isSeasonal: Boolean(req.body?.isSeasonal),
      offerLabel: optionalString(req.body?.offerLabel),
      offerPrice: optionalNumber(req.body?.offerPrice)
    },
    currentUser
  );
}));

app.patch("/products/:sku", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Admin"]);
  return updateProduct(
    req.params.sku,
    {
      name: requiredString(req.body?.name, "Product name"),
      barcode: req.body?.barcode === undefined ? undefined : optionalString(req.body.barcode) || "",
      additionalBarcodes: req.body?.additionalBarcodes,
      division: requiredString(req.body?.division, "Division"),
      department: requiredString(req.body?.department, "Department"),
      section: requiredString(req.body?.section, "Section"),
      category: requiredString(req.body?.category, "Category"),
      subCategory: requiredString(req.body?.subCategory, "Sub category"),
      unit: requiredString(req.body?.unit, "Unit"),
      defaultGstRate: parseOptionalGstRate(req.body?.defaultGstRate) ?? 0,
      defaultTaxMode: (optionalString(req.body?.defaultTaxMode) || (String(req.body?.defaultGstRate || "").trim().toUpperCase() === "NA" ? "NA" : "Exclusive")) as ProductMaster["defaultTaxMode"],
      defaultWeightKg: requiredNumber(req.body?.defaultWeightKg || 0, "Default weight"),
      toleranceKg: requiredNumber(req.body?.toleranceKg, "Tolerance kg"),
      tolerancePercent: requiredNumber(req.body?.tolerancePercent, "Tolerance percent"),
      allowedWarehouseIds: requiredStringArray(req.body?.allowedWarehouseIds, "Allowed warehouses"),
      slabs: normalizeSlabs(req.body?.slabs, optionalNumber(req.body?.rsp) ?? 0),
      rsp: optionalNumber(req.body?.rsp),
      mrp: optionalNumber(req.body?.mrp),
      brand: optionalString(req.body?.brand),
      isSeasonal: Boolean(req.body?.isSeasonal),
      offerLabel: optionalString(req.body?.offerLabel),
      offerPrice: optionalNumber(req.body?.offerPrice)
    },
    currentUser
  );
}));

app.delete("/products/:sku", async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Admin"]);
  return deleteProduct(req.params.sku);
}));

app.post("/products/bulk", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Admin"]);
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length === 0) {
    throw new Error("At least one product row is required.");
  }
  return bulkCreateProducts(
    rows.map((row: any) => ({
      sku: requiredString(row?.sku, "SKU"),
      name: requiredString(row?.name, "Product name"),
      division: requiredString(row?.division, "Division"),
      department: requiredString(row?.department, "Department"),
      section: requiredString(row?.section, "Section"),
      category: requiredString(row?.category, "Category"),
      subCategory: requiredString(row?.subCategory, "Sub category"),
      unit: requiredString(row?.unit, "Unit"),
      defaultGstRate: parseOptionalGstRate(row?.defaultGstRate) ?? 0,
      defaultTaxMode: (optionalString(row?.defaultTaxMode) || (String(row?.defaultGstRate || "").trim().toUpperCase() === "NA" ? "NA" : "Exclusive")) as ProductMaster["defaultTaxMode"],
      defaultWeightKg: requiredNumber(row?.defaultWeightKg || 0, "Default weight"),
      toleranceKg: requiredNumber(row?.toleranceKg, "Tolerance kg"),
      tolerancePercent: requiredNumber(row?.tolerancePercent, "Tolerance percent"),
      allowedWarehouseIds: requiredStringArray(row?.allowedWarehouseIds, "Allowed warehouses"),
      slabs: normalizeSlabs(row?.slabs, optionalNumber(row?.rsp) ?? 0),
      brand: optionalString(row?.brand),
      rsp: optionalNumber(row?.rsp),
      mrp: optionalNumber(row?.mrp),
      isSeasonal: typeof row?.isSeasonal === "boolean" ? row.isSeasonal : /^(1|true|yes|y)$/i.test(String(row?.isSeasonal || "")),
      offerLabel: optionalString(row?.offerLabel),
      offerPrice: optionalNumber(row?.offerPrice)
    })),
    currentUser
  );
}));

app.post("/products/bulk-upload", csvUpload.single("csv"), async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Admin"]);
  if (!req.file) {
    throw new Error("CSV file is required.");
  }
  const defaultWarehouseIds = (await getSnapshot()).warehouses.map((item) => item.id);
  const rows = isWorkbookFile(req.file.originalname)
    ? parseWorkbookRows(req.file.path, defaultWarehouseIds)
    : parseCsvRows(readFileSync(req.file.path, "utf8"), defaultWarehouseIds);
  return bulkCreateProducts(rows, currentUser);
}));

app.post("/counterparties", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Admin", "Accounts", "Purchaser", "Sales"]);
  return createCounterparty(
    {
      type: requiredString(req.body?.type, "Type") as CounterpartyType,
      name: requiredString(req.body?.name, "Name"),
      gstNumber: requiredString(req.body?.gstNumber, "GST number"),
      bankName: requiredString(req.body?.bankName, "Bank name"),
      bankAccountNumber: requiredString(req.body?.bankAccountNumber, "Bank account number"),
      ifscCode: requiredString(req.body?.ifscCode, "IFSC code"),
      mobileNumber: requiredString(req.body?.mobileNumber, "Mobile number"),
      address: requiredString(req.body?.address, "Address"),
      city: requiredString(req.body?.city, "City"),
      contactPerson: requiredString(req.body?.contactPerson, "Contact person"),
      latitude: optionalNumber(req.body?.latitude),
      longitude: optionalNumber(req.body?.longitude),
      locationLabel: optionalString(req.body?.locationLabel),
      allowLaterCollection: Boolean(req.body?.allowLaterCollection),
      allowPartialCollection: req.body?.allowPartialCollection !== false,
      allowChequeCollection: req.body?.allowChequeCollection !== false,
      collectionTolerance: optionalNumber(req.body?.collectionTolerance)
    },
    currentUser
  );
}));

app.get("/counterparties/:id/invoice", async (req, res) => wrap(res, async () => {
  const actor = await getCurrentUser(req);
  res.set("Cache-Control", "no-store");
  const result = await executeDatabaseQuery(
    `SELECT id, type, name, gst_number AS "gstNumber", contact_person AS "contactPerson",
            mobile_number AS "mobileNumber", address, city,
            delivery_address AS "deliveryAddress", delivery_city AS "deliveryCity"
       FROM counterparties WHERE id = $1 AND channel_scope <> 'WhatsApp' AND (NOT $2::boolean OR type = 'Shop')`,
    [req.params.id, isManagedSalesAccount(actor)]
  );
  if (!result.rows.length) throw new Error("Invoice party unavailable. Check the linked party.");
  return result.rows[0];
}));

app.patch("/counterparties/:id", async (req, res) => wrap(res, async () => {
  const actor = await requireRole(req, ["Admin", "Accounts", "Purchaser", "Sales"]);
  return updateCounterparty(req.params.id, actor, {
    name: requiredString(req.body?.name, "Name"),
    gstNumber: requiredString(req.body?.gstNumber, "GST number"),
    bankName: requiredString(req.body?.bankName, "Bank name"),
    bankAccountNumber: requiredString(req.body?.bankAccountNumber, "Bank account number"),
    ifscCode: requiredString(req.body?.ifscCode, "IFSC code"),
    mobileNumber: requiredString(req.body?.mobileNumber, "Mobile number"),
    address: requiredString(req.body?.address, "Address"),
    city: requiredString(req.body?.city, "City"),
    contactPerson: requiredString(req.body?.contactPerson, "Contact person"),
    allowLaterCollection: req.body?.allowLaterCollection === undefined ? undefined : Boolean(req.body.allowLaterCollection),
    allowPartialCollection: req.body?.allowPartialCollection === undefined ? undefined : Boolean(req.body.allowPartialCollection),
    allowChequeCollection: req.body?.allowChequeCollection === undefined ? undefined : Boolean(req.body.allowChequeCollection),
    collectionTolerance: optionalNumber(req.body?.collectionTolerance)
  });
}));

app.post("/settings", async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Admin"]);
  const paymentMethods = Array.isArray(req.body?.paymentMethods) ? req.body.paymentMethods : [];
  return updateSettings({
    paymentMethods: paymentMethods.map((item: any) => ({
      code: requiredString(item?.code, "Payment mode") as PaymentMode,
      label: requiredString(item?.label, "Label"),
      active: Boolean(item?.active),
      allowsCashTiming: Boolean(item?.allowsCashTiming)
    })) as PaymentMethodSetting[],
    deliveryCharge: {
      model: requiredString(req.body?.deliveryCharge?.model, "Delivery charge model") as "Fixed" | "Per Km",
      amount: requiredNumber(req.body?.deliveryCharge?.amount, "Delivery charge amount")
    }
  });
}));

app.post("/purchase-orders", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Purchaser"]);
  return createPurchaseOrder(
    {
      supplierId: requiredString(req.body?.supplierId, "Supplier"),
      productSku: requiredString(req.body?.productSku, "Product"),
      warehouseId: requiredString(req.body?.warehouseId, "Warehouse"),
      quantityOrdered: requiredNumber(req.body?.quantityOrdered, "Quantity"),
      rate: requiredNumber(req.body?.rate, "Rate"),
      mrp: requiredNumber(req.body?.mrp, "MRP"),
      taxableAmount: optionalNumber(req.body?.taxableAmount),
      gstRate: parseOptionalGstRate(req.body?.gstRate),
      gstAmount: optionalNumber(req.body?.gstAmount),
      taxMode: optionalString(req.body?.taxMode) as "NA" | "Exclusive" | "Inclusive" | undefined,
      previousRate: typeof req.body?.previousRate === "number" ? req.body.previousRate : undefined,
      deliveryMode: requiredString(req.body?.deliveryMode, "Delivery mode") as "Dealer Delivery" | "Self Collection",
      paymentMode: requiredString(req.body?.paymentMode, "Payment mode") as PaymentMode,
      cashTiming: optionalString(req.body?.cashTiming) as "In Hand" | "At Delivery" | undefined,
      note: optionalString(req.body?.note) || "",
      location: parseOptionalLocation(req.body?.location),
      operationDate: optionalString(req.body?.operationDate),
      advancePayment: parseOptionalAdvancePayment(req.body?.advancePayment)
    },
    currentUser
  );
}));

app.post("/purchase-orders/cart", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Purchaser"]);
  const lines = parseCartLines(req.body?.lines).map((line) => ({
    productSku: requiredString(line?.productSku, "Product"),
    quantityOrdered: requiredNumber(line?.quantityOrdered ?? line?.quantity, "Quantity"),
    rate: requiredNumber(line?.rate, "Rate"),
    mrp: requiredNumber(line?.mrp, "MRP"),
    taxableAmount: optionalNumber(line?.taxableAmount),
    gstRate: parseOptionalGstRate(line?.gstRate) as 0 | 5 | 12 | 18 | 40 | "NA" | undefined,
    gstAmount: optionalNumber(line?.gstAmount),
    taxMode: optionalString(line?.taxMode) as "NA" | "Exclusive" | "Inclusive" | undefined,
    previousRate: typeof line?.previousRate === "number" ? line.previousRate : optionalNumber(line?.previousRate)
  }));
  return createPurchaseCart({
    supplierId: requiredString(req.body?.supplierId, "Supplier"),
    warehouseId: requiredString(req.body?.warehouseId, "Warehouse"),
    deliveryMode: requiredString(req.body?.deliveryMode, "Delivery mode") as "Dealer Delivery" | "Self Collection",
    paymentMode: requiredString(req.body?.paymentMode, "Payment mode") as PaymentMode,
    cashTiming: optionalString(req.body?.cashTiming) as "In Hand" | "At Delivery" | undefined,
    note: optionalString(req.body?.note) || "",
    location: parseOptionalLocation(req.body?.location),
    operationDate: optionalString(req.body?.operationDate),
    advancePayment: parseOptionalAdvancePayment(req.body?.advancePayment),
    lines
  }, currentUser);
}));

app.post("/purchase-orders/bulk-close", async (req, res) => wrap(res, async () => {
  const user = await requireRole(req, ["Purchaser", "Admin", "Warehouse Manager"]);
  assertBulkProcessAllowed(user);
  const supplierId = requiredString(req.body?.supplierId, "Supplier");
  const fromDate = requiredString(req.body?.fromDate, "From date");
  const toDate = requiredString(req.body?.toDate, "To date");
  if (![fromDate, toDate].every(date => /^\d{4}-\d{2}-\d{2}$/.test(date)) || fromDate > toDate) {
    throw new Error("Choose a valid date range.");
  }
  const confirmedIds = req.body?.confirmedIds === undefined ? undefined
    : [...new Set(requiredArray(req.body.confirmedIds, "Reviewed PO references").map(value => requiredString(value, "PO reference")))];
  if (confirmedIds?.length === 0) throw new Error("Preview and confirm at least one PO.");
  return bulkClosePurchaseOrders({ supplierId, fromDate, toDate, confirmedIds }, user);
}));

app.patch("/purchase-orders/:id", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Purchaser", "Admin"]);
  const lines = requiredArray(req.body?.lines, "Cart lines").map((line) => {
    const rawGstRate = optionalString(line?.gstRate);
    const parsedGstRate: "NA" | 0 | 5 | 12 | 18 | 40 | undefined = rawGstRate?.toUpperCase() === "NA" ? "NA" : parseOptionalGstRate(line?.gstRate);
    return {
    id: optionalString(line?.id),
    productSku: requiredString(line?.productSku, "Product"),
    warehouseId: optionalString(line?.warehouseId),
    quantityOrdered: requiredNumber(line?.quantityOrdered ?? line?.quantity, "Quantity"),
    rate: requiredNumber(line?.rate, "Rate"),
    taxableAmount: optionalNumber(line?.taxableAmount),
    gstRate: parsedGstRate,
    gstAmount: optionalNumber(line?.gstAmount),
    taxMode: optionalString(line?.taxMode) as "NA" | "Exclusive" | "Inclusive" | undefined
  };});
  return updatePurchaseOrder(req.params.id, {
    paymentMode: requiredString(req.body?.paymentMode, "Payment mode") as PaymentMode,
    cashTiming: optionalString(req.body?.cashTiming) as "In Hand" | "At Delivery" | undefined,
    deliveryMode: requiredString(req.body?.deliveryMode, "Delivery mode") as "Dealer Delivery" | "Self Collection",
    note: optionalString(req.body?.note) || "",
    status: requiredString(req.body?.status, "Status") as any,
    lines
  }, currentUser);
}));

app.post("/sales-orders", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Sales"]);
  return createSalesOrder(
    {
      allowProbationarySale: Boolean(req.body?.allowProbationarySale),
      shopId: requiredString(req.body?.shopId, "Shop"),
      billingType: (optionalString(req.body?.billingType) || "").toUpperCase() === "B2B" ? "B2B" : "B2C",
      productSku: requiredString(req.body?.productSku, "Product"),
      warehouseId: requiredString(req.body?.warehouseId, "Warehouse"),
      quantity: requiredNumber(req.body?.quantity, "Quantity"),
      rate: requiredNumber(req.body?.rate, "Rate"),
      cdTodRate: optionalNumber(req.body?.cdTodRate),
      cdAmount: optionalNumber(req.body?.cdAmount),
      todAmount: optionalNumber(req.body?.todAmount),
      taxableAmount: optionalNumber(req.body?.taxableAmount),
      gstRate: parseOptionalGstRate(req.body?.gstRate),
      gstAmount: optionalNumber(req.body?.gstAmount),
      taxMode: optionalString(req.body?.taxMode) as "NA" | "Exclusive" | "Inclusive" | undefined,
      minimumAllowedRate: typeof req.body?.minimumAllowedRate === "number" ? req.body.minimumAllowedRate : undefined,
      priceApprovalRequested: Boolean(req.body?.priceApprovalRequested),
      availableStockAtOrder: optionalNumber(req.body?.availableStockAtOrder),
      stockApprovalRequested: Boolean(req.body?.stockApprovalRequested),
      paymentMode: requiredString(req.body?.paymentMode, "Payment mode") as PaymentMode,
      cashTiming: optionalString(req.body?.cashTiming) as "In Hand" | "At Delivery" | undefined,
      deliveryMode: requiredString(req.body?.deliveryMode, "Delivery mode") as "Self Collection" | "Delivery",
      note: optionalString(req.body?.note) || "",
      location: parseOptionalLocation(req.body?.location),
      operationDate: optionalString(req.body?.operationDate),
      advancePayment: parseOptionalAdvancePayment(req.body?.advancePayment)
    },
    currentUser
  );
}));

app.post("/sales-orders/cart", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Sales"]);
  const lines = parseCartLines(req.body?.lines).map((line) => ({
    productSku: requiredString(line?.productSku, "Product"),
    specialPriceId:optionalString(line?.specialPriceId),
    quantity: requiredNumber(line?.quantity, "Quantity"),
    rate: requiredNumber(line?.rate, "Rate"),
    cdTodRate: optionalNumber(line?.cdTodRate),
    cdAmount: optionalNumber(line?.cdAmount),
    todAmount: optionalNumber(line?.todAmount),
    taxableAmount: optionalNumber(line?.taxableAmount),
    gstRate: parseOptionalGstRate(line?.gstRate) as 0 | 5 | 12 | 18 | 40 | "NA" | undefined,
    gstAmount: optionalNumber(line?.gstAmount),
    taxMode: optionalString(line?.taxMode) as "NA" | "Exclusive" | "Inclusive" | undefined,
    minimumAllowedRate: typeof line?.minimumAllowedRate === "number" ? line.minimumAllowedRate : optionalNumber(line?.minimumAllowedRate),
    priceApprovalRequested: Boolean(line?.priceApprovalRequested),
    availableStockAtOrder: optionalNumber(line?.availableStockAtOrder),
    stockApprovalRequested: Boolean(line?.stockApprovalRequested),
    note: optionalString(line?.note) || ""
  }));
  return createSalesCart({
    collectorUsername: optionalString(req.body?.collectorUsername),
    reservationId: optionalString(req.body?.reservationId),
    allowProbationarySale: Boolean(req.body?.allowProbationarySale),
    shopId: requiredString(req.body?.shopId, "Shop"),
    billingType: (optionalString(req.body?.billingType) || "").toUpperCase() === "B2B" ? "B2B" : "B2C",
    warehouseId: requiredString(req.body?.warehouseId, "Warehouse"),
    paymentMode: requiredString(req.body?.paymentMode, "Payment mode") as PaymentMode,
    cashTiming: optionalString(req.body?.cashTiming) as "In Hand" | "At Delivery" | undefined,
    deliveryMode: requiredString(req.body?.deliveryMode, "Delivery mode") as "Self Collection" | "Delivery",
    note: optionalString(req.body?.note) || "",
    location: parseOptionalLocation(req.body?.location),
    operationDate: optionalString(req.body?.operationDate),
    advancePayment: parseOptionalAdvancePayment(req.body?.advancePayment),
    lines
  }, currentUser);
}));

app.patch("/sales-orders/:id", async (req, res) => wrap(res, async () => {
  const currentUser = await getCurrentUser(req);
  if (Array.isArray(req.body?.lines)) {
    const lines = requiredArray(req.body?.lines, "Cart lines").map((line) => {
      const rawGstRate = optionalString(line?.gstRate);
      const parsedGstRate: "NA" | 0 | 5 | 12 | 18 | 40 | undefined = rawGstRate?.toUpperCase() === "NA" ? "NA" : parseOptionalGstRate(line?.gstRate);
      return {
        id: optionalString(line?.id),
        productSku: requiredString(line?.productSku, "Product"),
        warehouseId: optionalString(line?.warehouseId),
        quantity: requiredNumber(line?.quantity, "Quantity"),
        rate: requiredNumber(line?.rate, "Rate"),
        cdTodRate: optionalNumber(line?.cdTodRate),
        cdAmount: optionalNumber(line?.cdAmount),
        todAmount: optionalNumber(line?.todAmount),
        taxableAmount: optionalNumber(line?.taxableAmount),
        gstRate: parsedGstRate,
        gstAmount: optionalNumber(line?.gstAmount),
        taxMode: optionalString(line?.taxMode) as "NA" | "Exclusive" | "Inclusive" | undefined
      };
    });
    const deliveryMode = requiredString(req.body?.deliveryMode, "Delivery mode") as "Self Collection" | "Delivery";
    const status = requiredString(req.body?.status, "Status") as any;
    const canEditSalesOrders = currentUser.roles.some((role) => role === "Sales" || role === "Accounts" || role === "Warehouse Manager");
    if (!canEditSalesOrders && !currentUser.roles.includes("Admin")) {
      throw new Error("You are not allowed to perform this action.");
    }
    const updated = await updateSalesOrderGroup(req.params.id, {
      allowProbationarySale: req.body?.allowProbationarySale === true,
      paymentMode: requiredString(req.body?.paymentMode, "Payment mode") as PaymentMode,
      cashTiming: optionalString(req.body?.cashTiming) as "In Hand" | "At Delivery" | undefined,
      deliveryMode,
      note: optionalString(req.body?.note) || "",
      status,
      lines
    }, currentUser);
    await notifyWhatsAppOrderLifecycle(req.params.id, status).catch(() => undefined);
    return updated;
  }
  const status = requiredString(req.body?.status, "Status") as any;
  const deliveryMode = requiredString(req.body?.deliveryMode, "Delivery mode") as "Self Collection" | "Delivery";
  const canEditSalesOrders = currentUser.roles.some((role) => role === "Sales" || role === "Accounts" || role === "Warehouse Manager");
  const canRunWarehouseDispatchFlow =
    currentUser.roles.includes("Warehouse Manager") &&
    (
      status === "Ready for Dispatch" ||
      (deliveryMode === "Self Collection" && (status === "Self Pickup" || status === "Delivered"))
    );
  if (!canEditSalesOrders && !canRunWarehouseDispatchFlow) {
    throw new Error("You are not allowed to perform this action.");
  }
  const updated = await updateSalesOrder(req.params.id, {
    rate: requiredNumber(req.body?.rate, "Rate"),
    paymentMode: requiredString(req.body?.paymentMode, "Payment mode") as PaymentMode,
    cashTiming: optionalString(req.body?.cashTiming) as "In Hand" | "At Delivery" | undefined,
    deliveryMode,
    note: optionalString(req.body?.note) || "",
    status,
    containerWeightKg: optionalNumber(req.body?.containerWeightKg),
    weighingProofName: optionalString(req.body?.weighingProofName)
  }, currentUser);
  await notifyWhatsAppOrderLifecycle(req.params.id, status).catch(() => undefined);
  return updated;
}));

// The WhatsApp control owner can onboard the operational team without needing
// access to the wider Admin > Users workspace.  These accounts remain normal
// B CONNECT users and appear in the same audited user directory.
app.post("/whatsapp/staff-users", async (req, res) => wrap(res, async () => {
  await requireWhatsAppAdmin(req);
  const roles = Array.isArray(req.body?.roles) ? req.body.roles.map((item: unknown) => String(item) as UserRole) : [];
  return createUser({
    username: requiredString(req.body?.username, "Username"),
    fullName: requiredString(req.body?.fullName, "Full name"),
    mobileNumber: requiredString(req.body?.mobileNumber, "WhatsApp number"),
    role: roles[0] || (requiredString(req.body?.role, "Role") as UserRole),
    roles,
    warehouseIds: Array.isArray(req.body?.warehouseIds) ? req.body.warehouseIds.map((item: unknown) => String(item)) : [],
    password: optionalString(req.body?.password)
  });
}));

app.delete("/whatsapp/staff-users/:id", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppAdmin(req);
  const userId = Number(req.params.id);
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error("Valid user ID required.");
  return removeWhatsAppStaffUser(userId, currentUser);
}));

app.post("/sales-orders/reset-operational", async (_req, res) => wrap(res, async () => {
  await requireRole(_req, ["Admin"]);
  return clearSalesOperationalData();
}));

app.post("/payments", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Accounts", "Purchaser", "Sales", "Collection Agent", "Delivery"]);
  const referenceNumber = currentUser.roles.includes("Accounts")
    ? requiredString(req.body?.referenceNumber, "Reference number")
    : optionalString(req.body?.referenceNumber) || "";
  return createPayment(
    {
      side: requiredString(req.body?.side, "Side") as "Purchase" | "Sales",
      linkedOrderId: requiredString(req.body?.linkedOrderId, "Linked order"),
      amount: requiredNumber(req.body?.amount, "Amount"),
      mode: requiredString(req.body?.mode, "Payment mode") as PaymentMode,
      cashTiming: optionalString(req.body?.cashTiming) as "In Hand" | "At Delivery" | undefined,
      referenceNumber,
      voucherNumber: optionalString(req.body?.voucherNumber),
      utrNumber: optionalString(req.body?.utrNumber),
      proofName: optionalString(req.body?.proofName),
      verificationStatus: requiredString(req.body?.verificationStatus, "Verification status") as "Pending" | "Submitted" | "Verified" | "Rejected" | "Disputed" | "Resolved",
      verificationNote: optionalString(req.body?.verificationNote),
      operationDate: optionalString(req.body?.operationDate)
    },
    currentUser
  );
}));

app.post("/payments/purchase-advance", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Accounts"]);
  return createPurchaseAdvancePayment(
    {
      supplierId: requiredString(req.body?.supplierId, "Supplier"),
      amount: requiredNumber(req.body?.amount, "Amount"),
      mode: requiredString(req.body?.mode, "Payment mode") as PaymentMode,
      cashTiming: optionalString(req.body?.cashTiming) as "In Hand" | "At Delivery" | undefined,
      referenceNumber: requiredString(req.body?.referenceNumber, "Reference number"),
      voucherNumber: optionalString(req.body?.voucherNumber),
      utrNumber: optionalString(req.body?.utrNumber),
      proofName: optionalString(req.body?.proofName),
      verificationStatus: requiredString(req.body?.verificationStatus, "Verification status") as "Pending" | "Submitted" | "Verified" | "Rejected" | "Disputed" | "Resolved",
      verificationNote: optionalString(req.body?.verificationNote),
      operationDate: optionalString(req.body?.operationDate)
    },
    currentUser
  );
}));

app.delete("/payments/purchase-advance", async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Admin", "Accounts"]);
  return clearPurchaseAdvancePayments();
}));

app.patch("/payments/:id", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Accounts", "Purchaser", "Sales", "Collection Agent"]);
  const referenceNumber = currentUser.roles.includes("Accounts")
    ? requiredString(req.body?.referenceNumber, "Reference number")
    : optionalString(req.body?.referenceNumber) || "";
  return updatePayment(req.params.id, {
    amount: requiredNumber(req.body?.amount, "Amount"),
    referenceNumber,
    voucherNumber: optionalString(req.body?.voucherNumber),
    utrNumber: optionalString(req.body?.utrNumber),
    proofName: optionalString(req.body?.proofName),
    verificationStatus: requiredString(req.body?.verificationStatus, "Verification status") as any,
    verificationNote: optionalString(req.body?.verificationNote) || "",
    operationDate: optionalString(req.body?.operationDate)
  }, currentUser);
}));

app.post("/payments/upload-proof", proofUpload.single("proof"), async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Accounts", "Purchaser", "Sales", "Collection Agent", "Delivery", "Out Delivery"]);
  if (!req.file) {
    throw new Error("Proof file is required.");
  }
  const fileName = await storeProofFile("payment-proofs", req.file);
  return {
    fileName,
    originalName: req.file.originalname,
    fileUrl: `/uploads/payment-proofs/${fileName}`
  };
}));

app.post("/delivery-tasks/upload-proof", proofUpload.single("deliveryProof"), async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Delivery Manager", "In Delivery", "Out Delivery", "Delivery"]);
  if (!req.file) {
    throw new Error("Delivery proof file is required.");
  }
  const fileName = await storeProofFile("delivery-proofs", req.file);
  return {
    fileName,
    originalName: req.file.originalname,
    fileUrl: `/uploads/delivery-proofs/${fileName}`
  };
}));

app.post("/receipt-checks/upload-proof", proofUpload.single("receiptProof"), async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Warehouse Manager"]);
  if (!req.file) {
    throw new Error("Weighing proof file is required.");
  }
  const fileName = await storeProofFile("receipt-proofs", req.file);
  return {
    fileName,
    originalName: req.file.originalname,
    fileUrl: `/uploads/receipt-proofs/${fileName}`
  };
}));

app.post("/returns/upload-proof", proofUpload.single("returnProof"), async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Purchaser", "Sales"]);
  if (!req.file) {
    throw new Error("Return proof file is required.");
  }
  const fileName = await storeProofFile("return-proofs", req.file);
  return {
    fileName,
    originalName: req.file.originalname,
    fileUrl: `/uploads/return-proofs/${fileName}`
  };
}));

app.post("/payments/verify", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Accounts"]);
  return verifyPayment(
    requiredString(req.body?.paymentId, "Payment id"),
    requiredString(req.body?.verificationStatus, "Verification status") as "Pending" | "Submitted" | "Verified" | "Rejected" | "Disputed" | "Resolved",
    optionalString(req.body?.verificationNote) || "",
    currentUser
  );
}));

app.post("/goods-warrants", async (req, res) => {
  try {
    const currentUser = await requireRole(req, ["Accounts"]);
    const result = await createGoodsWarrant(
      {
        outlet: requiredString(req.body?.outlet, "Outlet") as any,
        issuedTo: optionalString(req.body?.issuedTo),
        issuerName: optionalString(req.body?.issuerName),
        amount: requiredNumber(req.body?.amount, "Amount"),
        paymentMode: requiredString(req.body?.paymentMode, "Payment mode") as "Cash" | "Cheque",
        chequeNumber: optionalString(req.body?.chequeNumber),
        cashCollectedOn: optionalString(req.body?.cashCollectedOn),
        validThrough: requiredString(req.body?.validThrough, "Valid through"),
        note: optionalString(req.body?.note)
      },
      currentUser
    );
    res.status(201).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error.";
    res.status(400).json({ message });
  }
});

app.post("/goods-warrants/bulk", async (req, res) => {
  try {
    const currentUser = await requireRole(req, ["Accounts"]);
    const result = await createBulkGoodsWarrants(
      {
        outlet: requiredString(req.body?.outlet, "Outlet") as any,
        issuedTo: optionalString(req.body?.issuedTo),
        issuerName: optionalString(req.body?.issuerName),
        receivedAmount: requiredNumber(req.body?.receivedAmount, "Received amount"),
        totalAmount: requiredNumber(req.body?.totalAmount, "Total amount"),
        denominationAmount: requiredNumber(req.body?.denominationAmount, "Voucher denomination"),
        allowedPerMonth: req.body?.allowedPerMonth === undefined ? undefined : requiredNumber(req.body?.allowedPerMonth, "Allowed vouchers per month"),
        paymentMode: requiredString(req.body?.paymentMode, "Payment mode") as "Cash" | "Cheque",
        chequeNumber: optionalString(req.body?.chequeNumber),
        cashCollectedOn: optionalString(req.body?.cashCollectedOn),
        issueStartOn: requiredString(req.body?.issueStartOn, "First issue date"),
        note: optionalString(req.body?.note)
      },
      currentUser
    );
    res.status(201).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error.";
    res.status(400).json({ message });
  }
});

app.put("/goods-warrants/:id", async (req, res) => {
  try {
    await requireRole(req, ["Accounts"]);
    const result = await updateGoodsWarrant({
      id: requiredString(req.params?.id, "Voucher id"),
      issuedTo: optionalString(req.body?.issuedTo),
      issuerName: optionalString(req.body?.issuerName),
      receivedAmount: requiredNumber(req.body?.receivedAmount, "Received amount"),
      amount: requiredNumber(req.body?.amount, "Voucher amount"),
      paymentMode: requiredString(req.body?.paymentMode, "Payment mode") as "Cash" | "Cheque",
      chequeNumber: optionalString(req.body?.chequeNumber),
      cashCollectedOn: optionalString(req.body?.cashCollectedOn),
      validThrough: requiredString(req.body?.validThrough, "Valid through"),
      note: optionalString(req.body?.note)
    });
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error.";
    res.status(400).json({ message });
  }
});

app.delete("/goods-warrants", async (req, res) => {
  try {
    await requireRole(req, ["Accounts"]);
    const result = await clearGoodsWarrants();
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error.";
    res.status(400).json({ message });
  }
});

const sicUpload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: 8 * 1024 * 1024, fields: 1 } }).single("sic");
app.post("/purchase-orders/sic-preview", async (req, res) => wrap(res, async () => {
  const user = await requireRole(req, ["Admin", "Purchaser", "Warehouse Manager"]);
  await new Promise<void>((resolve, reject) => sicUpload(req, res, error => error ? reject(error) : resolve()));
  if (!req.file || req.file.buffer.subarray(0, 5).toString() !== "%PDF-") throw new Error("Choose a SIC PDF.");
  const selectedReference = optionalString(req.body?.purchaseOrderId);
  if (!selectedReference) assertBulkProcessAllowed(user);
  const sic = await readGenesisTransferOut(new Uint8Array(req.file.buffer));
  return { sic, ...await previewPurchaseReceipt(user, sic, { name: "AAPOORTI SHOPPING MALLS LTD" }, selectedReference) };
}));

app.post("/sales-orders/document-preview/:kind", async (req, res) => wrap(res, async () => {
  const user = await requireRole(req, ["Admin", "Sales", "Warehouse Manager"]);
  const kind = req.params.kind;
  if (kind !== "sic" && kind !== "invoice") throw new Error("Choose SIC or Sales Invoice.");
  await new Promise<void>((resolve, reject) => sicUpload(req, res, error => error ? reject(error) : resolve()));
  if (!req.file || req.file.buffer.subarray(0, 5).toString() !== "%PDF-") throw new Error("Choose a PDF.");
  const selectedReference = optionalString(req.body?.salesOrderId);
  if (!selectedReference) assertBulkProcessAllowed(user);
  const bytes = new Uint8Array(req.file.buffer);
  const document = kind === "invoice" ? await readGenesisSalesInvoice(bytes) : await readGenesisTransferOut(bytes);
  const partyName = "customer" in document ? document.customer : document.site;
  const isAdmin = user.roles.includes("Admin");
  const isWarehouseManager = user.roles.includes("Warehouse Manager");
  const manager = isAdmin || isWarehouseManager || isSalesTeamManager(user);
  const warehouses = isAdmin ? [] : user.warehouseIds ?? [];
  if (!isAdmin && isWarehouseManager && !warehouses.length) throw new Error("Assign a warehouse before reviewing dispatch uploads.");
  const rows = await executeDatabaseReadTransaction(async client => (await client.query<{
    reference: string; line_id: string; barcode: string; quantity: number; name: string; aliases: string[];
  }>(`
    SELECT COALESCE(so.cart_id, so.id) AS reference, so.id AS line_id,
      COALESCE(product.barcode, '') AS barcode, so.quantity, COALESCE(product.name, '') AS name,
      ARRAY[COALESCE(product.article_name, ''), COALESCE(product.item_name, '')] AS aliases
    FROM sales_orders so
    JOIN counterparties shop ON shop.id = so.shop_id
    LEFT JOIN products product ON product.sku = so.product_sku
    WHERE so.status NOT IN ('Draft', 'Cancelled')
      AND ($1::boolean OR so.salesman_id = $2)
      AND (cardinality($3::text[]) = 0 OR NOT EXISTS (
        SELECT 1 FROM sales_orders other
        WHERE COALESCE(other.cart_id, other.id) = COALESCE(so.cart_id, so.id)
          AND NOT (other.warehouse_id = ANY($3))
      ))
      AND (
        REGEXP_REPLACE(UPPER(shop.name), '[^A-Z0-9]+', '', 'g') = REGEXP_REPLACE(UPPER($4), '[^A-Z0-9]+', '', 'g')
        OR ($5::boolean AND UPPER(TRIM(shop.name)) = 'AAPOORTI SHOPPING MALLS LTD')
      )
      AND ($6::text IS NULL OR so.cart_id = $6 OR so.id = $6)
  `, [manager, user.id, warehouses, partyName, kind === "sic", selectedReference ?? null])).rows);
  const orders = groupReceiptOrderLines(rows, ["SCART", "SO"]);
  if (selectedReference && orders.size === 0) throw new Error("The selected SO is unavailable for this customer.");
  const matched = matchSicOrders(document, [...orders.values()]);
  const selectedComparison = selectedReference
    ? matchSicOrders({ ...document, references: [selectedReference] }, [...orders.values()]).suggested
    : null;
  return { document, ...matched, selectedComparison };
}));

app.post("/purchase-orders/grc-preview", async (req, res) => wrap(res, async () => {
  const user = await requireRole(req, ["Admin", "Purchaser", "Warehouse Manager"]);
  const selectedReference = optionalString(req.body?.purchaseOrderId);
  if (!selectedReference) assertBulkProcessAllowed(user);
  const grcNumber = requiredString(req.body?.grcNumber, "GRC number");
  const documentDate = requiredString(req.body?.documentDate, "GRC date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(documentDate)) throw new Error("Use YYYY-MM-DD for the GRC date.");
  const party = { id: optionalString(req.body?.supplierId), name: optionalString(req.body?.supplierName), gstin: optionalString(req.body?.supplierGstin) };
  if (!party.id && !party.name && !party.gstin) throw new Error("Enter the supplier from the GRC.");
  const reference = optionalString(req.body?.purchaseReference);
  const lines = parseCartLines(req.body?.lines).map(line => {
    const barcode = optionalString(line?.barcode) ?? "";
    const name = optionalString(line?.name);
    const quantity = requiredNumber(line?.quantity, "Received quantity");
    if ((!barcode && !name) || quantity <= 0) throw new Error("Enter a product name or barcode and positive received quantity.");
    return { barcode, name, quantity, mrp: optionalNumber(line?.mrp) };
  });
  const grc = { grcNumber, documentDate, references: reference ? [reference] : [], lines };
  return { grc, ...await previewPurchaseReceipt(user, grc, party, selectedReference) };
}));

function assertBulkProcessAllowed(user: { username: string }) {
  if (!canUseBulkProcess(user)) throw new Error("Bulk Process is unavailable for this account.");
}

async function previewPurchaseReceipt(
  user: Awaited<ReturnType<typeof requireRole>>,
  document: { documentDate: string; references: string[]; lines: SicLine[] },
  party: { id?: string; name?: string; gstin?: string },
  selectedReference?: string
) {
  const scopedWarehouses = user.roles.includes("Admin") ? [] : user.warehouseIds ?? [];
  if (!user.roles.includes("Admin") && user.roles.includes("Warehouse Manager") && !scopedWarehouses.length) {
    throw new Error("Assign a warehouse before reviewing receipt uploads.");
  }
  const rows = await executeDatabaseReadTransaction(async client => (await client.query<{
    reference: string; line_id: string; barcode: string; quantity: number; name: string; aliases: string[];
  }>(`
    SELECT COALESCE(po.cart_id, po.id) AS reference, po.id AS line_id,
      COALESCE(product.barcode, '') AS barcode, po.quantity_ordered AS quantity,
      COALESCE(product.name, '') AS name, ARRAY[COALESCE(product.article_name, ''), COALESCE(product.item_name, '')] AS aliases
    FROM purchase_orders po
    JOIN counterparties supplier ON supplier.id = po.supplier_id
    LEFT JOIN products product ON product.sku = po.product_sku
    WHERE supplier.type = 'Supplier'
      AND CASE WHEN $5::text IS NOT NULL THEN supplier.id = $5
        WHEN $6::text IS NOT NULL THEN UPPER(TRIM(supplier.gst_number)) = UPPER(TRIM($6))
        ELSE REGEXP_REPLACE(UPPER(supplier.name), '[^A-Z0-9]+', '', 'g') = REGEXP_REPLACE(UPPER($7), '[^A-Z0-9]+', '', 'g') END
      AND po.status NOT IN ('Draft', 'Cancelled')
      AND (cardinality($1::text[]) = 0 OR NOT EXISTS (
        SELECT 1 FROM purchase_orders other
        WHERE COALESCE(other.cart_id, other.id) = COALESCE(po.cart_id, po.id)
          AND NOT (other.warehouse_id = ANY($1))
      ))
      AND (
        COALESCE(po.cart_id, po.id) = $2 OR po.id = $2
        OR COALESCE(po.cart_id, po.id) = ANY($3::text[]) OR po.id = ANY($3::text[])
        OR (po.created_at >= $4::date - INTERVAL '45 days'
          AND po.created_at < $4::date + INTERVAL '8 days')
      )
  `, [scopedWarehouses, selectedReference ?? null, document.references, document.documentDate, party.id ?? null, party.gstin ?? null, party.name ?? null])).rows);
  const orders = groupReceiptOrderLines(rows, []);
  const selected = selectedReference ? [...orders.values()].find(order => order.reference === selectedReference || order.aliases.includes(selectedReference)) : undefined;
  if (selectedReference && !selected) throw new Error("The selected PO is unavailable for this supplier.");
  const matched = matchSicOrders(document, selected ? [selected] : [...orders.values()]);
  const selectedComparison = selected ? matchSicOrders({ ...document, references: [selected.reference] }, [selected]).suggested : null;
  return { ...matched, selectedComparison };
}

function groupReceiptOrderLines(rows: (SicLine & { reference: string; line_id: string })[], numericPrefixes: string[]) {
  const orders = new Map<string, { reference: string; aliases: string[]; lines: SicLine[] }>();
  for (const row of rows) {
    const order = orders.get(row.reference) ?? { reference: row.reference, aliases: [], lines: [] };
    order.aliases.push(row.line_id);
    for (const reference of [row.reference, row.line_id]) {
      const [prefix, ...suffix] = reference.split("-");
      if (numericPrefixes.includes(prefix)) order.aliases.push(suffix.join("-"));
    }
    order.lines.push({ barcode: row.barcode, name: row.name, aliases: row.aliases, quantity: row.quantity });
    orders.set(row.reference, order);
  }
  return orders;
}

app.post("/receipt-checks", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Warehouse Manager"]);
  return createReceiptCheck(
    {
      purchaseOrderId: requiredString(req.body?.purchaseOrderId, "Purchase order"),
      warehouseId: requiredString(req.body?.warehouseId, "Warehouse"),
      receivedQuantity: requiredNumber(req.body?.receivedQuantity, "Received quantity"),
      actualMrp: optionalNumber(req.body?.actualMrp),
      actualWeightKg: requiredNumber(req.body?.actualWeightKg || 0, "Actual weight"),
      containerWeightKg: optionalNumber(req.body?.containerWeightKg) ?? 0,
      weighingProofName: optionalString(req.body?.weighingProofName),
      cashProofName: optionalString(req.body?.cashProofName),
      note: requiredString(req.body?.note, "Note"),
      confirmPartial: Boolean(req.body?.confirmPartial),
      operationDate: optionalString(req.body?.operationDate)
    },
    currentUser
  );
}));

app.patch("/receipt-checks/:id", async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Warehouse Manager", "Accounts"]);
  return updateReceiptCheck(req.params.id, {
    note: optionalString(req.body?.note) || "",
    flagged: Boolean(req.body?.flagged)
  });
}));

app.post("/purchase-returns", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Purchaser"]);
  const lines = parseCartLines(req.body?.lines).map((line) => ({
    linkedOrderLineId: optionalString(line?.linkedOrderLineId),
    productSku: requiredString(line?.productSku, "Product"),
    quantity: requiredNumber(line?.quantity, "Quantity"),
    rate: requiredNumber(line?.rate, "Rate"),
    reason: requiredString(line?.reason, "Reason") as any,
    photoName: optionalString(line?.photoName)
  }));
  return createPurchaseReturn({
    mode: requiredString(req.body?.mode, "Mode") as "Adhoc" | "Planned",
    linkedOrderId: optionalString(req.body?.linkedOrderId),
    supplierId: requiredString(req.body?.supplierId, "Supplier"),
    warehouseId: requiredString(req.body?.warehouseId, "Warehouse"),
    note: optionalString(req.body?.note) || "",
    lines
  }, currentUser);
}));

app.post("/sales-returns", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Sales"]);
  const lines = parseCartLines(req.body?.lines).map((line) => ({
    linkedOrderLineId: optionalString(line?.linkedOrderLineId),
    productSku: requiredString(line?.productSku, "Product"),
    quantity: requiredNumber(line?.quantity, "Quantity"),
    rate: requiredNumber(line?.rate, "Rate"),
    reason: requiredString(line?.reason, "Reason") as any,
    photoName: optionalString(line?.photoName)
  }));
  return createSalesReturn({
    mode: requiredString(req.body?.mode, "Mode") as "Adhoc" | "Planned",
    linkedOrderId: optionalString(req.body?.linkedOrderId),
    shopId: requiredString(req.body?.shopId, "Shop"),
    warehouseId: requiredString(req.body?.warehouseId, "Warehouse"),
    note: optionalString(req.body?.note) || "",
    lines
  }, currentUser);
}));

app.post("/delivery-tasks", async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Delivery Manager", "Accounts"]);
  const linkedOrderIds = parseLinkedOrderIds(req.body?.linkedOrderIds, req.body?.linkedOrderId);
  return createDeliveryTask({
    side: requiredString(req.body?.side, "Side") as DeliveryTask["side"],
    linkedOrderId: linkedOrderIds[0],
    linkedOrderIds,
    consignmentId: optionalString(req.body?.consignmentId),
    mode: requiredString(req.body?.mode, "Mode") as DeliveryTask["mode"],
    transportType: (optionalString(req.body?.transportType) || "Internal") as DeliveryTask["transportType"],
    vehicleNumber: optionalString(req.body?.vehicleNumber),
    freightAmount: req.body?.freightAmount === undefined ? undefined : Number(req.body?.freightAmount || 0),
    from: requiredString(req.body?.from, "From"),
    to: requiredString(req.body?.to, "To"),
    assignedTo: requiredString(req.body?.assignedTo, "Assigned to"),
    routeStops: Array.isArray(req.body?.routeStops) ? req.body.routeStops : [],
    pickupAt: optionalString(req.body?.pickupAt),
    dropAt: optionalString(req.body?.dropAt),
    routeHint: optionalString(req.body?.routeHint),
    paymentAction: (optionalString(req.body?.paymentAction) || "None") as DeliveryTask["paymentAction"],
    cashCollectionRequired: Boolean(req.body?.cashCollectionRequired),
    cashHandoverMarked: Boolean(req.body?.cashHandoverMarked),
    weightProofName: optionalString(req.body?.weightProofName),
    cashProofName: optionalString(req.body?.cashProofName),
    lastActionAt: optionalString(req.body?.lastActionAt),
    status: requiredString(req.body?.status, "Status") as DeliveryTask["status"],
    operationDate: optionalString(req.body?.operationDate)
  });
}));

app.patch("/delivery-tasks/:id", async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Warehouse Manager", "Delivery Manager", "In Delivery", "Out Delivery", "Delivery"]);
  const linkedOrderIds = parseLinkedOrderIds(req.body?.linkedOrderIds, req.body?.linkedOrderId);
  const status = requiredString(req.body?.status, "Status");
  const updated = await updateDeliveryTask(req.params.id, {
    expectedStatus: optionalString(req.body?.expectedStatus) as DeliveryTask["status"] | undefined,
    linkedOrderIds,
    consignmentId: optionalString(req.body?.consignmentId),
    assignedTo: requiredString(req.body?.assignedTo, "Assigned to"),
    transportType: (optionalString(req.body?.transportType) || "Internal") as DeliveryTask["transportType"],
    vehicleNumber: optionalString(req.body?.vehicleNumber),
    freightAmount: req.body?.freightAmount === undefined ? undefined : Number(req.body?.freightAmount || 0),
    routeStops: Array.isArray(req.body?.routeStops) ? req.body.routeStops : [],
    pickupAt: optionalString(req.body?.pickupAt),
    dropAt: optionalString(req.body?.dropAt),
    routeHint: optionalString(req.body?.routeHint),
    paymentAction: (optionalString(req.body?.paymentAction) || "None") as DeliveryTask["paymentAction"],
    status: status as any,
    cashCollectionRequired: Boolean(req.body?.cashCollectionRequired),
    cashHandoverMarked: Boolean(req.body?.cashHandoverMarked),
    weightProofName: optionalString(req.body?.weightProofName),
    cashProofName: optionalString(req.body?.cashProofName),
    lastActionAt: optionalString(req.body?.lastActionAt)
  });
  await Promise.all(linkedOrderIds.map((orderId) => notifyWhatsAppOrderLifecycle(orderId, status).catch(() => undefined)));
  return updated;
}));

app.post("/delivery-tasks/merge", async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Delivery Manager"]);
  return mergeDeliveryTasks(requiredStringArray(req.body?.taskIds, "Delivery tasks"));
}));

app.post("/delivery-dockets", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Warehouse Manager"]);
  return createSalesDockets({
    linkedOrderIds: requiredStringArray(req.body?.linkedOrderIds, "Sales orders"),
    operationDate: optionalString(req.body?.operationDate)
  }, currentUser);
}));

app.post("/delivery-consignments", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Warehouse Manager", "Delivery Manager"]);
  return createDeliveryConsignment({
    docketIds: requiredStringArray(req.body?.docketIds, "Dockets"),
    warehouseId: requiredString(req.body?.warehouseId, "Warehouse"),
    assignedTo: optionalString(req.body?.assignedTo) || "",
    status: (optionalString(req.body?.status) || "Ready") as any,
    operationDate: optionalString(req.body?.operationDate)
  }, currentUser);
}));

app.post("/notes", async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Warehouse Manager", "Delivery Manager", "Purchaser", "Accounts", "Sales", "In Delivery", "Out Delivery", "Delivery"]);
  return createNote(
    {
      entityType: requiredString(req.body?.entityType, "Entity type") as NoteRecord["entityType"],
      entityId: requiredString(req.body?.entityId, "Entity id"),
      note: requiredString(req.body?.note, "Note"),
      visibility: requiredString(req.body?.visibility, "Visibility") as NoteRecord["visibility"],
      operationDate: optionalString(req.body?.operationDate)
    },
    currentUser
  );
}));

app.get("/assistant/training-examples", async (req, res) => {
  try {
    await requireRole(req, ["Admin"]);
    res.json(await getVoiceTrainingExamples());
  } catch (error) {
    res.status(400).json({ message: error instanceof Error ? error.message : "Could not load voice training examples." });
  }
});

app.get("/push/config", async (req, res) => {
  try {
    await getCurrentUser(req);
    res.json({ publicKey: webPushPublicKey() });
  } catch (error) {
    res.status(401).json({ message: error instanceof Error ? error.message : "Unauthorized." });
  }
});

app.post("/push/subscription", async (req, res) => wrap(res, async () => {
  const currentUser = await getCurrentUser(req);
  await savePushSubscription(currentUser.id, req.body);
  return { ok: true };
}));

app.get("/whatsapp/webhook", (req, res) => {
  if (!verifyWhatsAppWebhook(req.query as Record<string, unknown>)) {
    res.status(403).send("Webhook verification failed.");
    return;
  }
  res.status(200).send(String(req.query["hub.challenge"] || ""));
});

app.post("/whatsapp/webhook", (req, res) => {
  const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody || Buffer.from(JSON.stringify(req.body || {}));
  if (!verifyWhatsAppSignature(rawBody, String(req.header("x-hub-signature-256") || ""))) {
    res.status(401).json({ message: "Invalid WhatsApp webhook signature." });
    return;
  }
  res.sendStatus(200);
  void handleWhatsAppWebhook((req.body || {}) as Record<string, unknown>).catch((error) => {
    console.error("WhatsApp webhook processing failed", error);
  });
});

app.get("/whatsapp/catalog/feed.csv", async (req, res) => {
  try {
    const csv = await getWhatsAppCatalogFeed(String(req.query.token || ""));
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Cache-Control", "private, max-age=300");
    res.send(csv);
  } catch (error) {
    res.status(403).json({ message: error instanceof Error ? error.message : "Catalogue feed unavailable." });
  }
});

app.get("/whatsapp/catalog/images/:sku", async (req, res) => {
  try {
    const image = await getWhatsAppCatalogImage(req.params.sku, String(req.query.token || ""));
    res.setHeader("Content-Type", image.contentType);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    if (image.etag) res.setHeader("ETag", image.etag);
    res.send(image.body);
  } catch (error) {
    res.status(404).json({ message: error instanceof Error ? error.message : "Catalogue image unavailable." });
  }
});

app.get('/collection-desk/staff',async(req,res)=>wrap(res,async()=>{await requireRole(req,['Admin','Sales']);return {staff:(await executeDatabaseQuery("SELECT id,username,full_name AS \"fullName\",role FROM users WHERE active AND (role=ANY($1::text[]) OR roles_json ?| $1::text[]) ORDER BY full_name",[['Collection Agent','Delivery','Out Delivery']])).rows};}));
app.get('/collection-desk',async(req,res)=>wrap(res,async()=>{const u=await requireRole(req,['Admin','Sales','Delivery','Out Delivery','Collection Agent']);return executeDatabaseTransaction(db=>collectionDesk(db,u));}));
app.post('/collection-desk/assign',async(req,res)=>wrap(res,async()=>{const u=await requireRole(req,['Admin','Sales']);await executeDatabaseTransaction(db=>assignCollection(db,u,requiredString(req.body?.orderId,'SO'),requiredString(req.body?.collector,'Collection person'),requiredString(req.body?.note,'Reason'),req.body?.version));return {ok:true};}));
app.post('/collection-desk/reports',async(req,res)=>wrap(res,async()=>{const u=await requireRole(req,['Delivery','Out Delivery','Collection Agent']);return executeDatabaseTransaction(db=>reportCollectionVisit(db,u,req.body));}));
app.post('/collection-desk/reports/:id/decision',async(req,res)=>wrap(res,async()=>{const u=await requireRole(req,['Admin','Sales']);return executeDatabaseTransaction(db=>decideCollectionVisit(db,u,String(req.params.id),req.body));}));

const retailerFinance=createRetailerFinanceService({query:executeDatabaseQuery,transaction:executeDatabaseTransaction});
const openCases=createOpenCaseService({query:executeDatabaseQuery,transaction:executeDatabaseTransaction});
app.get('/whatsapp/finance',async(req,res)=>wrap(res,async()=>{const u=await requireWhatsAppPilot(req,['Admin','Sales','Accounts','Delivery','Out Delivery','Collection Agent']);return retailerFinance.list(u,isWhatsAppAdminUser(u));}));
app.post('/whatsapp/finance/refunds',async(req,res)=>wrap(res,async()=>{const u=await requireWhatsAppPilot(req,['Admin','Sales','Accounts']);return retailerFinance.requestRefund(requiredString(req.body?.sourceOrderId,'Source order'),req.body,u,isWhatsAppAdminUser(u));}));
app.post('/whatsapp/finance/refunds/:id/:action',async(req,res)=>wrap(res,async()=>{const u=await requireWhatsAppPilot(req,['Admin','Sales','Accounts']);await retailerFinance.refundAction(req.params.id,req.params.action,req.body,u,isWhatsAppAdminUser(u));return {ok:true};}));
app.post('/whatsapp/finance/collections/:id',async(req,res)=>wrap(res,async()=>{const u=await requireWhatsAppPilot(req,['Admin','Sales','Accounts']);await retailerFinance.schedule(req.params.id,req.body,u,isWhatsAppAdminUser(u));return {ok:true};}));
app.post('/whatsapp/finance/collections/:id/pay',async(req,res)=>wrap(res,async()=>{
 const u=await requireWhatsAppPilot(req,['Admin','Sales','Accounts','Delivery','Out Delivery','Collection Agent']);
 const f=(await retailerFinance.list(u,isWhatsAppAdminUser(u))).collections.find(f=>f.order_id===req.params.id);if(!f)throw Error('Collection follow-up unavailable.');
 const mode=requiredString(req.body?.mode,'Payment mode');if(!['Cash','UPI','NEFT','RTGS','Cheque'].includes(mode))throw Error('Choose a supported payment mode.');
 if(mode!=='Cash'&&!optionalString(req.body?.proof)?.trim())throw Error('Payment evidence is required.');
 await createPayment({collectionFollowup:true,side:'Sales',linkedOrderId:req.params.id,amount:requiredNumber(req.body?.amount,'Amount'),mode:mode as PaymentMode,referenceNumber:requiredString(req.body?.reference,'Payment reference'),proofName:optionalString(req.body?.proof),verificationStatus:'Submitted',verificationNote:'Collection follow-up receipt; Accounts verification required.'},u);return {ok:true};
}));
app.get('/whatsapp/open-cases',async(req,res)=>wrap(res,async()=>{await requireWhatsAppAdmin(req);return openCases.list();}));
app.post('/whatsapp/open-cases/assign',async(req,res)=>wrap(res,async()=>{const u=await requireWhatsAppAdmin(req);await openCases.assign(requiredString(req.body?.caseKey,'Case'),req.body,u.username);return openCases.list();}));
app.get('/whatsapp/message-failures',async(req,res)=>wrap(res,async()=>{const user=await requireWhatsAppPilot(req,['Admin','Sales']);return whatsappOutbox.list(user,isWhatsAppAdminUser(user));}));
app.post('/whatsapp/message-failures/:id/:action',async(req,res)=>wrap(res,async()=>{const user=await requireWhatsAppPilot(req,['Admin','Sales']);await whatsappOutbox.act(req.params.id,req.params.action,optionalString(req.body?.note)||'',user,isWhatsAppAdminUser(user));return whatsappOutbox.list(user,isWhatsAppAdminUser(user));}));
app.get("/whatsapp/dashboard", async (req, res) => {
  try {
    const currentUser = await requireWhatsAppPilot(req, ["Admin", "Sales"]);
    res.json(await getWhatsAppDashboard(currentUser));
  } catch (error) {
    res.status(403).json({ message: error instanceof Error ? error.message : "Access denied." });
  }
});

app.get("/whatsapp/pending-count", async (req, res) => {
  try {
    const currentUser = await requireWhatsAppPilot(req, ["Admin", "Sales"]);
    res.json(await getWhatsAppPendingOrderCount(currentUser));
  } catch (error) {
    res.status(403).json({ message: error instanceof Error ? error.message : "Access denied." });
  }
});

app.get("/whatsapp/live-chat", async (req, res) => {
  try {
    const currentUser = await requireWhatsAppPilot(req, ["Admin", "Sales"]);
    res.json(await getWhatsAppLiveChat(currentUser, optionalString(req.query.ticketId)));
  } catch (error) {
    res.status(403).json({ message: error instanceof Error ? error.message : "Access denied." });
  }
});

app.post("/whatsapp/live-chat/:id/read", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppPilot(req, ["Admin", "Sales"]);
  return markWhatsAppLiveChatRead(req.params.id, currentUser);
}));

app.post("/whatsapp/live-chat/:id/update", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppPilot(req, ["Admin", "Sales"]);
  return updateWhatsAppLiveChat(req.params.id, {
    status: optionalString(req.body?.status) || undefined,
    salesmanId: req.body?.salesmanId === undefined ? undefined : requiredNumber(req.body.salesmanId, "Salesperson")
  }, currentUser);
}));

app.post("/whatsapp/live-chat/:id/order", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppPilot(req, ["Admin", "Sales"]);
  const rawLines = Array.isArray(req.body?.lines) ? req.body.lines : [req.body];
  return createWhatsAppDraftFromLiveChat(req.params.id, {
    draftId: optionalString(req.body?.draftId),
    lines: rawLines.map((line: Record<string, unknown>, index: number) => ({
      productSku: requiredString(line?.productSku, `Product ${index + 1}`),
      quantity: requiredNumber(line?.quantity, `Quantity ${index + 1}`),
      rate: requiredNumber(line?.rate, `Rate ${index + 1}`),
      cdPercent: optionalNumber(line?.cdPercent) || 0,
      todPercent: optionalNumber(line?.todPercent) || 0
    })),
    warehouseId: requiredString(req.body?.warehouseId, "Warehouse"),
    paymentMode: requiredString(req.body?.paymentMode || "NEFT", "Payment mode") as PaymentMode,
    cashTiming: optionalString(req.body?.cashTiming),
    deliveryMode: String(req.body?.deliveryMode || "Delivery") === "Self Collection" ? "Self Collection" : "Delivery",
    note: optionalString(req.body?.note)
  }, currentUser);
}));

app.post("/whatsapp/setup/subscribe", async (req, res) => wrap(res, async () => {
  await requireWhatsAppAdmin(req);
  return subscribeWhatsAppBusinessAccount();
}));

app.post("/whatsapp/setup/catalog", async (req, res) => wrap(res, async () => {
  await requireWhatsAppAdmin(req);
  return configureWhatsAppCommerce();
}));

app.post("/whatsapp/catalog/images/import", async (req, res) => wrap(res, async () => {
  await requireWhatsAppAdmin(req);
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  return importWhatsAppCatalogImages(entries.map((entry: Record<string, unknown>) => ({
    sku: requiredString(entry.sku, "Product SKU"),
    sourceUrl: requiredString(entry.sourceUrl, "Image URL")
  })));
}));

app.post("/whatsapp/setup/test-retailers", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppAdmin(req);
  return seedWhatsAppTestRetailers(currentUser);
}));

app.post("/whatsapp/setup/test-products", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppAdmin(req);
  return seedWhatsAppTestProducts(currentUser);
}));

app.delete("/whatsapp/setup/test-activity", async (req, res) => wrap(res, async () => {
  await requireWhatsAppAdmin(req);
  return clearWhatsAppTestActivity();
}));

app.delete("/whatsapp/orders", async (req, res) => wrap(res, async () => {
  await requireWhatsAppAdmin(req);
  return clearWhatsAppOrderDrafts();
}));

app.get("/whatsapp/setup/status", async (req, res) => {
  try {
    await requireWhatsAppAdmin(req);
    res.json(await getWhatsAppMetaDiagnostics());
  } catch (error) {
    res.status(400).json({ message: error instanceof Error ? error.message : "WhatsApp diagnostics failed." });
  }
});

app.post("/whatsapp/retailers", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppAdmin(req);
  const salesmanId = requiredNumber(req.body?.salesmanId, "Salesperson");
  return saveWhatsAppRetailer({
    counterpartyId: requiredString(req.body?.counterpartyId, "Retailer"),
    phone: requiredString(req.body?.phone, "WhatsApp number"),
    salesmanId,
    defaultWarehouseId: requiredString(req.body?.defaultWarehouseId, "Warehouse"),
    billingType: String(req.body?.billingType || "B2C") === "B2B" ? "B2B" : "B2C",
    paymentMode: requiredString(req.body?.paymentMode || "NEFT", "Payment mode") as PaymentMode,
    cashTiming: optionalString(req.body?.cashTiming),
    deliveryMode: String(req.body?.deliveryMode || "Delivery") === "Self Collection" ? "Self Collection" : "Delivery",
    optedIn: Boolean(req.body?.optedIn),
    active: req.body?.active !== false
  }, currentUser);
}));

app.post("/whatsapp/retailers/create", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppAdmin(req);
  const name = requiredString(req.body?.name, "Retailer name");
  const mobileNumber = requiredString(req.body?.phone, "WhatsApp number");
  const created = await createCounterparty({
    type: "Shop", name, gstNumber: optionalString(req.body?.gstNumber) || "N/A", bankName: "N/A", bankAccountNumber: "N/A", ifscCode: "N/A",
    mobileNumber, address: optionalString(req.body?.address) || "WhatsApp onboarding", city: optionalString(req.body?.city) || "", contactPerson: optionalString(req.body?.contactPerson) || name,
    allowLaterCollection: Boolean(req.body?.allowLaterCollection), allowPartialCollection: req.body?.allowPartialCollection !== false, allowChequeCollection: req.body?.allowChequeCollection !== false, collectionTolerance: optionalNumber(req.body?.collectionTolerance)
  }, currentUser);
  const retailer = created.counterparties.find((item) => item.type === "Shop" && item.name === name && item.mobileNumber === mobileNumber);
  if (!retailer) throw new Error("Retailer was created but could not be mapped.");
  return saveWhatsAppRetailer({
    counterpartyId: retailer.id, phone: mobileNumber, salesmanId: requiredNumber(req.body?.salesmanId, "Salesperson"), defaultWarehouseId: requiredString(req.body?.defaultWarehouseId, "Warehouse"),
    billingType: "B2C", paymentMode: requiredString(req.body?.paymentMode || "NEFT", "Payment mode") as PaymentMode, deliveryMode: "Delivery", optedIn: Boolean(req.body?.optedIn), active: true
  }, currentUser);
}));

app.delete("/whatsapp/retailers/:id", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppAdmin(req);
  return removeWhatsAppRetailer(req.params.id, currentUser);
}));

app.post("/whatsapp/price-rules", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppAdmin(req);
  return saveWhatsAppPriceRule({
    counterpartyId: requiredString(req.body?.counterpartyId, "Retailer"),
    productSku: requiredString(req.body?.productSku, "Product"),
    specialRate: requiredNumber(req.body?.specialRate, "Special rate"),
    cdPercent: optionalNumber(req.body?.cdPercent) || 0,
    todPercent: optionalNumber(req.body?.todPercent) || 0,
    minimumQuantity: optionalNumber(req.body?.minimumQuantity) || 1,
    validUntil: optionalString(req.body?.validUntil),
    active: req.body?.active !== false
  }, currentUser);
}));

app.post("/whatsapp/offers", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppAdmin(req);
  const lines = parseCartLines(req.body?.lines).map((line) => ({
    productSku: requiredString(line.productSku, "Product"),
    quantity: requiredNumber(line.quantity, "Quantity"),
    rate: requiredNumber(line.rate, "Rate"),
    cdPercent: optionalNumber(line.cdPercent) || 0,
    todPercent: optionalNumber(line.todPercent) || 0,
    minimumQuantity: optionalNumber(line.minimumQuantity) || 1,
    maxQuantity: Math.max(0, optionalNumber(line.maxQuantity) || 0)
  }));
  return createWhatsAppOffer({
    counterpartyIds: requiredStringArray(req.body?.counterpartyIds, "Retailers"),
    expiresAt: requiredString(req.body?.expiresAt, "Expiry"),
    lines
  }, currentUser);
}));

app.post("/whatsapp/broadcasts", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppAdmin(req);
  return sendWhatsAppBroadcast({
    training: req.body?.training === true,
    counterpartyIds: requiredStringArray(req.body?.counterpartyIds, "Retailers"),
    message: optionalString(req.body?.message) || "",
    title: optionalString(req.body?.title),
    templateName: optionalString(req.body?.templateName),
    templateParameters: Array.isArray(req.body?.templateParameters)
      ? req.body.templateParameters.map((item: unknown) => String(item ?? "").trim()).filter(Boolean)
      : []
  }, currentUser);
}));

const saveWhatsAppRetailerPreferences = async (req: express.Request, res: express.Response) => wrap(res, async () => {
  const currentUser = await requireWhatsAppAdmin(req);
  return updateWhatsAppRetailerPreferences(String(req.params.id), {
    marketingOptIn: req.body?.marketingOptIn !== false,
    tags: Array.isArray(req.body?.tags) ? req.body.tags.map((item: unknown) => String(item ?? "")) : [],
    allowLaterCollection: req.body?.allowLaterCollection === undefined ? undefined : Boolean(req.body.allowLaterCollection),
    allowPartialCollection: req.body?.allowPartialCollection === undefined ? undefined : Boolean(req.body.allowPartialCollection),
    allowChequeCollection: req.body?.allowChequeCollection === undefined ? undefined : Boolean(req.body.allowChequeCollection),
    collectionTolerance: req.body?.collectionTolerance === undefined ? undefined : optionalNumber(req.body.collectionTolerance)
  }, currentUser);
});
// The operational UI uses its common POST submit helper. Keep PATCH for API clients,
// and accept POST too so retailer privilege controls never land on a missing route.
app.patch("/whatsapp/retailers/:id/preferences", saveWhatsAppRetailerPreferences);
app.post("/whatsapp/retailers/:id/preferences", saveWhatsAppRetailerPreferences);

app.get("/whatsapp/settlements", async (req, res) => wrap(res, async () => {
  await requireWhatsAppAdmin(req);
  const result = await executeDatabaseQuery<Record<string, unknown>>(`WITH last_settlement AS (
      SELECT entity_id, MAX(created_at) AS settled_at
      FROM note_records
      WHERE entity_type='Delivery' AND note LIKE 'WhatsApp settlement%'
      GROUP BY entity_id
    )
    SELECT p.created_by, p.mode, COALESCE(SUM(p.amount),0) AS amount, COUNT(*)::int AS entries,
      MAX(last_settlement.settled_at) AS last_settled_at
    FROM payments p
    LEFT JOIN users u ON u.full_name=p.created_by
    LEFT JOIN last_settlement ON last_settlement.entity_id=u.id::text
    WHERE p.side='Sales' AND p.reference_number LIKE 'WA-%'
      AND p.created_at > COALESCE(last_settlement.settled_at,'epoch'::timestamptz)
    GROUP BY p.created_by,p.mode
    ORDER BY p.created_by,p.mode`);
  return { rows: result.rows };
}));

app.get("/whatsapp/collection-alerts", async (req, res) => wrap(res, async () => {
  await requireWhatsAppAdmin(req);
  const result = await executeDatabaseQuery<Record<string, unknown>>(`SELECT id,entity_id,note,created_at
    FROM note_records
    WHERE entity_type='Delivery' AND note LIKE 'Collection approval alert%'
      AND NOT EXISTS (SELECT 1 FROM note_records decision WHERE decision.entity_type='Delivery' AND decision.entity_id=note_records.entity_id AND decision.note LIKE 'Collection exception % by WhatsApp Admin.%')
    ORDER BY created_at DESC LIMIT 100`);
  return { rows: result.rows };
}));

app.post("/whatsapp/collection-alerts/:taskId/decision", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppAdmin(req);
  const decision = String(req.body?.decision || "").toLowerCase();
  if (!["approved", "rejected"].includes(decision)) throw new Error("Decision must be approved or rejected.");
  await executeDatabaseQuery(`INSERT INTO note_records (id,entity_type,entity_id,note,created_by,visibility,created_at)
    VALUES ($1,'Delivery',$2,$3,$4,'Operational',NOW())`, [
    `COLDEC-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    req.params.taskId,
    `Collection exception ${decision} by WhatsApp Admin.`,
    currentUser.fullName
  ]);
  return { ok: true };
}));

app.post("/whatsapp/registrations/:id/approve", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppAdmin(req);
  return approveWhatsAppRegistration(req.params.id, {
    salesmanId: requiredNumber(req.body?.salesmanId, "Salesperson"),
    defaultWarehouseId: requiredString(req.body?.defaultWarehouseId, "Warehouse"),
    paymentMode: requiredString(req.body?.paymentMode || "NEFT", "Payment mode") as PaymentMode,
    deliveryMode: String(req.body?.deliveryMode || "Delivery") === "Self Collection" ? "Self Collection" : "Delivery"
  }, currentUser);
}));

const returnPhotoUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:8*1024*1024},fileFilter:(_req,file,cb)=>{if(!['image/jpeg','image/png','image/webp'].includes(file.mimetype))return cb(new Error('A JPEG, PNG or WebP photo is required.'));cb(null,true);}});
app.post('/delivery-exceptions/:id/photos/:stage',async(req,res,next)=>{
  try{const user=await requireRole(req,['Admin','Sales','Delivery','Out Delivery','Warehouse Manager']);await deliveryExceptionService.authorizePhoto(req.params.id,req.params.stage,typeof req.query.lineId==='string'?req.query.lineId:null,user,isWhatsAppAdminUser(user));returnPhotoUpload.single('photo')(req,res,next);}catch(error){res.status(403).json({message:error instanceof Error?error.message:'Photo upload denied.'});}
},async(req,res)=>wrap(res,async()=>{
  const user=await requireRole(req,['Admin','Sales','Delivery','Out Delivery','Warehouse Manager']);if(!req.file)throw Error('Take or upload a photo first.');await deliveryExceptionService.addPhoto(req.params.id,req.params.stage,typeof req.query.lineId==='string'?req.query.lineId:null,req.file.buffer,user,isWhatsAppAdminUser(user));return deliveryExceptionService.list(user,isWhatsAppAdminUser(user));
}));
app.get('/delivery-exceptions/:id/photos/:photoId',async(req,res)=>{
  try{const user=await requireRole(req,['Admin','Sales','Delivery','Out Delivery','Warehouse Manager']);const photo=await deliveryExceptionService.photo(req.params.id,req.params.photoId,user,isWhatsAppAdminUser(user));res.setHeader('Content-Type',photo.mime_type);res.setHeader('Cache-Control','private, no-store');res.send(photo.image_bytes);}catch(error){res.status(403).json({message:error instanceof Error?error.message:'Photo access denied.'});}
});
app.post('/delivery-dcos/:id/return-remaining',async(req,res)=>wrap(res,async()=>{const user=await requireRole(req,['Admin','Delivery','Out Delivery']);return deliveryExceptionService.returnRemaining(req.params.id,requiredString(req.body?.reason,'Reason'),user,isWhatsAppAdminUser(user));}));
app.post('/delivery-dcos/:id/payment-promise',async(req,res)=>wrap(res,async()=>{const user=await requireRole(req,['Delivery','Out Delivery','Collection Agent']);return retailerFinance.promise(req.params.id,requiredString(req.body?.orderId,'Order'),req.body,user);}));
app.get('/delivery-exceptions',async(req,res)=>{
  try{const user=await requireRole(req,['Admin','Sales','Delivery','Out Delivery','Warehouse Manager']);res.json(await deliveryExceptionService.list(user,isWhatsAppAdminUser(user)));}catch(error){res.status(403).json({message:error instanceof Error?error.message:'Access denied.'});}
});
app.post('/delivery-exceptions/:id/:action',async(req,res)=>wrap(res,async()=>{
  const user=await requireRole(req,['Admin','Sales','Delivery','Out Delivery','Warehouse Manager']);const admin=isWhatsAppAdminUser(user);const {id,action}=req.params;const v=Number(req.body?.revision);
  if(action==='open')await deliveryExceptionService.open(id,requiredString(req.body?.orderId,'Order'),requiredString(req.body?.kind,'Exception'),user,admin);
  else if(action==='save')await deliveryExceptionService.save(id,req.body?.report,v,user,admin);
  else if(action==='submit')await deliveryExceptionService.submit(id,v,user,admin);
  else if(action==='withdraw')await deliveryExceptionService.withdraw(id,v,user,admin);
  else if(action==='decide')await deliveryExceptionService.decide(id,{decision:requiredString(req.body?.decision,'Decision'),note:requiredString(req.body?.note,'Reason'),dueAt:optionalString(req.body?.dueAt),revision:v},user,admin);
  else if(action==='retry')await deliveryExceptionService.retryNotifications(id,user,admin);
  else if(action==='handover')await deliveryExceptionService.handover(id,v,user,admin);
  else if(action==='save-receipt')await deliveryExceptionService.saveReceipt(id,req.body?.receipt,v,user);
  else if(action==='receive')await deliveryExceptionService.finalizeReceipt(id,v,user);
  else if(action==='collect'){
    const row=await deliveryExceptionService.get(id,user,admin);
    if(!row.canEdit||!row.bill_adjusted_at)throw Error('The assigned agent can collect after seller approval.');
    const mode=requiredString(req.body?.mode,'Payment mode');if(!['Cash','UPI'].includes(mode))throw Error('Select Cash or UPI for this collection.');
    await createPayment({side:'Sales',linkedOrderId:row.order_id,exceptionId:id,exceptionRevision:v,amount:requiredNumber(req.body?.amount,'Amount'),mode:mode as PaymentMode,referenceNumber:requiredString(req.body?.reference,'Collection reference'),utrNumber:optionalString(req.body?.utr),verificationStatus:'Submitted',verificationNote:`Adjusted delivery collection for ${id}`},user);
  }
  else throw Error('Unknown delivery exception action.');
  void processDeliveryExceptions().catch(error=>console.error('Delivery exception notifications failed',error));
  return deliveryExceptionService.list(user,admin);
}));

app.get("/whatsapp/packing-reviews",async(req,res)=>{
  try{const user=await requireWhatsAppPilot(req,["Admin","Sales","Warehouse Manager"]);res.json(await packingService.list(user,isWhatsAppAdminUser(user)));}
  catch(error){res.status(403).json({message:error instanceof Error?error.message:"Access denied."});}
});
app.post("/whatsapp/packing-reviews/:id/:action",async(req,res)=>wrap(res,async()=>{
  const user=await requireWhatsAppPilot(req,["Admin","Sales","Warehouse Manager"]);const admin=isWhatsAppAdminUser(user);
  if(req.params.action==='open')await packingService.open(req.params.id,user,admin);
  else if(req.params.action==='report')await packingService.report(req.params.id,{lines:req.body?.lines,reason:optionalString(req.body?.reason)||'',weight:req.body?.weight==null||req.body.weight===''?null:Number(req.body.weight),machineBroken:req.body?.machineBroken===true},user,admin);
  else if(req.params.action==='finalize')await packingService.finalize(req.params.id,user,admin);
  else await packingService.act(req.params.id,{action:req.params.action,note:optionalString(req.body?.note)||'',balance:optionalString(req.body?.balance)},user,admin);
  void processWhatsAppPackingReviews().catch(error=>console.error('Packing review notification failed',error));
  return packingService.list(user,admin);
}));

app.get("/whatsapp/confirmations", async (req,res) => {
  try {const user=await requireWhatsAppPilot(req,["Admin","Sales"]);res.json(await confirmationService.list(user,isWhatsAppAdminUser(user)));}
  catch(error){res.status(403).json({message:error instanceof Error?error.message:"Access denied."});}
});
app.post("/whatsapp/confirmations/:id/:action", async (req,res)=>wrap(res,async()=>{
  const user=await requireWhatsAppPilot(req,["Admin","Sales"]);
  await confirmationService.act(req.params.id,{action:req.params.action,date:optionalString(req.body?.date),note:optionalString(req.body?.note)||""},user,isWhatsAppAdminUser(user));
  void processWhatsAppConfirmations().catch(error=>console.error("Confirmation follow-up failed",error));
  return confirmationService.list(user,isWhatsAppAdminUser(user));
}));

app.get("/whatsapp/shortages", async (req, res) => {
  try { const user = await requireWhatsAppPilot(req, ["Admin", "Sales", "Purchaser"]); res.json(await shortageService.list(user, isWhatsAppAdminUser(user))); }
  catch (error) { res.status(403).json({ message: error instanceof Error ? error.message : "Access denied." }); }
});
app.post("/whatsapp/shortages/:id/:action", async (req, res) => wrap(res, async () => {
  const user = await requireWhatsAppPilot(req, ["Admin", "Sales", "Purchaser"]);
  const admin = isWhatsAppAdminUser(user);
  const caseId = req.params.id;
  const note = optionalString(req.body?.note) || "";
  if (req.params.action === "purchase") await shortageService.purchase(caseId, {
    decision: req.body?.decision, supplierId: optionalString(req.body?.supplierId) || "", expectedAt: optionalString(req.body?.expectedAt) || "", note,
    lines: (req.body?.decision === "Cancel" ? [] : parseCartLines(req.body?.lines)).map(line => ({ productSku: requiredString(line.productSku, "Product"), rate: requiredNumber(line.rate, "Rate"), gstRate: requiredNumber(line.gstRate, "GST rate") }))
  }, user, admin);
  else if (req.params.action === "choice") await shortageService.choose(caseId, req.body?.choice, user, admin, note);
  else if (req.params.action === "supply") await shortageService.supplyDecision(caseId, { decision: req.body?.decision, expectedAt: optionalString(req.body?.expectedAt), note }, user, admin);
  else if (req.params.action === "followup") await shortageService.followup(caseId, requiredString(req.body?.date, "Follow-up date"), note, user, admin);
  else if (req.params.action === "resubmit") await shortageService.reopenPurchase(caseId, user, admin, note);
  else if (req.params.action === "retry") await shortageService.retryNotifications(caseId, user, admin);
  else throw new Error("Unknown shortage action.");
  void processWhatsAppShortages().catch(error => console.error("Shortage processing failed", error));
  return shortageService.list(user, admin);
}));

app.post("/whatsapp/drafts/:id/review", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppPilot(req, ["Admin", "Sales"]);
  const lines = parseCartLines(req.body?.lines).map((line) => ({
    id: requiredString(line.id, "Draft line"),
    quantity: requiredNumber(line.quantity, "Quantity"),
    rate: requiredNumber(line.rate, "Rate"),
    cdPercent: optionalNumber(line.cdPercent) || 0,
    todPercent: optionalNumber(line.todPercent) || 0
  }));
  return reviewWhatsAppDraft(req.params.id, {
    warehouseId: requiredString(req.body?.warehouseId, "Warehouse"),
    billingType: String(req.body?.billingType || "B2C") === "B2B" ? "B2B" : "B2C",
    paymentMode: requiredString(req.body?.paymentMode || "NEFT", "Payment mode") as PaymentMode,
    cashTiming: optionalString(req.body?.cashTiming),
    deliveryMode: String(req.body?.deliveryMode || "Delivery") === "Self Collection" ? "Self Collection" : "Delivery",
    note: optionalString(req.body?.note),
    lines
  }, currentUser);
}));

app.post("/whatsapp/drafts/:id/deny", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppPilot(req, ["Admin", "Sales"]);
  return denyWhatsAppDraft(req.params.id, requiredString(req.body?.reason, "Denial reason"), currentUser);
}));

app.post("/whatsapp/drafts/:id/invoice", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppPilot(req, ["Admin", "Sales", "Accounts"]);
  return sendWhatsAppInvoiceSummary(req.params.id, currentUser);
}));

app.post("/whatsapp/drafts/:id/status", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppPilot(req, ["Admin", "Sales", "Warehouse Manager", "Delivery Manager"]);
  return sendWhatsAppOrderUpdate(
    req.params.id,
    requiredString(req.body?.status, "Status"),
    optionalString(req.body?.note) || "",
    currentUser
  );
}));

app.post("/whatsapp/service-tickets/:id/reply", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppPilot(req, ["Admin", "Sales"]);
  return replyWhatsAppServiceTicket(
    req.params.id,
    requiredString(req.body?.message, "Reply"),
    Boolean(req.body?.close),
    currentUser
  );
}));

app.post("/whatsapp/wishlists/:id/available", async (req, res) => wrap(res, async () => {
  const currentUser = await requireWhatsAppPilot(req, ["Admin", "Sales"]);
  return resolveWhatsAppWishlist(
    req.params.id,
    requiredString(req.body?.productSku, "Product"),
    optionalString(req.body?.note) || "",
    currentUser
  );
}));

app.get("/assistant/training-examples/:id/audio", async (req, res) => {
  try {
    await requireRole(req, ["Admin"]);
    const audio = await getVoiceTrainingAudio(req.params.id);
    if (!audio?.audio_data) {
      res.status(404).json({ message: "Voice sample not found." });
      return;
    }
    res.setHeader("Content-Type", audio.audio_mime_type || "audio/webm");
    res.setHeader("Content-Length", String(audio.audio_data.length));
    res.setHeader("Content-Disposition", `inline; filename="${String(audio.audio_file_name || "voice-sample.webm").replace(/[^a-zA-Z0-9._-]/g, "-")}"`);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.send(audio.audio_data);
  } catch (error) {
    res.status(400).json({ message: error instanceof Error ? error.message : "Could not load voice sample." });
  }
});

app.post("/assistant/training-examples", voiceTrainingUpload.single("audio"), async (req, res) => wrap(res, async () => {
  const currentUser = await requireRole(req, ["Admin"]);
  return createVoiceTrainingExample({
    title: requiredString(req.body?.title, "Training title"),
    commandText: requiredString(req.body?.commandText, "Command text"),
    recognizedText: optionalString(req.body?.recognizedText) || "",
    trainingModule: requiredVoiceTrainingModule(req.body?.trainingModule),
    actionType: requiredString(req.body?.actionType, "Action type"),
    actionGuide: requiredString(req.body?.actionGuide, "Action guide"),
    language: optionalString(req.body?.language) || "hinglish",
    audioFileName: req.file?.originalname,
    audioMimeType: req.file?.mimetype,
    audioData: req.file?.buffer
  }, currentUser);
}));

app.patch("/assistant/training-examples/:id", async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Admin"]);
  return updateVoiceTrainingExample(req.params.id, {
    title: requiredString(req.body?.title, "Training title"),
    commandText: requiredString(req.body?.commandText, "Command text"),
    recognizedText: optionalString(req.body?.recognizedText) || "",
    trainingModule: requiredVoiceTrainingModule(req.body?.trainingModule),
    actionType: requiredString(req.body?.actionType, "Action type"),
    actionGuide: requiredString(req.body?.actionGuide, "Action guide"),
    language: optionalString(req.body?.language) || "hinglish",
    active: req.body?.active !== false
  });
}));

app.delete("/assistant/training-examples/:id", async (req, res) => wrap(res, async () => {
  await requireRole(req, ["Admin"]);
  await deleteVoiceTrainingExample(req.params.id);
  return getVoiceTrainingExamples();
}));

app.post("/assistant/transcribe", assistantAudioUpload.single("audio"), async (req, res) => wrap(res, async () => {
  if (process.env.LOCAL_WHISPER_ENABLED === "false" || (isProduction && process.env.LOCAL_WHISPER_ENABLED !== "true")) {
    throw new Error("Local speech transcription is disabled.");
  }
  const currentUser = await getCurrentUser(req);
  if (!req.file?.path) throw new Error("Voice recording is required.");
  try {
    const snapshot = await getSnapshot(currentUser);
    const vocabulary = Array.from(new Set([
      ...snapshot.counterparties.map((item) => item.name),
      ...snapshot.products.flatMap((item) => [item.name, item.sku, item.brand || "", item.shortName || ""])
    ].filter(Boolean)));
    const promptPrefix = "Aapoorti sales and purchase order in Hindi and English. Preserve quantities, rates, party names and product brand names. Vocabulary: ";
    let prompt = promptPrefix;
    for (const item of vocabulary) {
      if (prompt.length + item.length + 2 > 2_900) break;
      prompt += `${item}, `;
    }
    const requestedLanguage = optionalString(req.body?.language);
    const result = await transcribeLocalAudio(req.file.path, prompt, requestedLanguage === "english" ? "en" : "hi");
    if (!result.text) throw new Error("Local speech engine did not detect speech in the recording.");
    return { ...result, engine: "local-whisper" };
  } finally {
    await rm(req.file.path, { force: true });
  }
}));

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof multer.MulterError) {
    const message = error.code === "LIMIT_FILE_SIZE"
      ? `Proof file is too large. Maximum size is ${Number(process.env.MAX_UPLOAD_BYTES || 8 * 1024 * 1024)} bytes.`
      : error.message;
    res.status(400).json({ message });
    return;
  }
  if (error instanceof Error && error.message.includes("proof files are allowed")) {
    res.status(400).json({ message: error.message });
    return;
  }
  if (error instanceof Error && (error.message.includes("assistant audio format") || error.message.includes("voice training audio format"))) {
    res.status(400).json({ message: error.message });
    return;
  }
  console.error("Unhandled API error", error);
  res.status(500).json({ message: "Unexpected server error." });
});

app.post("/assistant/query", async (req, res) => wrap(res, async () => {
  const currentUser = await getCurrentUser(req);
  const text = requiredString(req.body?.text, "Assistant request");
  if (text.length > 2_000) throw new Error("Assistant request is too long.");
  const responseLanguage = optionalString(req.body?.responseLanguage) === "english" ? "english" : "hinglish";
  return runAssistant(text, await getSnapshot(currentUser), currentUser, responseLanguage);
}));

await bootstrapGenesisSnapshot().catch(() => console.error("Genesis handover initialization failed; Genesis remains unavailable until its separate database is configured."));

if (isProduction && process.env.RENDER_SERVICE_ID === "srv-d78i0g75r7bs73f5d0o0") {
  const recovered = await executeDatabaseTransaction(recoverStagedDeliveries);
  if (recovered) console.info("C21 staged docket recovery", recovered);
}

app.listen(port, () => {
  console.log(`API listening on port ${port} (${process.env.NODE_ENV || "development"}); proof storage: ${r2Enabled ? "Cloudflare R2" : "local filesystem"}`);
  warmLocalSpeechModel();
  if (process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_BUSINESS_ACCOUNT_ID) {
    void ensureDcoCheckboxFlow().catch((error) => console.error("DCO checkbox Flow setup failed:", error instanceof Error ? error.message : "Unknown error"));
  }
  let messageSweep=false,closureSweep=false;
  const retryWhatsApp=async()=>{if(messageSweep)return;messageSweep=true;try{await whatsappOutbox.sweep();}catch(error){console.error('WhatsApp retry failed',error);}finally{messageSweep=false;}};
  const closeWhatsApp=async()=>{if(closureSweep)return;closureSweep=true;try{await orderClosureService.sweep();}catch(error){console.error('WhatsApp final closure failed',error);}finally{closureSweep=false;}};
  let financeSweep=false;const reconcileFinance=async()=>{if(financeSweep)return;financeSweep=true;try{await retailerFinance.sweep();}catch(e){console.error('Retailer finance processing failed',e);}finally{financeSweep=false;}};void reconcileFinance();setInterval(()=>void reconcileFinance(),30_000).unref();
  void retryWhatsApp();void closeWhatsApp();setInterval(()=>{void retryWhatsApp();void closeWhatsApp();},30_000).unref();
  void processWhatsAppShortages().catch(error => console.error("Shortage processing failed", error));
  setInterval(() => { void processWhatsAppShortages().catch(error => console.error("Shortage processing failed", error)); }, 30_000).unref();
  void processWhatsAppPackingReviews().catch(error=>console.error('Packing review processing failed',error));
  void processDeliveryExceptions().catch(error=>console.error('Delivery exception processing failed',error));
  setInterval(()=>{void processDeliveryExceptions().catch(error=>console.error('Delivery exception processing failed',error));},3_000).unref();
  setInterval(()=>{void processWhatsAppPackingReviews().catch(error=>console.error('Packing review processing failed',error));},30_000).unref();
  void processWhatsAppConfirmations().catch(error=>console.error("Confirmation follow-up failed",error));
  setInterval(()=>{void processWhatsAppConfirmations().catch(error=>console.error("Confirmation follow-up failed",error));},30_000).unref();
  void autoCloseInactiveWhatsAppLiveChats().catch((error) => console.error("WhatsApp live-chat inactivity sweep failed", error));
  setInterval(() => {
    void autoCloseInactiveWhatsAppLiveChats().catch((error) => console.error("WhatsApp live-chat inactivity sweep failed", error));
  }, 60_000).unref();
});

async function storeProofFile(category: ProofCategory, file: Express.Multer.File) {
  if (r2Enabled) return putProofObject(category, file);
  if (!file.filename) throw new Error("Local proof upload did not produce a file name.");
  return file.filename;
}

async function wrap(res: express.Response, run: () => Promise<unknown>) {
  try {
    let result = await run();
    // Mutations also return snapshots; keep the same warehouse visibility as login/refresh.
    if (result && typeof result === "object" && ("salesOrders" in result || "snapshot" in result)) {
      const user = await getCurrentUser(res.req);
      if (isWhatsAppWarehouseUser(user)) {
        const snapshot = await getSnapshot(user);
        result = "salesOrders" in result ? snapshot : { ...result, snapshot };
      }
    }
    res.status(201).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error.";
    res.status(400).json({ message });
  }
}

async function requireRole(req: express.Request, allowedRoles: UserRole[]) {
  const user = await getCurrentUser(req);
  if (!user || !user.roles.some((role) => allowedRoles.includes(role))) {
    throw new Error("You are not allowed to perform this action.");
  }
  return user;
}

async function requireWhatsAppPilot(req: express.Request, allowedRoles: UserRole[]) {
  const user = await requireRole(req, allowedRoles);
  return user;
}

async function requireWhatsAppAdmin(req: express.Request) {
  const user = await requireWhatsAppPilot(req, ["Admin", "Sales"]);
  if (!isWhatsAppAdminUser(user)) throw new Error("Only the WhatsApp admin can perform this action.");
  return user;
}

async function getCurrentUser(req: express.Request) {
  const token = getBearerToken(req);
  if (!token) {
    throw new Error("Session token missing.");
  }
  const user = await getUserBySessionToken(token);
  if (!user) {
    throw new Error("Session expired. Login again.");
  }
  return user;
}

function parseLinkedOrderIds(value: unknown, fallbackValue?: unknown) {
  if (Array.isArray(value)) {
    const ids = value.map((item) => String(item).trim()).filter(Boolean);
    if (ids.length > 0) return ids;
  }
  const text = String(value || fallbackValue || "").trim();
  if (!text) {
    throw new Error("At least one linked order is required.");
  }
  return text.split(",").map((item) => item.trim()).filter(Boolean);
}

function parseCartLines(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("At least one cart product is required.");
  }
  return value as Array<Record<string, any>>;
}

function getBearerToken(req: express.Request) {
  const auth = String(req.header("authorization") || "");
  if (!auth.startsWith("Bearer ")) {
    return "";
  }
  return auth.slice(7).trim();
}

function requiredString(value: unknown, label: string) {
  const text = String(value || "").trim();
  if (!text) {
    throw new Error(`${label} is required.`);
  }
  return text;
}

function optionalString(value: unknown) {
  const text = String(value || "").trim();
  return text || undefined;
}

const voiceTrainingModules = new Set(["Sales", "Purchase", "Accounts", "Delivery Manager", "Delivery Guy", "Admin"]);

function requiredVoiceTrainingModule(value: unknown) {
  const module = requiredString(value, "Training module");
  if (!voiceTrainingModules.has(module)) throw new Error("Select a valid voice training module.");
  return module;
}

function requiredNumber(value: unknown, label: string) {
  const num = Number(value);
  if (Number.isNaN(num) || num < 0) {
    throw new Error(`${label} must be zero or greater.`);
  }
  return num;
}

function optionalNumber(value: unknown) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  const num = Number(value);
  if (Number.isNaN(num) || num < 0) {
    return undefined;
  }
  return num;
}

function parseOptionalGstRate(value: unknown) {
  if (String(value || "").trim().toUpperCase() === "NA") return "NA";
  return optionalNumber(value) as 0 | 5 | 12 | 18 | 40 | undefined;
}

function parseOptionalLocation(value: unknown) {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  const latitude = Number(record.latitude);
  const longitude = Number(record.longitude);
  if (Number.isNaN(latitude) || Number.isNaN(longitude)) return undefined;
  return {
    latitude,
    longitude,
    label: optionalString(record.label)
  };
}

function parseOptionalAdvancePayment(value: unknown) {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  const amount = optionalNumber(record.amount);
  if (!amount || amount <= 0) return undefined;
  return {
    amount,
    mode: requiredString(record.mode, "Advance payment mode") as PaymentMode,
    cashTiming: optionalString(record.cashTiming) as "In Hand" | "At Delivery" | undefined,
    referenceNumber: optionalString(record.referenceNumber),
    voucherNumber: optionalString(record.voucherNumber),
    utrNumber: optionalString(record.utrNumber),
    proofName: optionalString(record.proofName),
    verificationNote: optionalString(record.verificationNote)
  };
}

function requiredStringArray(value: unknown, label: string) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${label} must contain at least one item.`);
  }
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function requiredArray(value: unknown, label: string) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${label} must contain at least one item.`);
  }
  return value;
}

function normalizeSlabs(value: unknown, fallbackRate = 0) {
  if (!Array.isArray(value) || value.length === 0) {
    return [{ minQuantity: 1, purchaseRate: fallbackRate }];
  }
  return value.map((item) => ({
    minQuantity: requiredNumber(item?.minQuantity, "Slab min quantity"),
    maxQuantity: item?.maxQuantity === undefined || item?.maxQuantity === null || item?.maxQuantity === "" ? undefined : requiredNumber(item.maxQuantity, "Slab max quantity"),
    purchaseRate: requiredNumber(item?.purchaseRate, "Slab rate")
  }));
}
import {createWorkflowTrackerRouter} from './workflow-tracker-routes.js';
