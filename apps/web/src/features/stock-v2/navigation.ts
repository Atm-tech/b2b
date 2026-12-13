import {isManagedSalesAccount,isSalesTeamManager,type AppUser} from '@aapoorti-b2b/domain';
import type {ViewKey} from '../../app/shared';

const modulesByView:Partial<Record<ViewKey,string>>={Overview:'Overview',StockApprovals:'Stock Approvals',Products:'Catalog',Stock:'Stock',Sales:'Sales',SalesOrders:'SalesOrders',Purchase:'Purchases',Purchases:'PurchaseOrders',SalesAnalytics:'Analytics',SalesStatus:'Pending',SalesPromotions:'Special prices',Parties:'Parties',WarehouseDispatch:'Dispatch',Receipts:'Receipts',Payments:'Payments',Ledger:'Ledger',SalesReturns:'Returns',ReturnReceiving:'Returns',Notes:'Notes',ErrorLog:'ErrorLog',CurrentDelivery:'CurrentDelivery',NewAssignment:'NewAssignment',PurchaseReturns:'PurchaseReturns',Delivery:'CurrentDelivery'};
export function stockNavigation(user:AppUser,views:ViewKey[]){
 const entries=views.map(view=>({view,module:modulesByView[view]||view}));
 const roles=user.roles?.length?user.roles:[user.role];
 if(roles.includes('Admin'))for(const module of ['Billing','Shortages','Purchase requests','Reports'])entries.push({view:module as ViewKey,module});
 else if(roles.includes('Accounts'))for(const module of ['Billing','Shortages','Reports'])entries.push({view:module as ViewKey,module});
 else if(roles.includes('Purchaser'))entries.push({view:'Purchase requests' as ViewKey,module:'Purchase requests'});
 else if(isSalesTeamManager(user))entries.push({view:'Purchase requests' as ViewKey,module:'Purchase requests'});
 const unique=entries.filter((entry,i)=>entries.findIndex(other=>other.module===entry.module)===i);
 const preferred=roles.includes('Admin')?['Overview','Purchases','Sales','Payments']:roles.includes('Warehouse Manager')?['Overview','Receipts','Dispatch','Stock','Returns']:roles.includes('Purchaser')&&!roles.includes('Sales')?['Overview','Demand','Purchases','PurchaseOrders']:roles.includes('Sales')?['Overview','Sales','SalesOrders',...(isManagedSalesAccount(user)?['Returns']:[])]:roles.some(role=>['Delivery','In Delivery','Out Delivery'].includes(role))?['Overview','CurrentDelivery','NewAssignment','Payments','Returns']:roles.includes('Collection Agent')?['Overview','Payments','Returns']:roles.includes('Accounts')?['Overview','Payments']:unique.slice(0,3).map(entry=>entry.module);
 return {entries:unique,dock:preferred.filter(module=>unique.some(entry=>entry.module===module))};
}
