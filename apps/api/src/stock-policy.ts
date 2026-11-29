/** Keep rollout explicit: counted stock and legacy holds must be reconciled first. */
export function strictStockMode(){return process.env.STOCK_STRICT_MODE==='true';}
export function assertStockPolicy(quantity:number,available:number){if(strictStockMode()&&quantity>available+0.0000001)throw Error(`Strict stock mode: requested ${quantity}, available ${Math.max(0,available)}. Stock approval cannot bypass availability.`);}
