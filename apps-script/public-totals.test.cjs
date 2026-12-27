// Local fixtures only: no live requests, sheet writes or email.
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
function entry(id, name, paid, email = '') {
 const row = Array(26).fill('');
 row[0]=id;row[2]=name;row[4]=email;row[12]='入金確認済';row[13]=paid;row[14]=0;
 return row;
}
const donors=Array.from({length:27},(_,i)=>entry('D'+i,i<25?'支援者'+(i+1):i===25?'株式会社 テストA':'テストB',i===0?208000:1000,i<4?'代理@example.invalid':'d'+i+'@example.invalid'));
const sponsors=[entry('UNIFORM-SPONSOR-001','株式会社テストA',30000),entry('UNIFORM-SPONSOR-002','テストB',30000),entry('UNIFORM-SPONSOR-003','テストC',40000),entry('UNIFORM-SPONSOR-004','未入金企業',0)];
sponsors[3][12]='未入金';
const rows=[...donors,...sponsors];
const soba=[10,10,4,3,10].map((quantity,i)=>[i+1,'そば購入者'+(i+1)+'さん','',quantity,'入金完了','','','',1500,quantity*1500]);
soba.push([6,'送料込み購入者','',1,'未確認','','','',2000,2000]);
soba.push(['送料合計','','',100,'入金完了','','','',600,1800]);
const headers={B10:'お名前・販売先',D10:'数量（袋）',E10:'入金状況',J10:'販売額（円）'};
let sobaExists=true, writes=0, mails=0;
const donationSheet={getRange(a,b,h,w){
 if(typeof a==='string')return{getValue:()=>({A1:'受付番号',W1:'公開本文（自動）',X1:'送信リクエストID（内部）',Y1:'氏名掲載同意（SNS・横断幕等）',Z1:'掲載名'})[a]};
 return{getValues:()=>rows.slice(a-2,a-2+h).map(row=>row.slice(b-1,b-1+w)),setValues(){writes++;throw Error('No writes expected');}};
}};
const sobaSheet={getLastRow:()=>10+soba.length,getRange(a,b,h,w){
 if(typeof a==='string')return{getValue:()=>headers[a]};
 assert.equal(a,11);assert.equal(b,1);assert.equal(w,10);
 return{getValues:()=>soba.slice(0,h)};
}};
const context=vm.createContext({SpreadsheetApp:{openById:()=>({getSheetByName:name=>name==='申込一覧'?donationSheet:name==='沖縄そば販売管理'&&sobaExists?sobaSheet:null})},ContentService:{MimeType:{JSON:'json'},createTextOutput:value=>({setMimeType:()=>JSON.parse(value)})},MailApp:{sendEmail(){mails++;throw Error('No email expected');}}});
vm.runInContext(readFileSync(__dirname+'/Code.gs','utf8'),context);
let result=context.doGet();
assert.equal(result.ok,true);assert.equal(result.totalsVersion,2);
assert.equal(result.amount,389500);assert.equal(result.supporters,33);
assert.deepEqual(result.messages,[]);
const publicData=JSON.stringify(result);
for(const value of ['株式会社テストA','そば購入者','代理@example.invalid','UNIFORM-SPONSOR-001'])assert.ok(!publicData.includes(value));
assert.equal(context.aggregate_([entry('a','別人A',1000,'same@example.invalid'),entry('b','別人B',1000,'same@example.invalid')]).supporters,2,'a shared proxy email must not collapse distinct names');
assert.equal(context.aggregate_([entry('a','山城　太郎',1000),entry('b','山城 太郎',1000)],[[1,'山城太郎さん','',1,'入金完了','','','',1500,1500]]).supporters,1,'spaces and the trailing honorific must not double count');
assert.equal(context.aggregate_([entry('a','',1000,'SAME@example.invalid'),entry('b','',1000,'same@example.invalid')]).supporters,1,'nameless legacy entries retain the email fallback');
soba[5][4]='入金完了';result=context.doGet();
assert.equal(result.amount,391500,'use the individual 2,000-yen shipping-inclusive price');assert.equal(result.supporters,34);
soba[5][4]='未確認';donors[0][14]=donors[0][13];result=context.doGet();
assert.equal(result.amount,181500);assert.equal(result.supporters,32,'fully refunded support is excluded');
donors[0][14]=0;headers.J10='wrong';assert.equal(context.doGet().ok,false,'do not read the wrong source column');headers.J10='販売額（円）';
sobaExists=false;result=context.doGet();assert.equal(result.amount,334000);assert.equal(result.supporters,28);
assert.equal(writes,0);assert.equal(mails,0);
console.log('PASS: combined 389,500-yen total / 33 supporters, proxy emails, cross-category deduplication, paid-only soba, shipping-inclusive price, refunds, schema checks and privacy');
