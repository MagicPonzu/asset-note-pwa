'use strict';

globalThis.AssetLogos = (() => {
 const sprite = {"cells":{"mufg-bank":0,"mizuho":1,"resona":2,"japan-post":3,"rakuten-bank":4,"netbk":5,"paypay-bank":6,"sony-bank":7,"aeon":8,"seven":9,"jibun":10,"rakuten-sec":11,"monex":12,"matsui":13,"daiwa-sec":14,"nikko-sec":15,"esmart":16,"mufg-ms":17,"daiichi":18,"meijiyasuda":19,"sumitomo-life":20,"daiwa-am":21,"amova":22,"blackrock":23,"asset-one":24,"sbi-am":25,"rakuten-am":26,"tesla":27,"amd":28,"netflix":29,"sony":30,"nintendo":31,"softbank":32,"honda":33,"fastretail":34,"visa":35},"columns":6,"rows":6};
 const files={
  cash:'cash.svg',
  apple:'apple.ico',nvidia:'nvidia.ico',microsoft:'microsoft.ico',costco:'costco.svg',nri:'nri.ico',
  paypay:'paypay.png',jre:'jre.ico',smbc:'smbc.ico',sbi:'sbi.svg',nomura:'nomura.ico',mufg:'mufg.ico',
  vanguard:'vanguard.ico',google:'google.ico',meta:'meta.ico',amazon:'amazon.ico',
  toyota:'toyota.ico','rakuten-point':'rakuten-point.png','v-point':'v-point.svg',nissay:'nissay.ico'
 };
 const groups=[
  ['現金',[['cash',AssetChoices.cashInstitution]]],
  ['銀行',[
   ['mufg-bank','三菱UFJ銀行'],['smbc','三井住友銀行'],['mizuho','みずほ銀行'],['resona','りそな銀行'],
   ['japan-post','ゆうちょ銀行'],['rakuten-bank','楽天銀行'],['netbk','住信SBIネット銀行'],
   ['paypay-bank','PayPay銀行'],['sony-bank','ソニー銀行'],['aeon','イオン銀行'],
   ['seven','セブン銀行'],['jibun','auじぶん銀行']
  ]],
  ['証券会社',[
   ['sbi','SBI証券'],['rakuten-sec','楽天証券'],['monex','マネックス証券'],['matsui','松井証券'],
   ['nomura','野村證券'],['daiwa-sec','大和証券'],['nikko-sec','SMBC日興証券'],
   ['esmart','三菱UFJ eスマート証券'],['mufg-ms','三菱UFJモルガン・スタンレー証券']
  ]],
  ['運用会社',[
   ['mufg','三菱UFJアセットマネジメント'],['daiwa-am','大和アセットマネジメント'],
   ['amova','アモーヴァ・アセットマネジメント'],['blackrock','ブラックロック'],
   ['asset-one','アセットマネジメントOne'],['sbi-am','SBIアセットマネジメント'],
   ['rakuten-am','楽天投信投資顧問'],['vanguard','バンガード'],['state-street','ステート・ストリート']
  ]],
  ['ポイント',[
   ['v-point','Vポイント'],['rakuten-point','楽天ポイント'],['jre','JR東日本・JRE POINT']
  ]],
  ['決済・保険',[
   ['paypay','PayPay'],
   ['nissay','日本生命'],['daiichi','第一生命'],['meijiyasuda','明治安田生命'],['sumitomo-life','住友生命']
  ]]
 ];
 const selectable=groups.flatMap(([,items])=>items.map(([id])=>id));
 const exists=id=>Object.hasOwn(files,id)||Object.hasOwn(sprite.cells,id);
 const canChoose=id=>id===''||selectable.includes(id)&&exists(id);
 const companyCodes={
  AAPL:'apple',NVDA:'nvidia',MSFT:'microsoft',COST:'costco',GOOG:'google',GOOGL:'google',
  META:'meta',AMZN:'amazon',TSLA:'tesla',AMD:'amd',NFLX:'netflix',V:'visa',
  '4307':'nri','7203':'toyota','6758':'sony','7974':'nintendo','9984':'softbank','7267':'honda','9983':'fastretail',
  VOO:'vanguard',VTI:'vanguard',VT:'vanguard',VYM:'vanguard',BND:'vanguard',
  IVV:'blackrock',ITOT:'blackrock',IXUS:'blackrock',IWM:'blackrock',AGG:'blackrock',EEM:'blackrock',
  SPY:'state-street'
 };
 const normalize=text=>String(text||'').normalize('NFKC').toUpperCase().replace(/[\s・-]/g,'');
 const institutions=[...groups.flatMap(([,items])=>items),['rakuten-point','楽天ペイ']]
  .flatMap(([id,name])=>id==='jre'?
   name.split('・').map(alias=>[normalize(alias),id]):[[normalize(name),id]])
  .sort(([a],[b])=>b.length-a.length);
 const companyNames=[
  [/AAPL|Apple|アップル/i,'apple'], [/Microsoft|マイクロソフト/i,'microsoft'],
  [/NVIDIA|エヌビディア/i,'nvidia'], [/Alphabet|Google|アルファベット/i,'google'],
  [/Meta Platforms|メタプラットフォーム/i,'meta'], [/Amazon|アマゾン/i,'amazon'],
  [/Tesla|テスラ/i,'tesla'], [/Netflix|ネットフリックス/i,'netflix'],
  [/Costco|コストコ/i,'costco'], [/トヨタ自動車|Toyota/i,'toyota'],
  [/野村総合研究所|\bNRI\b/i,'nri'], [/任天堂|Nintendo/i,'nintendo'],
  [/ソニーグループ|\bSony\b/i,'sony'], [/ソフトバンクグループ|SoftBank Group/i,'softbank'],
  [/本田技研|^ホンダ$|\bHonda\b/i,'honda'], [/ファーストリテイリング|Fast Retailing/i,'fastretail'],
  [/\bVisa\b|ビザ/i,'visa']
 ];
 function fundManager(name,symbol){
  if(symbol==='03311187'||/eMAXIS|MAXIS|三菱UFJアセット/i.test(name))return 'mufg';
  if(symbol==='89311239'||/iShares|iシェアーズ|ブラックロック/i.test(name))return 'blackrock';
  if(/iFree|ダイワ|大和アセット/i.test(name))return 'daiwa-am';
  if(/Tracers|アモーヴァ|日興アセット|インデックスファンドNASDAQ100/i.test(name))return 'amova';
  if(/たわらノーロード|アセットマネジメントOne/i.test(name))return 'asset-one';
  if(/^(SBI[・･\s]|ＳＢＩ[・･\s])|SBIアセット/i.test(name))return 'sbi-am';
  if(/^楽天[・･\s]|楽天投信|楽天プラス/i.test(name))return 'rakuten-am';
  if(/バンガード|Vanguard/i.test(name))return 'vanguard';
  if(/ステート・ストリート|State Street|SPDR/i.test(name))return 'state-street';
  if(/野村アセット|Funds-i|NEXT FUNDS/i.test(name))return 'nomura';
  return '';
 }
 function resolve(asset,fallbackSymbol='',automatic=false){
  if(!automatic&&asset.logoOverride&&canChoose(asset.logoOverride))return asset.logoOverride;
  const name=asset.name.normalize('NFKC');
  const symbol=String(asset.symbol||fallbackSymbol||name).trim().toUpperCase().replace(/\.T$/,'');
  const fund=asset.type==='投資信託'||/ETF|投資信託/i.test(asset.typeLabel||'');
  const security=AssetDomain.hasUnits(asset)||fund||asset.type==='持株会';
  const direct=security&&Object.hasOwn(companyCodes,symbol)?companyCodes[symbol]:'';
  const issuer=fund?fundManager(name,symbol):'';
  const company=!fund&&security?(companyNames.find(([pattern])=>pattern.test(name))?.[1]||fundManager(name,symbol)):'';
  const service=/V\s*ポイント|\bV\s+POINT\b/i.test(name)?'v-point':
   /楽天ポイント|楽天ペイ/.test(name)?'rakuten-point':'';
  const institution=normalize(asset.institution);
  if(institution===normalize(AssetChoices.cashInstitution)||institution==='手元の現金')return 'cash';
  const fallback=institutions.find(([label,id])=>institution.includes(label)&&exists(id))?.[1]||'';
  return [issuer,direct,company,service,fallback].find(exists)||'';
 }
 function image(id){
  if(Object.hasOwn(files,id))return {file:files[id]};
  const cell=sprite.cells[id];
  if(cell===undefined)return null;
  const x=cell%sprite.columns,y=Math.floor(cell/sprite.columns);
  return {size:`${sprite.columns*100}% ${sprite.rows*100}%`,
   position:`${sprite.columns===1?0:x/(sprite.columns-1)*100}% ${sprite.rows===1?0:y/(sprite.rows-1)*100}%`};
 }

 return {resolve,image,canChoose,groups:groups.map(([name,items])=>[name,items.filter(([id])=>exists(id))])};
})();
