export type StockBookingContext={orderForm:Record<string,unknown>;cartLines:Record<string,unknown>[]};
export type StockBookingResume={id:string;target:string;payload:{warehouseId:string;productSku:string;quantity:number}[];booking_context:StockBookingContext|null;status:string};
