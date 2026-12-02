import { connectedPad } from './pad';
import { isVideo, photoBase, photoUrl } from './access';
import { box } from './hall-scene';
import { wrap, write } from './konbini-till';
import { areas, onMap } from './city-maps';
import { stations } from './network';
import { cities, memoryPages, roadPage, sights, type Page } from './sights';
import { crispText, fitPicture } from './ticket-gate';
import { chapters, type Tour } from './story';
import { onErase } from './save';

/** The photos of each page by its id: public/photos/index.json, written by scripts/import-photos.mjs and, like the photos, kept out of the repository. Without it the album's pages are empty. Always revalidated: a cached index naming photos since replaced would leave every page unavailable. */
type Shelf=Record<string,string[]>;
let shelf:Promise<Shelf>|null=null;
const loadShelf=()=>shelf??=fetch(`${photoBase}index.json`,{cache:'no-cache'}).then(r=>r.ok?r.json() as Promise<Shelf>:{} as Shelf).catch(():Shelf=>({}));
/** How many photos a page has, once the index is in. */
export const photoCount=(page:string)=>loadShelf().then(photos=>photos[page]?.length??0);
/** The two cities' pages show only the photos kept so far, one for each walk there (main.ts `cityWalk`): their count by page in `localStorage['yorimichi-snaps']`. */
const snapKey='yorimichi-snaps';
export const readSnaps=():Record<string,number>=>{try{return JSON.parse(localStorage.getItem(snapKey)||'{}')}catch{return {}}};
export const keepSnaps=(snaps:Record<string,number>)=>{try{localStorage.setItem(snapKey,JSON.stringify(snaps))}catch{}};
/** Every page; an album shows those with photos (`shown`), all of them while the index is missing or empty. */
const allPages:Page[]=[...memoryPages,roadPage];
const shown=(photos:Shelf)=>Object.keys(photos).length?allPages.filter(page=>photos[page.id]?.length):allPages;
/** The order the pages go in, chosen on the contents (X, or its button) and kept in the browser (save.ts `shared`): `trip`, the order of the trip (story.ts `chapters`; a page the story leaves out just before the road's, the last), or `places`, sights.ts's, region by region, the moments after. */
type Order='trip'|'places';
const orderKey='yorimichi-album-order';
let order:Order=(()=>{try{return localStorage.getItem(orderKey)==='places'?'places':'trip'}catch{return 'trip'}})();
const rank=(id:string)=>{const i=chapters.findIndex(c=>c.page===id);return i>=0?i:chapters.length-1.5};
const ordered=(pages:Page[])=>order==='places'?pages:[...pages].sort((a,b)=>rank(a.id)-rank(b.id));

// The album as the pause menu is drawn (pause-menu.ts): one 480 × 320 picture, scaled up whole. An open book on a desk: the contents spread (a mounted print per place, blank where not yet found), then a spread per place,
// its name, stamp and contact sheet on the left, the photo itself mounted on the right, and a close-up larger still. Only the book is pixel art: the canvas has the screen's own resolution, the book is drawn in its 480 × 320 pixels scaled up unsmoothed (`k`), the photos smooth over it.
/** The videos' sound, in `notches` (0 muted, 6 at first), on a curve (`gain`) that keeps the top notches for the quiet videos: 6 plays at half the video's own volume, the browser's own (save.ts `shared`); `heard`, the last one not muted. */
const notches=8,volumeKey='yorimichi-video-sound';let volume=(()=>{try{const v=Number(localStorage.getItem(volumeKey)??6);return v>=0&&v<=notches?Math.round(v):6}catch{return 6}})(),heard=volume||6;
const gain=(n:number)=>(n/notches)**2.4;
const W=480,H=320,ink='#3a2a20',paper='#efe3c2',edge='#5a3f2c',rule='#d6c49a',red='#c0463a',faint='#8a7558',mount='#fbf6e8',stamp='#5f4f9e';
const bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
type Rect=[number,number,number,number];
const inside=([x,y,w,h]:Rect,px:number,py:number)=>px>=x&&px<x+w&&py>=y&&py<y+h;
/** The two pages (the spine at 240) and the sizes photos are printed at: contact prints and covers, the mounted print, the close-up. */
const left:Rect=[16,12,222,272],right:Rect=[242,12,222,272],spine=240;
const TW=40,TH=30,PW=180,PH=196,FW=440,FH=262;
/** The contents: four prints a row, three rows under the title on the left, five on the right. */
const columns=4,leftRows=3,rightRows=5,perSpread=columns*(leftRows+rightRows),sheet=12;
const slot=(i:number):Rect=>{const k=i%perSpread,onLeft=k<columns*leftRows,j=onLeft?k:k-columns*leftRows;return [(onLeft?left:right)[0]+14+(j%columns)*50,(onLeft?118:22)+Math.floor(j/columns)*52,44,34]};

/** A photo shrunk by halves for a fair average, cropped to fill (`cover`) or whole, to `w` × `h` at most. */
type Still=HTMLImageElement|HTMLCanvasElement;
const sizeOf=(image:Still)=>image instanceof HTMLImageElement?[image.naturalWidth,image.naturalHeight]:[image.width,image.height];
function shrink(image:Still,w:number,h:number,cover:boolean){
  const [iw,ih]=sizeOf(image),s=cover?Math.max(w/iw,h/ih):Math.min(w/iw,h/ih),ow=cover?w:Math.max(1,Math.round(iw*s)),oh=cover?h:Math.max(1,Math.round(ih*s));
  let from:CanvasImageSource=image,fw=cover?w/s:iw,fh=cover?h/s:ih,fx=(iw-fw)/2,fy=(ih-fh)/2;
  while(fw>ow*2&&fh>oh*2){const c=document.createElement('canvas');c.width=Math.ceil(fw/2);c.height=Math.ceil(fh/2);const cg=c.getContext('2d')!;cg.imageSmoothingQuality='high';cg.drawImage(from,fx,fy,fw,fh,0,0,c.width,c.height);from=c;fx=fy=0;fw=c.width;fh=c.height}
  const out=document.createElement('canvas');out.width=ow;out.height=oh;const g=out.getContext('2d')!;g.imageSmoothingQuality='high';g.drawImage(from,fx,fy,fw,fh,0,0,ow,oh);return out;
}
/** A photo, or a video's frame a second in (a third of the way through a shorter one), drawn once into a canvas. */
async function source(path:string):Promise<Still>{const url=await photoUrl(path);try{
  if(!isVideo(path)){const image=new Image();image.src=url;await image.decode();return image}
  const video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto';video.src=url;
  await new Promise((done,fail)=>{video.onloadeddata=done;video.onerror=fail});video.currentTime=Math.min(1,video.duration/3||0);await new Promise(done=>{video.onseeked=done});
  const frame=document.createElement('canvas');frame.width=video.videoWidth;frame.height=video.videoHeight;frame.getContext('2d')!.drawImage(video,0,0);video.removeAttribute('src');video.load();return frame;
}finally{if(url.startsWith('blob:'))URL.revokeObjectURL(url)}}
/** Each photo's small and mounted prints, made once a session at the screen's resolution of the time (`sharp` screen pixels a book pixel; the photo decrypted once, then let go); null when it could not be had. The close-up is the photo itself, the last one kept. */
type Prints={thumb:HTMLCanvasElement;print:HTMLCanvasElement;r:number};
let sharp=4;
const prints=new Map<string,Prints|null|'loading'>();
const printsOf=(path:string)=>{
  const known=prints.get(path);if(known!==undefined)return known==='loading'?undefined:known;
  prints.set(path,'loading');source(path).then(image=>{const r=sharp;prints.set(path,{thumb:shrink(image,TW*r,TH*r,true),print:shrink(image,PW*r,PH*r,false),r})}).catch(()=>prints.set(path,null));
};
let closeUp:{path:string;canvas?:Still|null}|null=null;
const closeUpOf=(path:string)=>{if(closeUp?.path!==path){const mine={path} as NonNullable<typeof closeUp>;closeUp=mine;source(path).then(image=>{mine.canvas=image}).catch(()=>{mine.canvas=null})}return closeUp.canvas};

/** The desk, the cloth boards and the two blank pages, shaded into the spine: drawn once. */
let desk:HTMLCanvasElement|null=null;
function backdrop(){
  if(desk)return desk;desk=document.createElement('canvas');desk.width=W;desk.height=H;const g=desk.getContext('2d')!;
  box(g,0,0,W,H,'#3a2518');
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const v=Math.sin(x*.021+Math.sin(y*.13+(y/46|0)*2.3)*2.2+y*.9);if(v>.82&&bayer[(y&3)*4+(x&3)]<7)box(g,x,y,1,1,'#47301f');else if(v<-.9&&bayer[(y&3)*4+(x&3)]<5)box(g,x,y,1,1,'#2e1c12')}
  box(g,12,10,464,290,'#1c110b');box(g,8,6,464,288,'#2f5a48','#1d3a2e');box(g,9,7,462,1,'#4a7a63');
  for(const [x,y,w,h] of [left,right]){box(g,x,y+h,w,6,'#cdbb92');for(let k=0;k<6;k+=2)box(g,x+1,y+h+k,w-2,1,'#e2d3ac');box(g,x,y,w,h,paper)}
  ['#cdbb92','#d9c9a0','#e2d3ac','#e8dbb8','#ebdfbd'].forEach((c,k)=>{box(g,spine-1-k,left[1],1,left[3],c);box(g,spine+k,right[1],1,right[3],c)});
  box(g,spine-1,6,2,288,'#1d3a2e');
  // The red ribbon marker's tail, out from between the pages over the foot of the cover.
  box(g,446,282,6,16,'#b03a30');box(g,446,282,1,16,'#d4574a');box(g,446,298,2,3,'#8a2a22');box(g,450,298,2,3,'#8a2a22');
  return desk;
}
/** The close-up's veil over the book, a checker of shadow. */
let veil:HTMLCanvasElement|null=null;
const veiled=()=>{if(veil)return veil;veil=document.createElement('canvas');veil.width=464;veil.height=288;const g=veil.getContext('2d')!;g.fillStyle='#120b07';for(let y=0;y<288;y++)for(let x=y&1;x<464;x+=2)g.fillRect(x,y,1,1);g.fillStyle='#120b07a0';g.fillRect(0,0,464,288);return veil};
/** Where a page's place is, for its scratch card: its area (the map it is on) and the place it is part of, or the station it is out of; never the way there; a sight's own `clues` in place of all that. Nothing for the page from along the way. */
function whereabouts(page:Page):string[]{
  if(page.clues)return page.clues;
  const sight=sights.find(s=>s.id===page.id||s.parts?.some(part=>part.id===page.id));if(!sight)return [];
  const within=sight.id===page.id?[]:[`Part of ${sight.en}`,...(page.hint?[page.hint]:[])];
  if(sight.clues)return sight.id===page.id?sight.clues:[sight.clues[1],...within];
  // Where it is, never how the game gets there: the trip itself went its own way.
  if(!sight.at){const station=Object.values(stations).find(st=>Object.values(st.maps??{}).includes(page.id as never));return station?[`${station.en} Station`,...within]:within}
  const area=areas.find(a=>onMap(a,sight.at!))?.en;
  return [...(area?[[area,sight.district].filter(Boolean).join(' · ')]:[]),...within];
}
/** The scratch card on each place's left page: a silver coat over where it is, scratched off by the pointer (mouse or finger), the right stick's sweeps or, at a press of X, by itself; only what is scratched shows, nothing is uncovered at once.
 * Each coat is kept as scratched in `localStorage['yorimichi-scratch']` (its mask, a bit a pixel, base64; `1` once none of it is left). */
const card:Rect=[left[0]+12,left[1]+204,140,60],scratchKey='yorimichi-scratch';
const readCoats=():Record<string,string>=>{try{const data=JSON.parse(localStorage.getItem(scratchKey)||'{}');return Array.isArray(data)?Object.fromEntries(data.map((id:string)=>[id,'1'])):data}catch{return {}}};
const saved=readCoats();
const coats=new Map<string,{canvas:HTMLCanvasElement;mask:Uint8Array;left:number}>();
onErase(()=>{for(const id in saved)delete saved[id];Object.assign(saved,readCoats());coats.clear()});
/** Writes the coats scratched since the last time. */
function keepCoats(){
  for(const [id,{mask,left}] of coats){if(!left){saved[id]='1';continue}const bytes=new Uint8Array(Math.ceil(mask.length/8));mask.forEach((on,i)=>{if(on)bytes[i>>3]|=1<<(i&7)});saved[id]=btoa(String.fromCharCode(...bytes))}
  try{localStorage.setItem(scratchKey,JSON.stringify(saved))}catch{}
}
function coatOf(id:string){
  let coat=coats.get(id);if(coat)return coat.left?coat:undefined;if(saved[id]==='1')return;
  const [,,w,h]=card,canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const g=canvas.getContext('2d')!;
  box(g,0,0,w,h,'#9aa0a8','#767c85');
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const band=(x+y*2)%46,b=bayer[(y&3)*4+(x&3)];if(band<10&&b<(band<5?9:4))box(g,x,y,1,1,'#c3c8cf');else if(b===15)box(g,x,y,1,1,'#8a9098')}
  for(let k=-5;k<=5;k++){const r=Math.round(Math.sqrt(30-k*k));box(g,24-r,30+k,r*2,1,k<0?'#e0b84a':'#c99a30')}box(g,22,27,4,6,'#f4d870');
  write(g,'SCRATCH',w/2+10,17,'#4c525a','center');write(g,'WHERE IS IT?',w/2+10,33,'#5e646c','center');
  const mask=new Uint8Array(w*h).fill(1),bytes=saved[id]?Uint8Array.from(atob(saved[id]),c=>c.charCodeAt(0)):null;
  if(bytes)mask.forEach((_,i)=>{if(!(bytes[i>>3]>>(i&7)&1)){mask[i]=0;g.clearRect(i%w,i/w|0,1,1)}});
  coat={canvas,mask,left:mask.reduce((n,on)=>n+on,0)};coats.set(id,coat);return coat.left?coat:undefined;
}
/** Scratches the coat round a point of the card (its own pixels). */
function scratch(id:string,cx:number,cy:number,r=6){
  const coat=coatOf(id);if(!coat)return;const [,,w,h]=card,g=coat.canvas.getContext('2d')!;
  for(let y=Math.max(0,Math.floor(cy-r));y<=Math.min(h-1,cy+r);y++)for(let x=Math.max(0,Math.floor(cx-r));x<=Math.min(w-1,cx+r);x++){const d=(x-cx)**2+(y-cy)**2;if(d<=r*r&&(d<(r-1)**2||Math.random()<.5)&&coat.mask[y*w+x]){coat.mask[y*w+x]=0;coat.left--;g.clearRect(x,y,1,1)}}
}
/** A photo, smoothed, on the pixel-art page, in book pixels. */
function photo(g:CanvasRenderingContext2D,image:CanvasImageSource,x:number,y:number,w:number,h:number){g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.drawImage(image,x,y,w,h);g.imageSmoothingEnabled=false}
/** A video's print: a play sign in the middle, its size from the print's. */
function playMark(g:CanvasRenderingContext2D,x:number,y:number,w:number,h:number){
  const r=Math.max(5,Math.round(Math.min(w,h)/7)),cx=Math.round(x+w/2),cy=Math.round(y+h/2);
  for(let k=-r;k<=r;k++){const d=Math.round(Math.sqrt(r*r-k*k));box(g,cx-d,cy+k,d*2,1,'#1c110bb0')}
  const t=Math.round(r*.55);for(let k=-t;k<=t;k++){const n=Math.round((t-Math.abs(k))*1.6);if(n)box(g,cx-Math.round(t*.6),cy+k,n,1,'#fbf6e8')}
}

/** The album, a full-screen overlay: the contents (a print per place, blank where not yet found), a spread per place and each photo up close. From a place's camera (`start`) it opens on that page and closes from there.
 * Arrows, D-pad or stick, Enter or A to open, LB / RB or Page Up / Down for the previous or next place, Esc or B to go back; the pointer clicks prints and turns pages at their corners. */
export class PhotoBook{
  private overlay=document.createElement('div');private canvas=document.createElement('canvas');private g=this.canvas.getContext('2d')!;
  private mode:'contents'|'page'|'close'='contents';private page=0;private photo=0;private focus=0;private photos:Shelf={};
  private frame=0;private watcher:ResizeObserver;private k=1;private rubbing:[number,number]|null=null;private sweep:[number,number]|null=null;private auto=-1;private targets:{rect:Rect;act:()=>void;hover?:()=>void;by?:1|-1;keep?:boolean}[]=[];
  private flip:{from:HTMLCanvasElement;to:HTMLCanvasElement;start:number;by:1|-1}|null=null;
  private held:boolean[]=connectedPad()?.buttons.map(b=>b.pressed)??[];private repeatAt=0;private lastDir='';
  /** The story mode's slideshow (`tour`): the page's spread with its words (its card scratching itself), then each photo up close with its own, each held long enough to read (`spell`) when `auto`, the next at once on a press. */
  private pages=ordered(allPages);private step=-1;private shown=0;private shelved=false;private scratched=false;
  /** The video playing in the close-up, laid over the canvas where its frame is mounted; dropped as soon as the close-up no longer shows it. */
  private clip:{path:string;video:HTMLVideoElement;url?:string}|null=null;private filming=false;
  constructor(private found:Set<string>,private start:string|null,private close:()=>void,private tour?:Tour,private auto_=true,private hold=5,private whole=false){
    this.overlay.style.cssText=`position:fixed;inset:0;z-index:${whole?400:60};background:#3a2518;outline:none;overflow:hidden;touch-action:manipulation;user-select:none`;this.overlay.tabIndex=-1;this.overlay.setAttribute('role','dialog');this.overlay.setAttribute('aria-label','Travel journal');
    this.canvas.style.cssText='position:absolute;display:block';
    this.overlay.append(this.canvas);document.body.append(this.overlay);this.overlay.focus();
    this.watcher=new ResizeObserver(()=>this.fit());this.watcher.observe(this.overlay);this.fit();
    const at=start?this.pages.findIndex(page=>page.id===start):-1;if(at>=0){this.mode='page';this.page=this.focus=at}
    document.addEventListener('keydown',this.keydown,true);
    // Scratching: a press on the coat and a drag, finger or mouse.
    this.canvas.style.touchAction='none';
    const onCoat=(x:number,y:number)=>this.mode==='page'&&!this.flip&&inside(card,x,y)&&!!this.coat(this.pages[this.page].id);
    this.canvas.addEventListener('pointermove',event=>{const [x,y]=this.at(event);if(this.rubbing){this.rub(this.rubbing,[x-card[0],y-card[1]]);this.rubbing=[x-card[0],y-card[1]];return}if(onCoat(x,y)){this.canvas.style.cursor='crosshair';return}const target=this.targets.find(t=>inside(t.rect,x,y));target?.hover?.();this.canvas.style.cursor=target?'pointer':'default'});
    const stop=()=>{if(this.rubbing)keepCoats();this.rubbing=null};this.canvas.addEventListener('pointerup',stop);this.canvas.addEventListener('pointercancel',stop);
    this.overlay.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();if(this.tour){const [x,y]=this.at(event),target=this.targets.find(t=>(t.by||t.keep)&&inside(t.rect,x,y));if(target?.keep)target.act();else if(!this.flip)this.onward(target?.by??1);return}const [x,y]=this.at(event);if(onCoat(x,y)){this.canvas.setPointerCapture(event.pointerId);this.rubbing=[x-card[0],y-card[1]];this.rub(this.rubbing,this.rubbing);return}const target=this.targets.find(t=>inside(t.rect,x,y));if(target)target.act();else if(!inside([8,6,464,288],x,y)||this.mode==='close')this.back()});
    loadShelf().then(photos=>{const page=this.pages[this.page],focus=this.pages[this.focus];this.photos=photos;this.pages=ordered(shown(photos));this.page=Math.max(0,this.pages.indexOf(page));this.focus=Math.max(0,this.pages.indexOf(focus));this.shelved=true});this.frame=requestAnimationFrame(this.tick);
  }
  /** The canvas at the screen's own pixels, `k` of them a book pixel. */
  private fit(){fitPicture(this.canvas,this.overlay,W,H);this.k=parseFloat(this.canvas.style.width)*(devicePixelRatio||1)/W;this.canvas.width=Math.round(W*this.k);this.canvas.height=Math.round(H*this.k);sharp=Math.max(2,Math.min(8,Math.ceil(this.k)));this.flip=null}
  /** Scratches along a stroke, a point a pixel. */
  private rub([ax,ay]:[number,number],[bx,by]:[number,number]){const id=this.pages[this.page].id,n=Math.max(1,Math.ceil(Math.hypot(bx-ax,by-ay)));for(let i=0;i<=n;i++)scratch(id,ax+(bx-ax)*i/n,ay+(by-ay)*i/n)}
  /** X: the coin goes over the whole card by itself, row after row. */
  /** X on the contents, or its button: the other order, on the same spread, the choice where it was. */
  private reorder(){if(this.mode!=='contents'||this.tour)return;order=order==='trip'?'places':'trip';try{localStorage.setItem(orderKey,order)}catch{}this.pages=ordered(this.shelved?shown(this.photos):allPages);this.page=this.focus}
  private scratchAll(){if(this.mode==='page'&&this.coat(this.pages[this.page].id)&&this.auto<0)this.auto=0}
  private autoAt(s:number):[number,number]{const w=card[2],row=Math.floor(s/w),x=s%w;return [row%2?w-1-x:x,3+row*6]}
  private at(event:PointerEvent):[number,number]{const r=this.canvas.getBoundingClientRect();return [(event.clientX-r.left)/r.width*W,(event.clientY-r.top)/r.height*H]}
  /** The album mode's album (`whole`, title.ts): every page open, every photo of the cities, no scratch coats. */
  private coat=(id:string)=>this.whole?undefined:coatOf(id);
  private open=(i:number)=>this.whole||this.found.has(this.pages[i].id)||this.pages[i]===roadPage;
  private list=()=>{if(!this.open(this.page))return [];const id=this.pages[this.page].id,all=this.photos[id]??[];return cities.includes(id)&&!this.tour&&!this.whole?all.slice(0,readSnaps()[id]??0):all};

  // Moving about: every change of spread turns a page (`turn`), the close-up does not.
  private turn(by:1|-1,change:()=>void){if(this.flip)return;const {width,height}=this.canvas,from=document.createElement('canvas');from.width=width;from.height=height;from.getContext('2d')!.drawImage(this.canvas,0,0);change();const to=document.createElement('canvas');to.width=width;to.height=height;this.flip={from,to,start:performance.now(),by}}
  private show(i:number){this.turn(1,()=>{this.mode='page';this.page=this.focus=i;this.photo=0})}
  private next(by:1|-1){if(this.mode==='contents')return;const i=this.page+by;if(i>=0&&i<this.pages.length)this.turn(by,()=>{this.mode='page';this.page=this.focus=i;this.photo=0})}
  private pick(i:number){const n=this.list().length;if(n)this.photo=(i+n)%n}
  private move(by:number){
    if(this.mode==='contents'){const to=Math.max(0,Math.min(this.pages.length-1,this.focus+by));if(Math.floor(to/perSpread)!==Math.floor(this.focus/perSpread))this.turn(to>this.focus?1:-1,()=>{this.focus=to});else this.focus=to}
    else this.pick(this.photo+by);
  }
  private choose(){if(this.mode==='contents')this.show(this.focus);else if(this.mode==='page'){if(this.list().length)this.mode='close'}else this.mode='page'}
  private back(){
    if(this.mode==='close'){this.mode='page';return}
    if(this.mode==='page'&&!this.start){this.turn(-1,()=>{this.mode='contents';this.focus=this.page});return}
    this.destroy();this.close();
  }
  /** The words of what the slideshow shows now. */
  private words(){return this.step<0?this.tour?.text:this.tour?.photos?.[this.step]}
  private spell(){const text=this.words(),base=this.hold*(this.step<0?780:1000);return text?Math.max(base,3500+text.length*65):base}
  /** On to the next photo (or back one), the album closing after the last. */
  private onward(by:1|-1){
    const n=this.list().length,to=this.step+by;this.shown=0;
    if(to<-1)return;if(to>=n){this.destroy();this.close();return}
    this.step=to;if(to<0)this.mode='page';else{this.mode='close';this.photo=to}
  }
  private keydown=(event:KeyboardEvent)=>{
    event.preventDefault();event.stopPropagation();if(this.flip)return;
    if(['Minus','NumpadSubtract','Equal','NumpadAdd'].includes(event.code)){this.loud(event.code==='Minus'||event.code==='NumpadSubtract'?-1:1);return}
    if(this.tour){const fn:Record<string,()=>void>={Enter:()=>this.onward(1),Space:()=>this.onward(1),KeyE:()=>this.onward(1),ArrowRight:()=>this.onward(1),KeyD:()=>this.onward(1),ArrowLeft:()=>this.onward(-1),KeyA:()=>this.onward(-1),Escape:()=>{this.destroy();this.close()},Backspace:()=>{this.destroy();this.close()}};if(!event.repeat)fn[event.code]?.();return}const vertical=this.mode==='contents'?columns:this.mode==='page'?columns:1;
    const keys:Record<string,()=>void>={ArrowLeft:()=>this.move(-1),ArrowRight:()=>this.move(1),ArrowUp:()=>this.move(-vertical),ArrowDown:()=>this.move(vertical),KeyA:()=>this.move(-1),KeyD:()=>this.move(1),KeyW:()=>this.move(-vertical),KeyS:()=>this.move(vertical),
      PageUp:()=>this.next(-1),PageDown:()=>this.next(1),KeyQ:()=>this.next(-1),KeyE:()=>this.next(1),Enter:()=>this.choose(),Space:()=>this.choose(),KeyX:()=>this.mode==='contents'?this.reorder():this.scratchAll(),Escape:()=>this.back(),Backspace:()=>this.back()};
    const fn=keys[event.code];if(fn&&(!event.repeat||event.code.startsWith('Arrow')))fn();
  };
  /** The pad, as keys: a press at a time, the D-pad or stick held repeating; LB / RB the previous or next place, Y closes as it opened. */
  private pad(){
    const p=connectedPad();if(!p)return;const now=performance.now(),pressed=p.buttons.map(b=>b.pressed),was=this.held,edge=(i:number)=>pressed[i]&&!was[i];this.held=pressed;if(this.flip)return;
    const [x=0,y=0]=p.axes,dir=pressed[14]||x<-.5?'ArrowLeft':pressed[15]||x>.5?'ArrowRight':pressed[12]||y<-.5?'ArrowUp':pressed[13]||y>.5?'ArrowDown':'';
    if(this.tour){if(edge(0)||edge(15)||edge(5))this.onward(1);else if(edge(14)||edge(4))this.onward(-1);else if(edge(1)){this.destroy();this.close()}return}
    if(dir&&(dir!==this.lastDir||now>this.repeatAt)){this.repeatAt=now+(dir!==this.lastDir?380:160);const v=this.mode==='close'?1:columns;this.move({ArrowLeft:-1,ArrowRight:1,ArrowUp:-v,ArrowDown:v}[dir]!)}this.lastDir=dir;
    if(edge(0))this.choose();else if(edge(1))this.back();else if(edge(3)){this.destroy();this.close()}else if(edge(4))this.next(-1);else if(edge(5))this.next(1);else if(edge(2)){if(this.mode==='contents')this.reorder();else this.scratchAll()}
    // The right stick sweeps the coin over the card, its tilt the coin's place on it.
    const [,, sx=0,sy=0]=p.axes,id=this.mode==='page'?this.pages[this.page].id:'';
    if(Math.hypot(sx,sy)>.3&&id&&this.coat(id)){const at:[number,number]=[Math.max(0,Math.min(1,(sx+1)/2))*(card[2]-1),Math.max(0,Math.min(1,(sy+1)/2))*(card[3]-1)];this.rub(this.sweep??at,at);this.sweep=at}else{if(this.sweep)keepCoats();this.sweep=null}
  }

  private tick=()=>{
    if(!this.overlay.isConnected)return;this.pad();const g=this.g;
    // The slideshow moves on once what it shows has been there long enough, counted from when its photo came in.
    if(this.tour&&this.step<0&&this.mode==='page'&&!this.scratched&&!this.flip){this.scratched=true;this.scratchAll()}
    // A video, once it has played through to its end (or, should it never start, after a while), and its words have been read.
    if(this.tour&&this.auto_&&this.shelved&&!this.flip){const list=this.list(),path=`${this.pages[this.page].id}/${list[this.step]}`,ready=this.step<0||closeUpOf(path)!==undefined,now=performance.now();
      if(!ready)this.shown=0;else if(!this.shown)this.shown=now;
      else if(this.step>=0&&isVideo(path)){const video=this.clip?.path===path?this.clip.video:null,over=!!video&&(video.ended||!!video.error),stuck=!video||!video.currentTime&&video.paused;if(now-this.shown>this.spell()&&(over||stuck&&now-this.shown>20000))this.onward(1)}
      else if(now-this.shown>this.spell())this.onward(1)}
    if(!this.overlay.isConnected)return;
    if(this.auto>=0){const id=this.pages[this.page]?.id,end=card[2]*10;if(this.mode!=='page'||!this.coat(id)||this.auto>=end){this.auto=-1;keepCoats()}else{const from=this.autoAt(this.auto);this.auto+=12;this.rub(from,this.autoAt(Math.min(this.auto,end-1)))}}
    if(this.flip){
      const {from,to,start,by}=this.flip,t=Math.min(1,(performance.now()-start)/320),k=this.k;this.paint(to.getContext('2d')!);g.setTransform(1,0,0,1,0,0);g.imageSmoothingEnabled=true;
      // Both spreads at the screen's pixels, placed in book pixels.
      const part=(src:HTMLCanvasElement,sx:number,sy:number,sw:number,sh:number,dx:number,dy:number,dw:number,dh:number)=>g.drawImage(src,sx*k,sy*k,sw*k,sh*k,dx*k,dy*k,dw*k,dh*k),line=(x:number,y:number,h:number)=>{g.fillStyle='#a8987088';g.fillRect(x*k,y*k,k,h*k)};
      // The turning leaf, squeezed towards the spine and out the other side: the page being turned over, then the back of it landing.
      const [lx,ly,lw,lh]=left,rx=right[0],rw=right[2],y0=ly-6,hh=lh+12,ease=t<.5?2*t*t:1-2*(1-t)*(1-t);
      g.drawImage(to,0,0);
      if(by>0){part(from,0,0,spine,H,0,0,spine,H);if(ease<.5){const w=Math.max(1,Math.round(rw*(1-2*ease)));part(from,rx,y0,rw,hh,spine,y0,w,hh);line(spine+w-1,y0+6,lh)}else{const w=Math.max(1,Math.round(lw*(2*ease-1)));part(to,lx,y0,lw,hh,spine-w,y0,w,hh);line(spine-w,y0+6,lh)}}
      else{part(from,spine,0,W-spine,H,spine,0,W-spine,H);if(ease<.5){const w=Math.max(1,Math.round(lw*(1-2*ease)));part(from,lx,y0,lw,hh,spine-w,y0,w,hh);line(spine-w,y0+6,lh)}else{const w=Math.max(1,Math.round(rw*(2*ease-1)));part(to,rx,y0,rw,hh,spine,y0,w,hh);line(spine+w-1,y0+6,lh)}}
      if(t>=1)this.flip=null;
    }else this.paint(g);
    this.frame=requestAnimationFrame(this.tick);
  };
  private paint(g:CanvasRenderingContext2D){
    this.targets=[];this.filming=false;g.setTransform(this.k,0,0,this.k,0,0);g.imageSmoothingEnabled=false;g.drawImage(backdrop(),0,0);
    if(this.mode==='contents')this.contents(g);else this.spread(g);
    if(this.mode==='close')this.closeUp(g);
    if(!this.filming)this.dropClip();
    const words=this.tour&&this.words();
    if(words){const lines=wrap(g,words,W-72).slice(0,8),h=lines.length*12+10,y=H-6-h;box(g,24,y,W-48,h,'#1c110be8','#5a3f2c');lines.forEach((line,i)=>write(g,line,W/2,y+5+i*12,'#f8ead0','center'));return}
    const hint=this.tour?this.auto_?'Enter or A next · Esc or B on to the next place':'Enter or A next · ← back · Esc or B on to the next place':this.mode==='contents'?'Arrows choose · Enter or A open · X order · Esc or B close':this.mode==='page'?(this.coat(this.pages[this.page].id)?'Scratch the card · ':'')+'←→ photos · Enter/A up close · LB RB places · Esc/B back':'←→ photos · Esc or B back';
    g.font='10px "Yorimichi Bitmap"';const hw=Math.ceil(g.measureText(hint).width)+20;box(g,(W-hw)/2,H-19,hw,15,'#1c110bd8','#5a3f2c');write(g,hint,W/2,H-16,'#f0d0a8','center');
  }

  // What goes on the pages.
  private corners(g:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,size:number){for(let k=0;k<size;k++){const n=size-k;box(g,x,y+k,n,1,ink);box(g,x+w-n,y+k,n,1,ink);box(g,x,y+h-1-k,n,1,ink);box(g,x+w-n,y+h-1-k,n,1,ink)}}
  private mounted(g:CanvasRenderingContext2D,image:CanvasImageSource|null|undefined,x:number,y:number,w:number,h:number,border:number,corner:number){
    box(g,x+2,y+2,w,h,'#c8b48a');box(g,x,y,w,h,mount,'#d6c49a');
    if(image)photo(g,image,x+border,y+border,w-border*2,h-border*2);else{box(g,x+border,y+border,w-border*2,h-border*2,'#e6d8b4');if(image===null)write(g,'？',x+w/2,y+h/2-5,faint,'center')}
    this.corners(g,x+border-2,y+border-2,w-border*2+4,h-border*2+4,corner);
  }
  private dashes(g:CanvasRenderingContext2D,x:number,y:number,w:number){for(let k=0;k<w;k+=4)box(g,x+k,y,2,1,rule)}
  private fitted(g:CanvasRenderingContext2D,text:string,width:number){g.font='10px "Yorimichi Bitmap"';let t=text;while(t.length>1&&g.measureText(t).width>width)t=t.slice(0,-1);return t}
  /** A page corner curled up, to turn the page there. */
  private curl(g:CanvasRenderingContext2D,toRight:boolean,act:()=>void){
    const s=14,x=toRight?right[0]+right[2]-s:left[0],y=left[1]+left[3]-s;
    for(let k=0;k<s;k++){const n=k+1;if(toRight){box(g,x+s-n,y+k,n,1,'#d9c9a0');box(g,x+s-n,y+k,1,1,edge)}else{box(g,x,y+k,n,1,'#d9c9a0');box(g,x+n-1,y+k,1,1,edge)}}
    this.targets.push({rect:[x-4,y-4,s+8,s+8],act});
  }
  private contents(g:CanvasRenderingContext2D){
    const spread=Math.floor(this.focus/perSpread),[lx,,lw]=left,cx=lx+lw/2,memories=this.pages.filter((page,i)=>page!==roadPage&&this.open(i)).length,chosen=this.pages[this.focus],seen=this.open(this.focus);
    g.font='20px "Yorimichi Bitmap"';crispText(g,'旅の日記',Math.round(cx-g.measureText('旅の日記').width/2),24,ink);
    write(g,'TRAVEL JOURNAL',cx,48,faint,'center');
    // The order's button, top right of the page: what it is now, a click (or X) for the other.
    {const label=order==='trip'?'By trip':'By place',rect:Rect=[lx+lw-58,left[1]+8,50,14];box(g,rect[0],rect[1]+1,rect[2],rect[3],'#c8b48a');box(g,rect[0],rect[1],rect[2],rect[3],mount,edge);write(g,label,rect[0]+rect[2]/2,rect[1]+2,red,'center');this.targets.push({rect,act:()=>this.reorder()})}write(g,`${memories} / ${this.pages.filter(page=>page!==roadPage).length} memories`,cx,61,red,'center');this.dashes(g,lx+12,78,lw-24);
    write(g,seen?chosen.ja:'？',cx,86,ink,'center');write(g,seen?wrap(g,chosen.en,lw-24)[0]??'':'Not yet found',cx,99,faint,'center');
    for(let i=spread*perSpread;i<Math.min(this.pages.length,(spread+1)*perSpread);i++){
      const [x,y,w,h]=slot(i),page=this.pages[i],open=this.open(i),cover=this.photos[page.id]?.[0],select=()=>{this.focus=i},on=i===this.focus;
      if(open){const ready=cover?printsOf(`${page.id}/${cover}`):null;this.mounted(g,ready===undefined?undefined:ready?.thumb??null,x,y,w,h,2,3);if(cover&&isVideo(cover))playMark(g,x,y,w,h);write(g,this.fitted(g,page.ja,w+4),x+w/2,y+h+3,on?red:ink,'center')}
      else{for(let k=0;k<w;k+=4){box(g,x+k,y,2,1,rule);box(g,x+k,y+h-1,2,1,rule)}for(let k=0;k<h;k+=4){box(g,x,y+k,1,2,rule);box(g,x+w-1,y+k,1,2,rule)}write(g,'？',x+w/2,y+h/2-5,rule,'center')}
      if(on){box(g,x-3,y-3,w+6,1,red);box(g,x-3,y+h+2,w+6,1,red);box(g,x-3,y-3,1,h+6,red);box(g,x+w+2,y-3,1,h+6,red)}
      this.targets.push({rect:[x-3,y-3,w+6,h+16],act:()=>{select();this.show(i)},hover:select});
    }
    if(spread>0)this.curl(g,false,()=>this.move(-perSpread));
    if((spread+1)*perSpread<this.pages.length)this.curl(g,true,()=>this.move(perSpread));
  }
  private spread(g:CanvasRenderingContext2D){
    const page=this.pages[this.page],seen=this.open(this.page),list=this.list(),n=list.length,[lx,ly,lw]=left,[rx,ry,rw,rh]=right,ja=seen?page.ja:'？';
    g.font='20px "Yorimichi Bitmap"';if(g.measureText(ja).width<=lw-28)crispText(g,ja,lx+14,ly+12,ink);else write(g,ja,lx+14,ly+16,ink);
    wrap(g,seen?page.en:'Not yet found',lw-28).slice(0,2).forEach((line,i)=>write(g,line,lx+14,ly+38+i*12,faint));this.dashes(g,lx+12,ly+64,lw-24);
    // The contact sheet: every photo of the place, twelve at a time, the one on the right page outlined.
    const first=Math.floor(this.photo/sheet)*sheet;
    for(let i=first;i<Math.min(n,first+sheet);i++){
      const k=i-first,x=lx+14+(k%columns)*50,y=ly+74+Math.floor(k/columns)*40,ready=printsOf(`${page.id}/${list[i]}`);
      this.mounted(g,ready===undefined?undefined:ready?.thumb??null,x,y,44,34,2,3);if(isVideo(list[i]))playMark(g,x,y,44,34);
      if(i===this.photo){box(g,x-3,y-3,50,1,red);box(g,x-3,y+36,50,1,red);box(g,x-3,y-3,1,40,red);box(g,x+46,y-3,1,40,red)}
      this.targets.push({rect:[x-3,y-3,50,40],act:()=>{if(this.photo===i)this.mode='close';else this.photo=i}});
    }
    if(n>sheet)write(g,`${first+1}-${Math.min(n,first+sheet)} of ${n}`,lx+14,ly+190,faint);
    if(seen&&!n)wrap(g,'No photo on this page yet.',lw-28).forEach((line,i)=>write(g,line,lx+14,ly+80+i*12,faint));
    // The place's stamp, pressed a little unevenly, as at a station's stamp desk.
    if(page!==roadPage)this.scratchCard(g,page);
    if(seen&&page!==roadPage){
      const sx=lx+lw-46,sy=ly+226;
      for(let dy=-24;dy<=24;dy++)for(let dx=-24;dx<=24;dx++){const d=dx*dx+dy*dy,b=bayer[((dy+24)&3)*4+((dx+24)&3)];if((d<=576&&d>=484||d<=400&&d>=361)&&b<13)box(g,sx+dx,sy+dy,1,1,stamp)}
      g.font='20px "Yorimichi Bitmap"';crispText(g,[...page.ja][0],sx-10,sy-18,stamp);write(g,'寄り道',sx,sy+3,stamp,'center');
    }
    // The photo, mounted on the right page.
    if(n){
      const path=`${page.id}/${list[this.photo]}`,ready=printsOf(path),image=ready?ready.print:null,w=(image?Math.round(image.width/ready!.r):PW)+10,h=(image?Math.round(image.height/ready!.r):Math.round(PW*.75))+10,x=Math.round(rx+(rw-w)/2),y=Math.round(ry+10+(rh-40-h)/2);
      this.mounted(g,ready===undefined?undefined:image,x,y,w,h,5,6);if(isVideo(path))playMark(g,x,y,w,h);
      this.targets.push({rect:[x,y,w,h],act:()=>{this.mode='close'}});
      const cy=ry+rh-24,cx=rx+rw/2;write(g,`${this.photo+1} / ${n}`,cx,cy,faint,'center');
      if(n>1){for(const [by,ax] of [[-1,cx-38],[1,cx+34]] as const){for(let k=0;k<4;k++)box(g,by<0?ax+3-k:ax+k,cy+1+k,1,7-k*2,red);this.targets.push({rect:[ax-6,cy-4,16,18],act:()=>this.pick(this.photo+by),by})}}
    }else{const x=rx+20,y=ry+40,w=rw-40,h=150;for(let k=0;k<w;k+=4){box(g,x+k,y,2,1,rule);box(g,x+k,y+h-1,2,1,rule)}for(let k=0;k<h;k+=4){box(g,x,y+k,1,2,rule);box(g,x+w-1,y+k,1,2,rule)}if(!seen)write(g,'？',x+w/2,y+h/2-5,rule,'center')}
    const has=(by:number)=>this.page+by>=0&&this.page+by<this.pages.length;
    if(has(-1))this.curl(g,false,()=>this.next(-1));if(has(1))this.curl(g,true,()=>this.next(1));
  }
  /** The card: where the place is, under its coat until scratched; the coin over it while the pad scratches. */
  private scratchCard(g:CanvasRenderingContext2D,page:Page){
    const [x,y,w,h]=card;box(g,x+2,y+2,w,h,'#c8b48a');box(g,x,y,w,h,mount,'#d6c49a');
    write(g,'WHERE',x+6,y+5,red);let line=y+18;for(const text of whereabouts(page))for(const part of wrap(g,text,w-12)){if(line<=y+h-12)write(g,part,x+6,line,line===y+18?ink:faint);line+=12}
    const coat=this.coat(page.id);if(coat)g.drawImage(coat.canvas,x,y);
    const coin=this.auto>=0?this.autoAt(this.auto):this.sweep;if(coat&&coin){const [cx,cy]=[x+Math.round(coin[0]),y+Math.round(coin[1])];for(let k=-4;k<=4;k++){const r=Math.round(Math.sqrt(20-k*k));box(g,cx-r,cy+k,r*2,1,k<0?'#f0c850':'#c99a30')}box(g,cx-2,cy-3,3,2,'#fff0a8')}
  }
  private closeUp(g:CanvasRenderingContext2D){
    g.drawImage(veiled(),8,6);this.targets=[];
    const page=this.pages[this.page],list=this.list(),n=list.length,path=`${page.id}/${list[this.photo]}`,image=closeUpOf(path),[iw,ih]=image?sizeOf(image):[0,0],fit=image?Math.min(FW/iw,FH/ih):0,w=(image?Math.round(iw*fit):Math.round(FH*4/3))+8,h=(image?Math.round(ih*fit):FH)+8,x=Math.round((W-w)/2),y=Math.round(7+(FH+8-h)/2);
    this.mounted(g,image,x,y,w,h,4,0);if(image&&isVideo(path)&&!this.flip){this.film(path,x+4,y+4,w-8,h-8);
      // How far the video has played: a thin line along the foot of its mount.
      const video=this.clip!.video,done=video.duration?Math.min(1,video.currentTime/video.duration):0;
      // The sound fading out over the last two seconds, for a gentle end (and in again over half a second when it loops round).
      if(video.duration){const ease=Math.max(0,Math.min(1,(video.duration-video.currentTime)/2,this.tour?1:video.currentTime/.5));video.volume=gain(volume)*ease}box(g,x+4,y+h-3,w-8,1,'#e6dcc4');box(g,x+4,y+h-3,Math.round((w-8)*done),1,'#a8916c');
      // The sound: a speaker (crossed out when muted, a click mutes or brings it back), then its bars rising, lit up to the volume (a click on one sets it; − and + too).
      const vx=W-86,vy=FH+18,lit='#f0d0a8',dim='#6a5642';box(g,vx,vy+3,2,4,lit);for(let k=0;k<3;k++)box(g,vx+2+k,vy+2-k,1,6+k*2,lit);
      if(!volume){for(let k=0;k<5;k++){box(g,vx+7+k,vy+1+k,1,1,'#c0463a');box(g,vx+11-k,vy+1+k,1,1,'#c0463a')}}
      this.targets.push({rect:[vx-3,vy-3,13,16],act:()=>this.loud(volume?-volume:heard),keep:true});
      for(let k=0;k<notches;k++){const bx=vx+14+k*3,bh=2+k;box(g,bx,vy+9-bh,2,bh,k<volume?lit:dim);this.targets.push({rect:[bx,vy-3,3,16],act:()=>this.loud(k+1-volume),keep:true})}}this.targets.push({rect:[x,y,w,h],act:()=>{this.mode='page'}});
    write(g,`${page.ja} · ${page.en}   ${this.photo+1} / ${n}`,W/2,FH+19,'#f0d0a8','center');
    if(n>1)for(const [by,ax] of [[-1,8],[1,W-20]] as const){for(let k=0;k<6;k++)box(g,by<0?ax+5-k:ax+6+k,H/2-16+k,1,11-k*2,'#f0d0a8');this.targets.push({rect:[ax-4,H/2-24,24,32],act:()=>this.pick(this.photo+by),by})}
  }
  /** Plays a video over its mounted frame (book pixels), with its sound when it has any (muted if the browser will not play it so); looping, but once through in the slideshow. Clicks go through to the book. */
  private film(path:string,x:number,y:number,w:number,h:number){
    this.filming=true;
    if(this.clip?.path!==path){
      this.dropClip();const video=document.createElement('video'),mine={path,video} as NonNullable<typeof this.clip>;this.clip=mine;
      video.playsInline=true;video.volume=gain(volume);video.loop=!this.tour;video.style.cssText='position:absolute;pointer-events:none;object-fit:fill;background:#000';this.overlay.append(video);
      photoUrl(path).then(url=>{if(this.clip!==mine){if(url.startsWith('blob:'))URL.revokeObjectURL(url);return}mine.url=url;video.src=url;video.play().catch(()=>{video.muted=true;video.play().catch(()=>{})})}).catch(()=>{});
    }
    const s=parseFloat(this.canvas.style.width)/W,left=parseFloat(this.canvas.style.left),top=parseFloat(this.canvas.style.top),st=this.clip!.video.style;
    st.left=left+x*s+'px';st.top=top+y*s+'px';st.width=w*s+'px';st.height=h*s+'px';
  }
  /** The videos' volume, up or down by `by` notches (0 is muted), kept for the next ones. */
  private loud(by:number){const to=Math.max(0,Math.min(notches,volume+by));if(to)heard=to;volume=to;try{localStorage.setItem(volumeKey,String(to))}catch{}if(this.clip)this.clip.video.volume=gain(to)}
  private dropClip(){const clip=this.clip;if(!clip)return;this.clip=null;clip.video.pause();clip.video.removeAttribute('src');clip.video.load();clip.video.remove();if(clip.url?.startsWith('blob:'))URL.revokeObjectURL(clip.url)}
  destroy(){this.dropClip();keepCoats();cancelAnimationFrame(this.frame);this.watcher.disconnect();document.removeEventListener('keydown',this.keydown,true);this.overlay.remove()}
}
