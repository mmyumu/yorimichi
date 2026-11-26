/** The weather, decorative: on about one day in four a shower comes over, the same for every journey on that day (seeded by the day), from two to five hours long sometime between 6:00 and 21:00,
 * coming and going over twenty minutes. `?weather=rain` keeps it raining, `?weather=snow` snowing, `?weather=clear` dry (to try them). Nothing but the picture depends on it. */
import { dayOf, minuteOfDay, minutes } from './clock';

const forced=new URLSearchParams(location.search).get('weather');
const hash=(n:number)=>{let x=Math.imul(n^0x9e3779b9,0x85ebca6b);x^=x>>>13;x=Math.imul(x,0xc2b2ae35);x^=x>>>16;return (x>>>0)/4294967296};
/** The day's shower, if it has one: its start and end in minutes of the day. */
export function showerOf(day:number):[number,number]|null{
  if(hash(day*3+1)>.26)return null;
  const start=360+Math.floor(hash(day*3+2)*900),length=120+Math.floor(hash(day*3+3)*180);
  return [start,start+length];
}
/** How hard it is raining, from 0 (dry) to 1 (a steady rain), at `m`. */
export function rain(m=minutes()){
  if(forced==='rain'||forced==='snow')return 1;if(forced==='clear')return 0;
  const shower=showerOf(dayOf(m)),at=minuteOfDay(m);if(!shower)return 0;
  const [start,end]=shower;return Math.max(0,Math.min(1,(at-start)/20,(end-at)/20));
}
/** `?weather=snow`: the shower is snow whatever the month. */
export const snowForced=forced==='snow';
