import {Component,type ReactNode} from 'react';
import {notify} from '../app/feedback';
export class AppErrorBoundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidCatch(error:Error){notify('This screen could not open. Please refresh and try again.','error',{scope:null,auditMessage:error.message,auditContext:{category:'Runtime'}});}
 render(){return this.state.failed?<section className="panel"><h2>This screen could not open</h2><p>The error has been queued for the log book.</p><button type="button" className="primary-button" onClick={()=>window.location.reload()}>Reload application</button></section>:this.props.children;}
}
