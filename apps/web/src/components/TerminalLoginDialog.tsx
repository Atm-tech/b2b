import type {SessionConflict} from '../app/terminalSession';
import './terminal-login.css';
export function TerminalLoginDialog({conflict,busy,onContinueThere,onUseHere,takenOver=false}:{takenOver?:boolean;conflict:SessionConflict;busy:boolean;onContinueThere:()=>void;onUseHere:()=>void}){
 return <div className="terminal-login-backdrop"><section className="terminal-login-dialog" role="dialog" aria-modal="true" aria-labelledby="terminal-login-title">
  <h2 id="terminal-login-title">{takenOver?'Signed out on this terminal':'This ID is already open'}</h2><p>Open on <strong>{conflict.terminalLabel}</strong>.</p>
  {conflict.lastSeenAt?<p>Last active: {new Date(conflict.lastSeenAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p>:null}
  <p>{takenOver?'Choose Use here and enter your password to sign in again.':'Continue there, or use this terminal and sign out the previous session.'}</p>
  <div><button autoFocus type="button" className="ghost-button" disabled={busy} onClick={onContinueThere}>Continue there</button><button type="button" className="primary-button" disabled={busy} onClick={onUseHere}>{busy?'Signing in...':'Use here'}</button></div>
 </section></div>;
}
