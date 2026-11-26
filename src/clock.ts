/** The journey's own clock: a date and time in ms (Japan time, read through the UTC fields), running `speed` times faster than real time while the page is open (even in the background) and kept
 * in the save. Whatever keeps time reads it: the clock in the scene's top band and the overlays' headers, the trains and their boards, nightfall, the stations' opening hours. */
/** Game minutes per real minute: one every two seconds, a day in 48 minutes. */
export const speed=30;
/** Real ms per game minute. */
export const minuteMs=60000/speed;
/** As at JR East's stations, minutes of the day: the shutters go up at 4:30 and down at 1:00, the first trains are due from 4:40 and the last ones by 0:45
 * (the Yamanote Line's run from about 4:26 to about 1:04). */
export const opens=270,closes=60,firstTrain=280,lastTrain=45;
/** When a new journey starts, and what the bedside alarm (alarm.ts) is set to until it is turned. */
export const wake=540;
let now=0,shown='',last=performance.now();
/** The clock in minutes from the epoch (a day is 1440): the trains' times are counted in these. */
export const minutes=()=>now/60000;
export const minuteOfDay=(m=minutes())=>(m%1440+1440)%1440;
/** The day a time falls on, counted from the epoch, as a Shinkansen ticket's date holds it; `monthDay` prints it as the ticket does (11月7日). */
export const dayOf=(m=minutes())=>Math.floor(m/1440);
export const monthDay=(day:number)=>{const date=new Date(day*864e5);return `${date.getUTCMonth()+1}月${date.getUTCDate()}日`};
export const clockMs=()=>now;
/** A new journey starts at 9:00 today; `?time=23:40` sets the clock to that time of its day (to try the night and the last trains). */
export function startClock(saved?:number){
  const today=new Date(),ms=saved??Date.UTC(today.getFullYear(),today.getMonth(),today.getDate(),wake/60),m=/^(\d{1,2}):(\d\d)$/.exec(new URLSearchParams(location.search).get('time')??'');
  now=ms;last=performance.now();if(m)setTimeOfDay(m[0]);else refresh();
}
/** Debug: the clock set to `time`: "H:MM" on its day (earlier or later), with a day before it or alone: a date ("2026-11-15", "11-15", "15/11"), or days on or back ("+1", "-2");
 * the time of day kept where none is given. False if it does not read so. */
export function setTimeOfDay(time:string){
  const m=/^\s*(?:(?:(\d{4})-)?(\d{1,2})-(\d{1,2})|(\d{1,2})\/(\d{1,2})|([+-]\d+)d?)?\s*(?:(\d{1,2})[:h](\d\d))?\s*$/.exec(time);
  if(!m||!m.slice(1).some(Boolean)||(m[7]&&(+m[7]>23||+m[8]>59)))return false;
  const today=new Date(now),y=m[1]?+m[1]:today.getUTCFullYear();let day=Math.floor(now/864e5);
  if(m[2]||m[4]){const [mo,d]=m[2]?[+m[2],+m[3]]:[+m[5],+m[4]];if(mo<1||mo>12||d<1||d>31)return false;day=Date.UTC(y,mo-1,d)/864e5}
  else if(m[6])day+=+m[6];
  now=day*864e5+(m[7]?(+m[7]*60+ +m[8])*60000:now-Math.floor(now/864e5)*864e5);last=performance.now();refresh();return true;
}
/** Debug: the clock set to `ms` (the clock picker's choice). */
export function setClock(ms:number){now=ms;last=performance.now();refresh()}
/** On by the real time gone by since the last tick, read from the browser's clock rather than the scene's frame time: Phaser stops in a hidden tab and caps its steps
 * in a throttled one, but the journey's clock keeps going (the trains catch up with it when the scene runs again). */
export function tick(){const t=performance.now();now+=(t-last)*speed;last=t;refresh()}
/** While the game is paused (the menu): the time gone by since the last tick is dropped, so the clock stands still, hidden tab included. */
export const hold=()=>{last=performance.now()};
export function addMinutes(m:number){now+=m*60000;refresh()}
/** On to the next `at` (minute of the day). */
export const skipTo=(at:number)=>addMinutes((at-minuteOfDay()+1440)%1440);
export const hhmm=(m:number)=>{const d=Math.floor(minuteOfDay(m));return `${Math.floor(d/60)}:${String(d%60).padStart(2,'0')}`};
export const stationOpen=(m=minutes())=>{const d=minuteOfDay(m);return d>=opens||d<closes};
export const trainsRun=(m=minutes())=>{const d=minuteOfDay(m);return d>=firstTrain||d<lastTrain};
/** `m` if trains run then, else the first train's time after it. */
export const inService=(m:number)=>trainsRun(m)?m:m-minuteOfDay(m)+firstTrain;
/** How dark it is out of doors, from 0 by day to 1 at night: dusk from 18:00 to 19:00, dawn from 5:00 to 6:00. */
export function darkness(m=minutes()){const h=minuteOfDay(m)/60;return h<5?1:h<6?6-h:h<18?0:h<19?h-18:1}
/** How golden the low sun makes the light out of doors, from 0 to 1: rising from 16:00 to its full at dusk (18:00), held while it darkens; at dawn, full from 5:00 and gone by 7:00. */
export function golden(m=minutes()){const h=minuteOfDay(m)/60;return h<5?0:h<6?1:h<7?7-h:h<16?0:h<18?(h-16)/2:h<19?1:0}
const weekdays=['日 Sun','月 Mon','火 Tue','水 Wed','木 Thu','金 Fri','土 Sat'],months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
/** The weekday and date, as the scene's top band shows them over the time. */
export const dayLabel=()=>{const date=new Date(now);return `${weekdays[date.getUTCDay()]} ${date.getUTCDate()} ${months[date.getUTCMonth()]}`};
/** The clock in an overlay's header: the weekday and date, then the time. Every one shown follows the clock (refresh). */
export function clockBadge(){const el=document.createElement('time');el.className='game-clock';el.innerHTML=shown;return el}
function refresh(){
  const html=`<span class="clock-day">${dayLabel()}</span> ${hhmm(minutes())}`;
  if(html!==shown){shown=html;document.querySelectorAll('.game-clock').forEach(el=>el.innerHTML=html)}
}
/** The date as the ATM prints it on its receipt. */
export const receiptDate=()=>new Date(now).toLocaleDateString('ja-JP',{timeZone:'UTC'});
