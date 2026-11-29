import type {CapacitorConfig} from '@capacitor/cli';
// Provisional identity: confirm ownership in both store consoles before registration/signing.
const config:CapacitorConfig={appId:'com.aapoorti.bconnect',appName:'B CONNECT',webDir:'dist',server:{androidScheme:'https',hostname:'localhost'},android:{allowMixedContent:false},plugins:{StatusBar:{overlaysWebView:false,backgroundColor:'#0b4f3c',style:'LIGHT'}}};
export default config;
