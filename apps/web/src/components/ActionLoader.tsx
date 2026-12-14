import {useActionPending} from '../app/pending';
import logo from '../assets/group60.svg';

export function ActionLoader(){
 const pending=useActionPending();
 if(!pending)return null;
 return <div className="action-loader" role="status" aria-label="Action in progress">
  <img src={logo} alt=""/><span>Working&hellip;</span>
 </div>;
}
