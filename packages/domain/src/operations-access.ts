import type {AppUser,UserRole} from './index.js';
export const fieldReturnRoles:UserRole[]=['Delivery','Out Delivery','Collection Agent'];
export function isFieldReturnUser(user?:Pick<AppUser,'role'|'roles'>|null){return Boolean(user&&(user.roles?.length?user.roles:[user.role]).some(role=>fieldReturnRoles.includes(role)));}
export function isOperationsUser(user?:Pick<AppUser,'role'|'roles'>|null){return Boolean(user&&(user.roles?.length?user.roles:[user.role]).some(role=>['Warehouse Manager','In Delivery','Out Delivery','Delivery','Collection Agent'].includes(role)));}

export function isAssignedOperationsTask(assignedTo:string,user:Pick<AppUser,'id'|'username'|'fullName'>,users:Pick<AppUser,'id'|'fullName'|'active'>[]){
 const assignees=new Set(assignedTo.split(',').map(value=>value.trim().toLowerCase()).filter(Boolean));
 if(user.username&&assignees.has(user.username.trim().toLowerCase()))return true;
 const name=user.fullName?.trim().toLowerCase();
 return Boolean(name&&assignees.has(name)&&!users.some(other=>other.id!==user.id&&other.active!==false&&other.fullName?.trim().toLowerCase()===name));
}
