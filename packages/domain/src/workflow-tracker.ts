export type WorkflowStopState = 'complete' | 'current' | 'waiting' | 'partial' | 'blocked' | 'unknown' | 'not-required';
export type WorkflowStop = {
  id:string; title:string; role:string; owner:string; state:WorkflowStopState;
  summary:string; actions:string[]; evidence:{reference:string;status:string;at?:string}[];
  nextMilestone?:{id:string;title:string;role:string}|null;
};
export type WorkflowTrack = {
  reference:string;side:'Sales'|'Purchase';party:string;createdAt:string;asOf:string;
  statuses:string[];warehouses:string[];cohort:'Unclassified';cancelled:boolean;
  amounts:{bill:number;submitted:number;verified:number;creditApplied:number;ledgerPending:number|null;unverifiedCount:number};
  lanes:{id:string;title:string;stops:WorkflowStop[]}[];
  nextActions:{stopId:string;laneId:string;title:string;role:string;owner:string;action:string}[];
  channels:{kind:string;reference:string;channel:string;version:number}[];
};
export type WorkflowSearchResult={
  items:{reference:string;side:'Sales'|'Purchase';party:string;createdAt:string;statuses:string[]}[];
  total:number;page:number;pageSize:number;
};
