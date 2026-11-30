/** The traveller's purse: real yen pieces, kept between sessions. Coins weigh the player down, notes hardly. */
export const coins=[1,5,10,50,100,500],notes=[1000,5000,10000];
// What JR machines take: no 1 and 5 yen coins (they fall straight into the tray), and no 2,000 yen notes in this game.
export const accepted=(value:number)=>value>=10;
export const isCoin=(value:number)=>value<1000;
export type Wallet=Record<number,number>;
const key='yorimichi-wallet';
const starting:Wallet={1:3,5:2,10:4,50:1,100:3,500:1,1000:4,5000:1,10000:2};
export function loadWallet():Wallet{
  try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved)return {...Object.fromEntries([...coins,...notes].map(v=>[v,0])),...saved};}catch{}
  return {...starting};
}
export const saveWallet=(wallet:Wallet)=>{try{localStorage.setItem(key,JSON.stringify(wallet))}catch{}};
/** Debug (M, in dev or with `?debug`): ten of every coin and a ¥10,000 note more in the purse, saved. */
export const debugMoney=(wallet:Wallet)=>{for(const v of coins)wallet[v]=(wallet[v]??0)+10;wallet[10000]=(wallet[10000]??0)+1;saveWallet(wallet)};
export const coinCount=(wallet:Wallet)=>coins.reduce((sum,v)=>sum+(wallet[v]??0),0);
export const walletTotal=(wallet:Wallet)=>[...coins,...notes].reduce((sum,v)=>sum+v*(wallet[v]??0),0);
// Eight coins are free; each one more makes hunger and thirst fall 2.5% faster, up to twice as fast.
export const drainFactor=(wallet:Wallet,extra=0)=>Math.min(2,1+Math.max(0,coinCount(wallet)+notes.reduce((sum,v)=>sum+(wallet[v]??0),0)*.1+extra-8)*.025);
/** Change as a machine gives it: as few pieces as possible. */
export function makeChange(amount:number){
  const pieces:number[]=[];
  for(const value of [5000,1000,500,100,50,10,5,1])while(amount>=value){pieces.push(value);amount-=value;}
  return pieces;
}
/** Pays `amount` from the purse by hand: the smallest pieces first until it is covered, then any piece not needed after all handed back, the change in as few pieces as possible.
 * False, the purse untouched, when it holds too little. */
export function payFrom(wallet:Wallet,amount:number){
  if(walletTotal(wallet)<amount)return false;
  const given:number[]=[];let sum=0;
  for(const v of [...coins,...notes])for(let n=wallet[v]??0;n>0&&sum<amount;n--){given.push(v);sum+=v}
  for(let i=given.length-1;i>=0;i--)if(sum-given[i]>=amount){sum-=given[i];given.splice(i,1)}
  for(const v of given)wallet[v]--;for(const v of makeChange(sum-amount))wallet[v]=(wallet[v]??0)+1;saveWallet(wallet);return true;
}
/** Where the i-th coin lies in a loose heap: x and y from -1 to 1 across the heap, the turn in degrees (a quarter turn at a time, so it stays crisp). Fixed for a coin, so a heap does not shuffle when redrawn. */
export function heapSpot(value:number,i:number){
  const noise=(k:number)=>{const s=Math.sin((i+1)*12.9898+value*.37+k*78.233)*43758.5453;return s-Math.floor(s)};
  const far=Math.sqrt((i%14+.5)/14)*(.75+noise(0)*.25),angle=i*2.4+noise(1)*1.5;
  return {x:far*Math.cos(angle),y:far*Math.sin(angle),turn:Math.floor(noise(2)*4)*90};
}

const coinStyle:Record<number,[string,string,string,boolean]>={1:['#e3e6e8','#a8b0b5','#fff',false],5:['#d8b444','#9c7a22','#f6e08a',true],10:['#bd6c3c','#7c4122','#e59a68',false],50:['#e1e3e1','#9da2a0','#fff',true],100:['#d0d4d3','#8f9696','#f4f6f6',false],500:['#d6c27a','#9a8746','#f1e3a8',false]};
const noteStyle:Record<number,[string,string]>={1000:['#86a6cc','#4a6c96'],5000:['#b69bc9','#76598d'],10000:['#c9a679','#8a6a42']};
const art=new Map<number,string>();
/** A piece as pixel art (coins 14×14, notes 28×14), shown at 3× with image-rendering: pixelated. */
export function pieceArt(value:number){
  if(art.has(value))return art.get(value)!;
  const canvas=document.createElement('canvas'),g=canvas.getContext('2d')!,coin=isCoin(value);
  canvas.width=coin?14:28;canvas.height=14;
  const px=(x:number,y:number,color:string)=>{g.fillStyle=color;g.fillRect(x,y,1,1)};
  if(coin){
    const [face,rim,shine,hole]=coinStyle[value];
    for(let y=0;y<14;y++)for(let x=0;x<14;x++){
      const d=Math.hypot(x-6.5,y-6.5);
      if(d>6.6||(hole&&d<1.8))continue;
      px(x,y,d>5.6||(d>4.2&&d<4.9&&value===500)?rim:x+y<9&&d>3.4?shine:face);
    }
  }else{
    const [face,ink]=noteStyle[value];
    g.fillStyle=ink;g.fillRect(0,1,28,12);g.fillStyle=face;g.fillRect(1,2,26,10);
    g.fillStyle='#f4efe0';g.fillRect(17,4,7,6);g.fillStyle=ink;g.fillRect(19,5,3,3);g.fillRect(18,8,5,1);
    g.fillRect(3,4,9,1);g.fillRect(3,6,6,1);g.fillRect(3,9,10,2);
  }
  art.set(value,canvas.toDataURL());return art.get(value)!;
}

let audio:AudioContext|null=null;
/** Tiny synthesized machine sounds: a coin clink, a note being pulled in, a refusal buzz, the gates' beep beep, the phone's chime for a message, a till's scanner, a can landing in a machine's hatch, a rubber stamp pressed on paper (or a coin on gravel), a bronze offering bowl ringing, a coin into a pond. */
export function machineSound(kind:'coin'|'note'|'reject'|'drop'|'beep'|'message'|'scan'|'can'|'stamp'|'ring'|'splash'){
  try{
    audio??=new AudioContext();const now=audio.currentTime,gain=audio.createGain();gain.connect(audio.destination);
    const tone=(freq:number,start:number,length:number,type:OscillatorType='sine',volume=.08)=>{
      const osc=audio!.createOscillator(),env=audio!.createGain();osc.type=type;osc.frequency.value=freq;osc.connect(env);env.connect(gain);
      env.gain.setValueAtTime(volume,now+start);env.gain.exponentialRampToValueAtTime(.0001,now+start+length);osc.start(now+start);osc.stop(now+start+length);
    };
    if(kind==='coin'){tone(2350,0,.18);tone(3520,.03,.14);tone(1880,.12,.2,'sine',.05);}
    else if(kind==='drop'){tone(1700,0,.12);tone(2600,.09,.12,'sine',.05);tone(1500,.2,.15,'sine',.04);}
    // The gates' refusal: two short high beeps.
    else if(kind==='beep'){tone(2300,0,.09,'square',.04);tone(2300,.16,.09,'square',.04);}
    else if(kind==='can'){tone(150,0,.16,'square',.09);tone(90,.05,.22,'sine',.14);tone(620,.03,.08,'triangle',.05);}
    // A rubber stamp pressed on paper: a soft thud.
    else if(kind==='stamp'){tone(170,0,.07,'triangle',.12);tone(85,.01,.12,'sine',.16);}
    // The bowl's bronze, ringing on; a coin into water, a plop.
    else if(kind==='ring'){tone(784,0,1.6,'sine',.05);tone(1568*1.006,0,1.1,'sine',.025);tone(2350,0,.5,'sine',.015);}
    else if(kind==='splash'){tone(520,0,.06,'sine',.08);tone(260,.03,.18,'sine',.07);tone(1400,.02,.06,'triangle',.02);}
    else if(kind==='scan')tone(2900,0,.1,'square',.03);
    else if(kind==='message'){tone(1320,0,.12,'sine',.06);tone(1760,.11,.2,'sine',.06);}
    else if(kind==='note'){for(let i=0;i<6;i++)tone(140+i*12,i*.05,.06,'square',.025);}
    else tone(110,0,.25,'sawtooth',.05);
  }catch{}
}
