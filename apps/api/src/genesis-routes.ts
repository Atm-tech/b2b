import express from "express";
import multer from "multer";
import * as XLSX from "xlsx";
import { canUseGenesis, isGenesisOperator, genesisOperators, type AppUser } from "@aapoorti-b2b/domain";
import { createGenesisService } from "./genesis-service.js";
import { genesisExportFile, genesisZip, type GenesisExportProfile } from "./genesis-export.js";

type Dependencies = {
  getUserByToken: (token: string) => Promise<AppUser | null>;
  query: (sql: string, args?: unknown[]) => Promise<unknown>;
};
export function genesisBoundary(getUserByToken: Dependencies["getUserByToken"]): express.RequestHandler {
  return async (req, res, next) => {
    if (["/auth/login", "/auth/logout", "/snapshot", "/genesis-backup"].includes(req.path) || req.path.startsWith("/genesis-backup/")) { next(); return; }
    const token = req.headers.authorization?.replace(/^Bearer /, "") || "";
    if (!token) { next(); return; }
    try {
      const user = await getUserByToken(token);
      if (isGenesisOperator(user)) { res.status(403).json({ message: "This login can only use Genesis Backup." }); return; }
      next();
    } catch { res.status(503).json({ message: "Unable to verify this session." }); }
  };
}
export function createGenesisRouter(deps: Dependencies, service = createGenesisService()) {
  const router = express.Router();
  router.use(async (req, res, next) => {
    try {
      const token = req.headers.authorization?.replace(/^Bearer /, "") || "";
      const user = token ? await deps.getUserByToken(token) : null;
      if (!user) { res.status(401).json({ message: "Login again to open Genesis Backup." }); return; }
      if (!canUseGenesis(user)) { res.status(403).json({ message: "Genesis Backup is restricted to its three operators and Admin." }); return; }
      res.locals.user = user; res.locals.admin = !isGenesisOperator(user);
      res.setHeader("Cache-Control", "no-store"); next();
    } catch { res.status(503).json({ message: "Unable to verify this session." }); }
  });
  const run = (handler: (req: express.Request, res: express.Response) => Promise<unknown>): express.RequestHandler => async (req, res) => {
    try { const result = await handler(req, res); if (!res.headersSent) res.json(result); }
    catch (error) { res.status(400).json({ message: error instanceof Error ? error.message : "Genesis request failed." }); }
  };
  const admin: express.RequestHandler = (_req, res, next) => { if (!res.locals.admin) { res.status(403).json({ message: "Admin access required." }); return; } next(); };
  router.post("/exports",run(async(req,res)=>{
    const {ids,profile,format,split,headers}=req.body||{};
    if(!["ginesys","detailed","summary","barcode"].includes(profile)||!["xlsx","txt"].includes(format)||typeof split!=="boolean"||typeof headers!=="boolean")throw Error("Choose an export profile, file format and layout.");
    const dcos=await service.getMany(ids,res.locals.user,res.locals.admin);
    if(profile==="barcode"&&dcos.length>1&&!split)throw Error("Two-column exports must be exported DCO by DCO. Use Ginesys three-column export for a combined import.");
    if(split&&dcos.length>1){
      const files=dcos.map(dco=>({name:`${dco.number.replace(/[^a-zA-Z0-9_-]/g,"_")}_${profile}.${format}`,bytes:genesisExportFile([dco],profile as GenesisExportProfile,format,headers)}));
      res.type("application/zip").attachment(`DCO-by-DCO_${profile}_${format}.zip`).send(genesisZip(files));return;
    }
    const filename=dcos.length===1?dcos[0].number.replace(/[^a-zA-Z0-9_-]/g,"_"):"Selected_DCOs";
    res.type(format==="xlsx"?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"text/plain").attachment(`${filename}_${profile}.${format}`).send(genesisExportFile(dcos,profile as GenesisExportProfile,format,headers));
  }));
  router.get("/stock",run(async()=>service.stock()));
  router.get("/workspace", run(async (req, res) => ({ dataset: await service.activeDataset(), drafts: await service.listDrafts(res.locals.user, res.locals.admin), dcos: await service.list(res.locals.user, res.locals.admin, { fromDate: typeof req.query.fromDate === "string" ? req.query.fromDate : undefined, toDate: typeof req.query.toDate === "string" ? req.query.toDate : undefined, market: typeof req.query.market === "string" ? req.query.market : undefined }), operators: res.locals.admin ? genesisOperators : [] })));
  const operatorOnly: express.RequestHandler = (_req, res, next) => { if (res.locals.admin) { res.status(403).json({ message: "Use an operator login to prepare a DCO." }); return; } next(); };
  router.post("/drafts", operatorOnly, run(async (req, res) => service.startDraft(req.body, res.locals.user)));
  router.get("/drafts/:id", run(async (req, res) => service.getDraft(String(req.params.id), res.locals.user, res.locals.admin)));
  router.patch("/drafts/:id", operatorOnly, run(async (req, res) => service.updateDraft(String(req.params.id), req.body, res.locals.user)));
  router.post("/drafts/:id/:action", operatorOnly, run(async (req, res) => {
    if (req.params.action !== "hold" && req.params.action !== "resume") throw Error("Unknown draft action.");
    return service.updateDraft(String(req.params.id), req.body, res.locals.user, req.params.action === "hold" ? "Held" : "Resumed");
  }));
  router.get("/drafts/:id/history", run(async (req, res) => service.draftHistory(String(req.params.id), res.locals.user, res.locals.admin)));
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
  router.post("/datasets", admin, upload.single("dataset"), run(async (req, res) => {
    if (!req.file || !/\.xlsx$/i.test(req.file.originalname)) throw Error("Upload the Genesis .xlsx dataset.");
    return service.importDataset(req.file.buffer, req.file.originalname, res.locals.user);
  }));
  router.post("/operators", admin, run(async (req) => {
    const operator = genesisOperators.find(item => item.username === req.body?.username);
    const password = req.body?.password;
    if (!operator || typeof password !== "string" || password.trim().length < 4 || password.length > 128) throw Error("Select an operator and set a password of 4 to 128 characters.");
    // INSERT only: never overwrite an existing account, role or password.
    await deps.query(`INSERT INTO users(username,full_name,mobile_number,role,roles_json,warehouse_ids_json,password,active,created_at)
      VALUES($1,$2,'','Genesis Operator','["Genesis Operator"]'::jsonb,'[]'::jsonb,$3,TRUE,NOW())`, [operator.username, operator.fullName, password.trim()]);
    return { ok: true, username: operator.username };
  }));
  router.post("/dcos", run(async (req, res) => {
    if (res.locals.admin) throw Error("Use one of the three operator logins to create a DCO. Admin manages uploads and saved documents.");
    return service.save(req.body, res.locals.user);
  }));
  router.get("/dcos/:id", run(async (req, res) => service.get(String(req.params.id), res.locals.user, res.locals.admin)));
  router.get("/dcos/:id/export/:format", run(async (req, res) => {
    const dco = await service.get(String(req.params.id), res.locals.user, res.locals.admin);
    const filename = dco.number.replace(/[^a-zA-Z0-9-]/g, "_");
    const rows = dco.lines.map(line => [line.barcode, line.quantity]);
    if (req.params.format === "txt") {
      res.type("text/plain").attachment(`${filename}.txt`).send(rows.map(row => row.join("\t")).join("\r\n") + "\r\n"); return;
    }
    if (req.params.format !== "xlsx") throw Error("Choose txt or xlsx.");
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet["!cols"] = [{ wch: 24 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(workbook, sheet, "DCO");
    res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").attachment(`${filename}.xlsx`).send(XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }));
  }));
  router.get("/archive", admin, run(async (_req, res) => {
    const archive = await service.exportArchive();
    res.type("application/json").attachment("genesis-backup-archive.json").send(JSON.stringify(archive));
  }));
  router.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(400).json({ message: error.message }); });
  return router;
}
