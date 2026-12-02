// Resizes and strips metadata from the photos and videos into local-photos/, plain, which only the dev server reads (vite.config.mjs), and, with YORIMICHI_CODE set, encrypts them into public/photos/, what is published.
// Both stay out of the repository: the photos are personal and the repository is public.
// [YORIMICHI_CODE='the code'] node scripts/import-photos.mjs <selection folder>. A folder not listed here is reported and left out; a folder of folders (Bol/) is read a level down.
// Videos (.mp4, the phone's HEVC HDR) are tone-mapped to SDR H.264, 1280 px at most, silent unless listed in `sound`; the album plays them in its close-up.
import { execFileSync } from 'node:child_process';
import { createDecipheriv, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decode, encrypt, keyFor } from './photo-crypto.mjs';
// Each folder's album page. Pages the game does not know yet (sights.ts `memoryPages`) are imported all the same and stay out of the album until it does.
const pages={'01 Tokyo - Asakusa':'asakusa','02 Tokyo - Shibuya':'shibuya-crossing','21.5 Tokyo - Shibuya':'shibuya-crossing','16.5 Tokyo - Harajuku':'takeshita','16.6 Tokyo - Meiji-jingu':'meiji',
  '04 Kyoto - Kinkaku-ji':'kinkaku','Outside Kinkakuji':'kinkaku-road','05 Kyoto - Kenkun-jinja':'kenkun','06 Kyoto - Daitoku-ji':'daitoku','07 Kyoto - Jardin de bonsais':'daitoku','08 Kyoto - Kamo et Yasaka':'yasaka','09 Kyoto - Higashiyama et Chion-in':'higashiyama',
  '09.5 Kyoto - On the way to Heian-jingu':'heian-road','10 Kyoto - Heian-jingu':'heian','10.5 Kyoto - Streets':'heian-road','11 Kyoto - Ginkaku-ji':'ginkaku','12 Kyoto - Sanctuaire aux lanternes':'lanterns','Quest Daimonji':'daimonji',
  '13 Kyoto - Kyoto Tower':'kyoto-tower','14 Kyoto - On the way to Bamboos':'rakusai','14 Rakusai - Bambouseraie':'rakusai','Quest Bamboo':'monsieur','15 Osaka - Shinsekai':'shinsekai','15.5 Osaka - Dotonbori':'dotonbori','Sakai':'sakai',
  '16 Lac Biwa':'biwako','16 Otsu':'otsu-shore','17.0 Nikko - Trajet':'nikko-way','17.1 Nikko - Temples et sanctuaires':'toshogu','18 Nikko - Jardin':'toshogu','19 Nikko - Kanmangafuchi':'kanmangafuchi','20 Nikko - Pont Shinkyo':'shinkyo','21 Nikko - Nature':'kanmangafuchi',
  '22 Kamakura':'kamakura-trail','23 Tokyo - Odaiba':'odaiba','23 Tokyo - Ginza':'ginza','24 Souvenirs':'road',
  'Tokyo - Ville':'tokyo-city','Kyoto - Ville':'kyoto-city','Higashi-Nakano':'higashi-nakano','Kyoto logement':'kyoto-home','Konbini':'konbini','Shinkansen':'shinkansen','Quest Namiko':'outing','Quest Jenn':'dinner',
  'Bol/Kinkakuji':'bowl-kinkaku','Bol/Ginkakuji':'bowl-ginkaku'};
// The photos of a folder that belong on another page of the same place: Biwako's terrace, Sky Bridge and Mt Horai; Heian-jingu's precincts, garden and the street with the great torii; Mt Daimonji's climb and its sunset.
const moved={...Object.fromEntries(['131045','131615','131619'].map(t=>[`img20261011${t}.jpg`,'biwako-bridge'])),...Object.fromEntries(['133224','133555','133602','134044','134130'].map(t=>[`img20261011${t}.jpg`,'biwako-horai'])),
  ...Object.fromEntries(['153414','153615','165642','171419'].map(t=>[`img20261007${t}.jpg`,'heian-road'])),...Object.fromEntries(['163605','163659','163717','163806','163814','163915','164011','164054','164339','165017'].map(t=>[`img20261007${t}.jpg`,'heian-garden'])),'vid20261007164515.mp4':'heian-garden',
  'img20261010172526.jpg':'daimonji-sunset','img20261010173312.jpg':'daimonji-sunset'};
// Photos of the selection left out of the album all the same: one that found its way into Nikko's nature folder.
const left=new Set(['img20261015122442.jpg']);
// When the photos sent over WhatsApp (no time in their names) were taken, for their place on the page: Namiko's outing, the shabu-shabu first, then the vines before the concert's video.
const taken={'img-20261017-wa0008.jpg':'20261017130000','img-20261017-wa0003.jpg':'20261017140000','img-20261017-wa0005.jpg':'20261017140001'};
// The videos that keep their sound; every other one is imported silent.
const sound=new Set(['vid20261017145129.mp4','vid20261018185844.mp4','vid20261011153226.mp4','vid20261011171512.mp4']);
const from=process.argv[2],to='public/photos',plainTo='local-photos';if(!from)throw Error('Usage: [YORIMICHI_CODE=…] node scripts/import-photos.mjs <selection folder>');
// Without the code, only the plain copy for the dev server is made; the published photos stay as they were.
const code=process.env.YORIMICHI_CODE;let key=null;
if(code){
  const access=JSON.parse(readFileSync('public/access.json','utf8'));
  if(access.version!==1)throw Error('Unsupported access configuration.');
  key=keyFor(code,decode(access.salt));const check=decode(access.check);
  try{const decipher=createDecipheriv('aes-256-gcm',key,check.subarray(0,12));decipher.setAuthTag(check.subarray(-16));
    if(Buffer.concat([decipher.update(check.subarray(12,-16)),decipher.final()]).toString()!=='YORIMICHI ACCESS V1')throw Error();
  }catch{throw Error('Wrong access code. Photos were not changed.');}
}else console.warn('No YORIMICHI_CODE: plain photos for the dev server only, public/photos/ left as it was.');
// HLG HDR to SDR BT.709, then 1280 px on the long side at most (the phone's rotation already applied).
const toneMap="zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))'";
const folders=readdirSync(from).sort().flatMap(folder=>{const subs=readdirSync(join(from,folder)).filter(name=>statSync(join(from,folder,name)).isDirectory()).sort();return subs.length?subs.map(sub=>`${folder}/${sub}`):[folder]});
const temp=mkdtempSync(join(tmpdir(),'yorimichi-photos-')),staging='public/photos.tmp',plainStaging='local-photos.tmp';
for(const dir of [staging,plainStaging]){rmSync(dir,{recursive:true,force:true});mkdirSync(dir,{recursive:true})}const index={},plainIndex={},seen=new Map();
try{
for(const folder of folders){
  const page=pages[folder];if(!page){console.warn(`Left out: ${folder}`);continue}
  for(const name of readdirSync(join(from,folder)).filter(name=>/\.(jpe?g|mp4)$/i.test(name)).sort()){
    const file=name.toLowerCase(),here=moved[file]??page,video=file.endsWith('.mp4'),id=randomBytes(12).toString('hex');
    if(left.has(file))continue;
    if(seen.has(file)){console.warn(`Duplicate left out: ${folder}/${name} (already in ${seen.get(file)})`);continue}seen.set(file,folder);
    const out=join(temp,video?'clip.mp4':'photo.jpg'),plainName=id+(video?'.mp4':'.jpg'),sealedName=id+(video?'.vid':'.bin');
    if(video){console.log(`Video: ${folder}/${name}${sound.has(file)?' (with sound)':''}`);execFileSync('ffmpeg',['-v','error','-y','-i',join(from,folder,name),'-vf',toneMap,'-c:v','libx264','-preset','medium','-crf','28',...(sound.has(file)?['-c:a','aac','-b:a','96k']:['-an']),'-map_metadata','-1','-movflags','+faststart',out],{stdio:['ignore','ignore','ignore']})}
    else execFileSync('ffmpeg',['-v','error','-y','-i',join(from,folder,name),'-vf','scale=1600:1600:force_original_aspect_ratio=decrease','-map_metadata','-1','-q:v','4',out]);
    mkdirSync(join(plainStaging,here),{recursive:true});writeFileSync(join(plainStaging,here,plainName),readFileSync(out));(plainIndex[here]??=[]).push([taken[file]??file.replace(/^\D+/,""),plainName]);
    if(key){mkdirSync(join(staging,here),{recursive:true});writeFileSync(join(staging,here,sealedName),encrypt(readFileSync(out),key));(index[here]??=[]).push([taken[file]??file.replace(/^\D+/,""),sealedName])}
  }
}
// Each page's photos and videos in the order they were taken (the file names are the phone's timestamps), whichever folder they came from.
for(const shelf of [index,plainIndex])for(const page in shelf)shelf[page]=shelf[page].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,name])=>name);
writeFileSync(join(plainStaging,'index.json'),JSON.stringify(plainIndex));rmSync(plainTo,{recursive:true,force:true});renameSync(plainStaging,plainTo);
if(key){writeFileSync(join(staging,'index.json'),JSON.stringify(index));rmSync(to,{recursive:true,force:true});renameSync(staging,to)}
console.log(`${Object.values(plainIndex).flat().length} photos and videos on ${Object.keys(plainIndex).length} pages: ${plainTo}/ (plain, dev server)${key?` and ${to}/ (encrypted, published)`:''}`);
}finally{for(const dir of [temp,staging,plainStaging])rmSync(dir,{recursive:true,force:true})}
