import type {SpecialPrice} from '../sales/SpecialPricesManager';
import type {DeliveryTask,DeliveryDocket,DeliveryConsignment,NoteRecord} from '@aapoorti-b2b/domain';
export type Variant={details?:Record<string,string>;id:string;additionalBarcodes?:string[];barcode:string;mrp:number;name:string;purchaseRate:number;sellingRate:number;suggestedRate?:number;spreadAmount?:number;spreadPercent?:number|null};
export type Line={details?:Record<string,string>;id:string;variantId:string;quantity:number;rate:number;gstRate:number;fulfilled:number;cancelled:number};
export type Order={orderNumber?:string;details?:Record<string,string>;id:string;side:'Sales'|'Purchase';party:string;collectorUsername?:string;procurementRequestId?:string;lines:Line[];createdBy:number;createdAt:string};
export type Movement={actor?:number;allocations?:{sourceMovementId:string;quantity:number;unitCost?:number;receiptReference:string;receivedAt:string}[];condition?:'Normal'|'Expired'|'Damage';id:string;kind:string;variantId:string;quantity:number;rate:number;gstRate:number;reference:string;orderId?:string;lineId?:string;createdAt:string};
export type StockRequest={salesmanName?:string;urgentAt?:string;reminderCount?:number;id:string;cartId:string;cartLineId:string;variantId:string;requestedTotal:number;availableAtRequest:number;shortageQuantity:number;status:string;createdBy:number;createdAt:string;note?:string;orderId?:string};
export type ReturnHandover={id:string;orderId:string;ownerId:number;ownerName:string;category:'Normal'|'Expired'|'Damage';status:string;note:string;decisionNote?:string;warehouseNote?:string;createdAt:string;receivedAt?:string;lines:{lineId:string;movementId:string;variantId:string;quantity:number;rate:number}[]};
export type ChequeRequest = {
 id:string; orderId:string; requesterId:number; requester:string; limit:number; createdAt:string;
 status:'Pending'|'Approved'|'Rejected'|'Used'; decidedBy?:number; decidedAt?:string; paymentId?:string;
};
export type PickIssue={
 id:string;orderId:string;lineId:string;sku:string;article:string;party:string;
 kind:'Damage'|'Expired'|'Short';quantity:number;replace:number;reason:string;photo:boolean;
 pickerId:number;picker:string;at:string;status:'Pending'|'Approved'|'Rejected';
 reviewer?:string;reviewerId?:number;reviewedAt?:string;note?:string;
};
export type State={pickIssues?:PickIssue[];
 returnParties?:{id:string;name:string}[];
chequeRequests?:ChequeRequest[];fifoLots?:{sourceMovementId:string;variantId:string;quantity:number;receiptReference:string;receivedAt:string;orderId?:string}[];notes?:NoteRecord[];specialPrices?:SpecialPrice[];dockets?:DeliveryDocket[];consignments?:DeliveryConsignment[];deliveryTasks?:DeliveryTask[];returnHandovers?:ReturnHandover[];workClaims?:{id:string;orderId:string;actorId:number;actorName:string;claimedAt:string}[];stockRequests:StockRequest[];shortages:{id:string;createdBy?:number;movementId:string;orderId:string;quantity:number;reason:string;status:string;note?:string}[];variants:Variant[];orders:Order[];movements:Movement[];bills:{id:string;side:string;orderId:string;movementIds:string[];amount:number;reference:string;createdAt:string}[];payments:{details?:Record<string,string>;createdBy?:number;id:string;orderId:string;amount:number;kind:string;status:string;reviewNote?:string;reference:string;createdAt:string}[];opening?:{cutoff:string;basis:string;sourceFile?:string;sourceQuantity?:number;sourceRows?:number};stock:{variantId:string;onHand:number;reserved:number;available:number;blocked?:number;backordered?:number}[];ledger:{orderId:string;billed:number;credits:number;paid:number;due:number;advance:number}[];audit:{at:string;actor:number;action:string;id:string}[]};
export type Editor={module:string;action:string;values:Record<string,string>;lines:Record<string,string>[];selected:string[];importName:string};
export const freshEditor=():Editor=>({module:'Overview',action:'',values:{},lines:[],selected:[],importName:''});
