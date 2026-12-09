/** Queue workload, not money or stock: 0?4 normal, 5?9 attention, 10+ urgent. */
export function pendingUrgency(count:number){return count>=10?'red':count>=5?'yellow':'green';}
export function pendingUrgencyLabel(count:number){return count>=10?'Urgent':count>=5?'Needs attention':'Normal';}
