import {useActionPending} from '../app/pending';
import logo from '../assets/group60.svg';

export function ActionLoader(){
 const pending=useActionPending();
 if(!pending)return null;
 return <div className="action-loader" role="status" aria-label="Action in progress">
  <span className="action-logo" aria-hidden="true">
   <img src={logo} alt=""/><img src={logo} alt=""/>
  </span>
 </div>;
}
