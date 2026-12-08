import {createContext,useContext,type ReactNode} from 'react';
import type {AxiosInstance} from 'axios';
import {api,selectWorkflowInApp} from './shared';
type Client={api:AxiosInstance;selectWorkflowInApp:typeof selectWorkflowInApp};
const OperationsClient=createContext<Client>({api,selectWorkflowInApp});
export const useOperationsClient=()=>useContext(OperationsClient);
export function OperationsClientProvider({value,children}:{value:Client;children:ReactNode}){return <OperationsClient.Provider value={value}>{children}</OperationsClient.Provider>;}
