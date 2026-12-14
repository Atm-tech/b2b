import axios from 'axios';
import {trackAction} from './pending';

// Install before creating app clients. Share one counter across all workspaces.
const transport=axios.getAdapter(axios.defaults.adapter!);
let lastInteraction=Date.now();
const interacted=()=>{lastInteraction=Date.now();};
for(const event of ['click','submit','input','change','keydown'])document.addEventListener(event,interacted,true);
axios.defaults.adapter=config=>{
 const read=/^(get|head|options)$/i.test(config.method||'get');
 // Unattended polling must not interrupt staff with a recurring loader.
 if(read&&Date.now()-lastInteraction>3000)return transport(config);
 return trackAction(()=>transport(config));
};
