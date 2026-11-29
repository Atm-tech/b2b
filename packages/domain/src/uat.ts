export type UatState = 'waiting' | 'action' | 'passed' | 'blocked';
export type UatStep = {id:string;title:string;role:string;username:string;module:string;instructions:string[];expected:string;state:UatState;evidence:string[]};
export type UatRun = {id:string;label:string;status:string;createdAt:string;warehouseId:string;sku:string;supplierId:string;shopId:string;participants:string[];assignments:Record<string,string>;steps:UatStep[];events:{id:number;at:string;actor:string;action:string;detail:string}[];totals:{received:number;dispatched:number;available:number;blocked:number;verified:number;pending:number};};
export type UatSetup = {enabled:boolean;reason:string;users:{username:string;name:string;roles:string[];warehouseIds:string[]}[];warehouses:{id:string;name:string}[]};
