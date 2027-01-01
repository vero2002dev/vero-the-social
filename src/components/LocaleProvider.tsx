'use client';
import {createContext,useContext,type ReactNode} from 'react';
import {type Locale,translator} from '@/lib/i18n';
const LocaleContext=createContext<Locale>('pt');
export default function LocaleProvider({locale,children}:{locale:Locale;children:ReactNode}){
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}
export function useLocale(){return useContext(LocaleContext)}
export function useT(){return translator(useLocale())}
