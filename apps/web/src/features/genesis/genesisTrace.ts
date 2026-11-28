import type { GenesisDco } from "@aapoorti-b2b/domain";
export function genesisTimestamp(value: string) {
  return new Date(value).toLocaleString("en-GB", {
    timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }) + " IST";
}
export function genesisCreator(dco: GenesisDco) {
  return `${dco.createdBy} (${dco.createdByUsername || `User ID ${dco.createdById}`})`;
}
