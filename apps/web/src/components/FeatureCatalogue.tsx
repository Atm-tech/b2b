import {pendingUrgency,pendingUrgencyLabel} from './pendingUrgency';
import { SidebarVectorIcon } from "./navigation";
import { displayLabel,type ViewKey } from "../app/shared";
import { isSalesTeamManager,type AppUser } from "@aapoorti-b2b/domain";
export function FeatureCatalogue({views,user,onOpen,pendingCounts={}}:{pendingCounts?:Partial<Record<ViewKey,number>>;views:ViewKey[];user:AppUser;onOpen:(view:ViewKey)=>unknown}){
 return <section className="panel feature-catalogue" aria-labelledby="feature-catalogue-title"><span className="eyebrow">B CONNECT · Feature catalogue</span><h2 id="feature-catalogue-title">Modules</h2><div className="feature-catalogue-grid">{views.filter(view=>view!=="Overview"&&view!=="VoiceTrainer").map(view=><button type="button" className={'feature-catalogue-card'+(pendingCounts[view]!==undefined?' queue-urgency queue-'+pendingUrgency(pendingCounts[view]!):'')} key={view} onClick={()=>onOpen(view)}><span className="feature-catalogue-icon"><SidebarVectorIcon view={view}/></span><strong>{view==="SalesAnalytics"&&!isSalesTeamManager(user)?"My analytics":displayLabel(view,user)||view}</strong><>{pendingCounts[view]!==undefined&&<span className="queue-urgency-label">{pendingCounts[view]} pending / {pendingUrgencyLabel(pendingCounts[view]!)}</span>}</><span className="feature-catalogue-open" aria-hidden="true">Open →</span></button>)}</div></section>;
}
