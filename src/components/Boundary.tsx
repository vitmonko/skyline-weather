import {Component,type ReactNode} from 'react';
import {t} from '../i18n';

/** Keeps one broken section (an unexpected feed shape, a rendering bug) from blanking the whole page: the section is
 *  replaced by a notice with Retry, and the rest of the forecast stays usable. `reset` changes (new data, a refresh)
 *  clear the error, so the section comes back on its own once its data is good again. */
export class Boundary extends Component<{children:ReactNode;reset?:unknown;label:string},{failed:boolean;reset?:unknown}>{
  state={failed:false,reset:this.props.reset};
  static getDerivedStateFromError(){return {failed:true};}
  static getDerivedStateFromProps(props:{reset?:unknown},state:{failed:boolean;reset?:unknown}){
    return props.reset!==state.reset?{failed:false,reset:props.reset}:null;
  }
  componentDidCatch(error:unknown){console.error('Skyline section failed:',this.props.label,error);}
  render(){
    if(!this.state.failed)return this.props.children;
    return <div className="notice section-failed" role="status"><span>{t('{section} couldn’t be shown. The rest of the forecast is still available.',{section:t(this.props.label)})}</span><button onClick={()=>this.setState({failed:false})}>{t('Retry')}</button></div>;
  }
}
