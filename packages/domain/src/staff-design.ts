// Isolated account/attribution design. Not part of operational role permissions.
export type StaffDesignPerson = { id: string; name: string; mobile: string; rosterRole: string };
export type StaffDesignAccount = { id: string; staffId: string; username: string; area: "Sales" | "Purchase"; master: boolean; active: boolean };
export type StaffDesignActor = { accountId: string; staffId: string; username: string; name: string };
export type StaffDesignValues = { party: string; product: string; quantity: number; rate: number; note: string; businessDate: string };
export type StaffDesignAudit = { id: string; action: "Created" | "Updated"; actor: StaffDesignActor; at: string; before: StaffDesignValues | null; after: StaffDesignValues };
export type StaffDesignEntry = StaffDesignValues & { id: string; reference: string; ownerAccountId: string; area: "Sales" | "Purchase"; createdBy: StaffDesignActor; createdAt: string; updatedBy: StaffDesignActor; updatedAt: string; revision: number; history: StaffDesignAudit[] };
export type StaffDesignStore = { version: 1; people: StaffDesignPerson[]; accounts: StaffDesignAccount[]; entries: StaffDesignEntry[] };
export type StaffDesignSnapshot = { account: StaffDesignAccount; actor: StaffDesignActor; people: StaffDesignPerson[]; accounts: StaffDesignAccount[]; entries: StaffDesignEntry[] };

export const staffDesignPeople: StaffDesignPerson[] = [
  { id: "amar-singh-borile", name: "AMAR SINGH BORILE", mobile: "7987046155", rosterRole: "SALESMAN" },
  { id: "ashish-singh-gaur", name: "ASHISH SINGH GAUR", mobile: "9039707483", rosterRole: "SALESMAN" },
  { id: "deepak-chandel", name: "DEEPAK CHANDEL", mobile: "7049371570", rosterRole: "LOIDING" },
  { id: "deepesh-pandey", name: "DEEPESH PANDEY", mobile: "8225924758", rosterRole: "ADMIN" },
  { id: "gaurav-ojha", name: "GAURAV OJHA", mobile: "7067826995", rosterRole: "SALESMAN" },
  { id: "kalpana-singh", name: "KALPANA SINGH", mobile: "6264813120", rosterRole: "ACCOUNT" },
  { id: "pradeep-meena", name: "PRADEEP MEENA", mobile: "9685660154", rosterRole: "WAREHOUSE" },
  { id: "pramod-kushwaha", name: "PRAMOD KUSHWAHA", mobile: "9981561889", rosterRole: "DRIVER" },
  { id: "ravi-markam", name: "RAVI MARKAM", mobile: "9098661172", rosterRole: "WISH MASTER" },
  { id: "sachin-sahu", name: "SACHIN SAHU", mobile: "8839212506", rosterRole: "SALESMAN" },
  { id: "seema-khan", name: "SEEMA KHAN", mobile: "9302636898", rosterRole: "ACCOUNT" },
  { id: "shubham-jariya", name: "SHUBHAM JARIYA", mobile: "6264916940", rosterRole: "WISH MASTER" },
  { id: "sudhir-yaduvanshi", name: "SUDHIR YADUVANSHI", mobile: "9685777135", rosterRole: "WAREHOUSE" },
];

export function createStaffDesignStore(): StaffDesignStore {
  return {
    version: 1, people: structuredClone(staffDesignPeople), entries: [],
    accounts: staffDesignPeople.filter((person) => person.rosterRole === "SALESMAN").map((person) => ({
      id: person.id === "amar-singh-borile" ? "sales-master" : `sales-${person.id}`,
      staffId: person.id, username: person.id === "amar-singh-borile" ? "sales" : person.id.replaceAll("-", "."),
      area: "Sales", master: person.id === "amar-singh-borile", active: true,
    })),
  };
}

export function staffDesignActor(store: StaffDesignStore, accountId: string): StaffDesignActor {
  const account = store.accounts.find((item) => item.id === accountId && item.active);
  const person = store.people.find((item) => item.id === account?.staffId);
  if (!account || !person) throw new Error("Preview account unavailable.");
  return { accountId: account.id, staffId: person.id, username: account.username, name: person.name };
}

export function canAccessStaffDesignEntry(account: StaffDesignAccount, entry: StaffDesignEntry) {
  return account.active && account.area === entry.area && (account.master || entry.ownerAccountId === account.id);
}

export function staffDesignSnapshot(store: StaffDesignStore, accountId: string): StaffDesignSnapshot {
  const actor = staffDesignActor(store, accountId);
  const account = store.accounts.find((item) => item.id === accountId)!;
  return structuredClone({ account, actor, people: store.people, accounts: account.master ? store.accounts : [account], entries: store.entries.filter((entry) => canAccessStaffDesignEntry(account, entry)) });
}

function values(input: StaffDesignValues): StaffDesignValues {
  if (typeof input.party !== "string" || !input.party.trim()) throw new Error("Customer / supplier name is required.");
  if (typeof input.product !== "string" || !input.product.trim()) throw new Error("Product is required.");
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) throw new Error("Quantity must be greater than zero.");
  if (!Number.isFinite(input.rate) || input.rate <= 0) throw new Error("Rate must be greater than zero.");
  if (typeof input.businessDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.businessDate) || !Number.isFinite(Date.parse(input.businessDate)) || new Date(input.businessDate).toISOString().slice(0, 10) !== input.businessDate) throw new Error("Choose a valid business date.");
  return { party: input.party.trim(), product: input.product.trim(), quantity: input.quantity, rate: input.rate, note: typeof input.note === "string" ? input.note.trim() : "", businessDate: input.businessDate };
}

export function createStaffDesignEntry(store: StaffDesignStore, accountId: string, input: StaffDesignValues, at: string, id: string): StaffDesignEntry {
  const actor = staffDesignActor(store, accountId);
  const account = store.accounts.find((item) => item.id === accountId)!;
  const data = values(input);
  const reference = `${account.area === "Sales" ? "SO" : "PO"}-LOCAL-${String(store.entries.filter((entry) => entry.area === account.area).length + 1).padStart(6, "0")}`;
  const entry: StaffDesignEntry = { ...data, id, reference, ownerAccountId: account.id, area: account.area, createdBy: actor, createdAt: at, updatedBy: actor, updatedAt: at, revision: 1, history: [{ id: `${id}:1`, action: "Created", actor, at, before: null, after: data }] };
  store.entries.unshift(entry);
  return structuredClone(entry);
}

export function updateStaffDesignEntry(store: StaffDesignStore, accountId: string, id: string, input: StaffDesignValues, revision: number, at: string): StaffDesignEntry {
  const actor = staffDesignActor(store, accountId);
  const account = store.accounts.find((item) => item.id === accountId)!;
  const entry = store.entries.find((item) => item.id === id);
  if (!entry || !canAccessStaffDesignEntry(account, entry)) throw new Error("This entry is outside your preview account.");
  if (revision !== entry.revision) throw new Error("This entry changed in another session. Reload it before saving.");
  const after = values(input);
  const before = values(entry);
  Object.assign(entry, after, { updatedBy: actor, updatedAt: at, revision: entry.revision + 1 });
  entry.history.push({ id: `${id}:${entry.revision}`, action: "Updated", actor, at, before, after });
  return structuredClone(entry);
}

export function addStaffDesignPurchaser(store: StaffDesignStore, accountId: string, staffId: string) {
  const master = store.accounts.find((account) => account.id === accountId && account.active && account.master);
  if (!master) throw new Error("Use the master preview account to plan purchaser accounts.");
  const person = store.people.find((item) => item.id === staffId);
  if (!person) throw new Error("Select a staff member.");
  if (store.accounts.some((account) => account.staffId === staffId && account.area === "Purchase")) throw new Error("Purchaser preview account already exists.");
  const account: StaffDesignAccount = { id: `purchase-${staffId}`, staffId, username: `${staffId.replaceAll("-", ".")}.purchase`, area: "Purchase", master: false, active: true };
  store.accounts.push(account);
  return structuredClone(account);
}
