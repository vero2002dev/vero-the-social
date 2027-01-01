import messages from './messages.json';
export const locales=['pt','en','es','fr'] as const;
export type Locale=typeof locales[number];
export function isLocale(value:unknown):value is Locale {
  return typeof value==='string' && (locales as readonly string[]).includes(value);
}
export function translate(locale:Locale, text:string):string {
  if(locale==='pt')return text;
  return (messages as Record<string,Record<string,string>>)[text]?.[locale]??text;
}
export function translator(locale:Locale){return (text:string)=>translate(locale,text)}
