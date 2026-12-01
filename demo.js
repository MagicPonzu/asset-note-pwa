'use strict';

globalThis.AssetDemo = (() => {
  // Closing values are fictional JPY balances, not market prices.
  const items = [
    ['bank','普通預金','三井住友銀行','預金','現金・預金',233000,null,null,'',0,0],
    ['voo','バンガード S&P 500 ETF','SBI証券','NISA','米国株・ETF',134000,120000,1.5,'VOO',0,1],
    ['googl','Alphabet','SBI証券','特定・一般','米国株・ETF',52000,46000,1.5,'GOOGL',3,2],
    ['aapl','Apple','SBI証券','NISA','米国株・ETF',70000,65000,2,'AAPL',0,3],
    ['meta','Meta Platforms','楽天証券','特定・一般','米国株・ETF',56000,53000,.6,'META',5,4],
    ['amzn','Amazon','楽天証券','NISA','米国株・ETF',58000,50000,1.8,'AMZN',1,5],
    ['msft','Microsoft','SBI証券','NISA','米国株・ETF',49000,48000,.7,'MSFT',0,6],
    ['nvda','NVIDIA','楽天証券','特定・一般','米国株・ETF',47000,42000,2,'NVDA',6,7],
    ['japan','トヨタ自動車','楽天証券','特定・一般','その他',69000,null,20,'7203.T',2,8],
    ['fund','eMAXIS Slim 全世界株式','SBI証券','NISA','投資信託',111000,98000,39500,'',0,9],
    ['dc','企業型DC 国内外バランス','日本生命','DC（企業型確定拠出年金）','その他',112000,100000,null,'',0,10],
    ['points','楽天ポイント','楽天ペイ','ポイント','ポイント',9000,null,null,'',0,11]
  ];
  const market = [0.86,0.90,0.85,0.93,0.96,0.92,0.97,1.03,0.99,1.02,0.98,1];
  const cash = [182000,199000,193000,221000,190000,207000,237000,216000,241000,231000,227000,233000];

  function create(now = new Date()) {
    const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(now);
    const [year,month] = day.split('-').map(Number);
    const dates = Array.from({length:12},(_,i)=>
      new Date(Date.UTC(year,month-12+i,1)).toISOString().slice(0,10));
    const data = AssetDomain.empty();
    for (const [id,name,institution,account,type,value,cost,quantity,symbol,start,phase] of items) {
      const asset = {
        id:'demo-'+id,name,institution,account,type,symbol,cost,quantity,startDate:dates[start],
        currency:type==='米国株・ETF'?'USD':'JPY',
        ...(id==='dc'?{typeLabel:'確定拠出年金'}:id==='japan'?{typeLabel:'国内株式'}:{}),
        bases:[]
      };
      for (let i=start;i<dates.length;i++) {
        const progress=(i-start)/Math.max(1,11-start);
        const units=id==='fund'||id==='dc' ? .48+.52*progress : 1;
        const movement=market[i]+Math.sin((i+phase)*1.9)*.024;
        const balance=i===11 ? value : id==='bank' ? cash[i] :
          id==='points' ? 3800+((i*1379)%5100) : Math.round(value*units*movement/100)*100;
        asset.bases.push({
          date:dates[i],value:balance,cost:cost===null?null:Math.round(cost*units),
          quantity:quantity===null?null:Number((quantity*units).toFixed(4)),
          enteredAt:dates[i]+'T10:00:00.000Z'
        });
      }
      data.assets.push(asset);
    }
    return data;
  }

  return {create};
})();
