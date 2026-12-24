// 이 파일은 "심부름꾼"입니다.
// 화면(index.html)이 "삼성전자 숫자 줘"라고 하면, DART에 가서 받아다 정리해 줍니다.
// 인증키는 여기에 적지 않습니다. Vercel 설정의 DART_API_KEY에서 꺼내 씁니다.
const zlib = require('zlib');

const DART = 'https://opendart.fss.or.kr/api/';
const YEAR = '2025'; // 가져올 사업보고서 연도

// 우리 사이트에 있는 기업만 허락합니다. (남이 내 인증키를 마구 쓰지 못하게)
const ALLOWED = new Set('005930 000660 000990 080220 440110 067310 036540 131970 490470 046890 033640 399720 108320 042700 036930 058470 039030 403870 240810 319660 095340 281820 095610 014680 064760 357780 131290 005290 098460 084370 089030 140860 166090 101490 074600 009150 011070 007660 222800 353200 034220 178320 007810 204270 356860 001820 195870 090460 248070 213420 192650 066570 021240 009450 009240 284740 029530 003800 016800 005380 000270 012330 161390 018880 007340 437730 005850 204320 073240 011210 064960 002350 015750 003620 009900 373220 006400 003670 247540 011790 066970 020150 450080 078600 005070 082920 121600 361610 137400 336370 278280 051910 009830 002380 011780 011170 298020 120110 003240 093370 004000 298050 285130 002840 006650 456040 069260 161000 014830 015760 096770 010950 036460 052690 018670 112610 051600 475150 322000 071320 004690 017940 005090 010120 298040 267260 000500 062040 001440 103590 010170 336260 229640 060370 006340 033100 034020 277810 241560 267270 108490 454910 017800 058610 319400 083650 056190 090710 388720 019210 329180 009540 042660 010140 443060 082740 439260 071970 097230 017960 077970 100090 075580 033500 460930 012450 272210 047810 079550 064350 103140 099320 003570 189300 214430 484870 005490 010130 004020 001430 006110 023160 014620 000670 460860 002240 016380 104700 306200 028050 000720 047040 006360 375500 294870 300720 038500 009410 010780 035890 002990 344820 028260 047050 001120 001740 011810 011760 011200 086280 003490 028670 089860 020560 000120 089590 005880 272450 403550 003280 298690 002320 017670 030200 032640 218410 032500 050890 138080 018260 307950 064400 053800 022100 030190 093320 052400 079940 263860 060250 042000 030520 124500 236200 136540 294570 064260 035420 035720 259960 036570 251270 181710 263750 462870 192080 293490 112040 225570 067160 069080 095660 078340 352820 041510 030000 035900 035760 253450 122870 079160 214320 376300 207940 068270 196170 326030 310210 028300 302440 298380 226950 145020 141080 214450 087010 347850 237690 214370 086900 128940 000100 000250 009420 068760 006280 195940 069620 185750 003850 001060 317450 019170 249420 003000 170900 009290 214150 328130 096530 458870 491000 137310 041830 145720 099190 336570 033780 003230 271560 097950 026960 004370 006040 280360 007310 000080 005300 005180 453340 001680 145990 005610 017810 278470 090430 192820 051900 161890 257720 483650 241710 251970 018290 092730 111770 383220 081660 093050 020000 194370 031430 105630 004170 282330 023530 139480 007070 069960 008770 452260 035250 034230 032350 006730 499790 039130 114090 025980'.split(' '));

// 찾을 숫자 이름표: [표 종류, 표준 이름, 한글 이름]
const ITEMS = {
  rev: ['IS', ['Revenue'], ['매출액', '수익(매출액)', '매출', '영업수익', '매출액(영업수익)', '영업수익(매출액)']],
  gp: ['IS', ['GrossProfit'], ['매출총이익', '매출총이익(손실)']],
  op: ['IS', ['OperatingIncomeLoss', 'ProfitLossFromOperatingActivities'], ['영업이익', '영업이익(손실)', '영업손실', '영업손익']],
  ni: ['IS', ['ProfitLoss'], ['당기순이익', '당기순이익(손실)', '당기순손실', '당기순손익', '연결당기순이익', '연결당기순이익(손실)']],
  ocf: ['CF', ['CashFlowsFromUsedInOperatingActivities'], ['영업활동현금흐름', '영업활동으로인한현금흐름', '영업활동순현금흐름']],
  capex: ['CF', ['PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities'], ['유형자산의취득', '유형자산의증가', '유형자산취득']],
  ca: ['BS', ['CurrentAssets'], ['유동자산']],
  cl: ['BS', ['CurrentLiabilities'], ['유동부채']],
  li: ['BS', ['Liabilities'], ['부채총계']],
  eq: ['BS', ['Equity'], ['자본총계']],
};
const TABLE = { IS: ['IS', 'CIS'], CF: ['CF'], BS: ['BS'] };

function toMillion(text) {
  const s = String(text == null ? '' : text).replace(/[,\s]/g, '');
  if (!/^(-?\d+(\.\d+)?|\(\d+(\.\d+)?\))$/.test(s)) return null;
  const n = s[0] === '(' ? -Number(s.slice(1, -1)) : Number(s);
  return Math.round(n / 1e6);
}

function pick(rows, key) {
  const [table, ids, names] = ITEMS[key];
  const inTable = TABLE[table].flatMap((t) => rows.filter((r) => r.sj_div === t));
  const id = (r) => String(r.account_id || '').replace(/^(ifrs-full|ifrs|dart)_/, '');
  // "Ⅰ. 매출액 (주석 5)" 같은 이름에서 앞 번호, 빈칸, 주석 표시를 뗍니다.
  const name = (r) => String(r.account_nm || '').replace(/\s/g, '').replace(/^[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩIVX\d]+\./, '').replace(/\(주석?[\d,]*\)$/, '');
  const row = inTable.find((r) => ids.includes(id(r)) && toMillion(r.thstrm_amount) != null)
    || inTable.find((r) => names.includes(name(r)) && toMillion(r.thstrm_amount) != null)
    // 설비투자는 회사마다 이름이 달라서 '유형자산...취득'이면 찾아 줍니다.
    || (key === 'capex' ? inTable.find((r) => /^유형자산.*(취득|증가|매입)/.test(name(r)) && toMillion(r.thstrm_amount) != null) : undefined);
  if (!row) return [null, null, null];
  return [row.bfefrmtrm_amount, row.frmtrm_amount, row.thstrm_amount].map(toMillion);
}

function tidy(rows) {
  const v = {};
  for (const key of Object.keys(ITEMS)) v[key] = pick(rows, key);
  const minus = (n) => (n == null ? null : -Math.abs(n));
  // 화면이 쓰는 순서: 매출, 매출총이익, 영업이익, 순이익, 순현금(없음), 영업현금흐름, 설비투자
  const y = [0, 1, 2].map((i) => [v.rev[i], v.gp[i], v.op[i], v.ni[i], null, v.ocf[i], minus(v.capex[i])]);
  return { y, b: [v.ca[2], v.cl[2], v.li[2], v.eq[2]] };
}

// DART가 주는 압축파일(zip)에서 첫 번째 파일을 꺼냅니다.
function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) return null;
  const c = buf.readUInt32LE(e + 16);
  const method = buf.readUInt16LE(c + 10), size = buf.readUInt32LE(c + 20), at = buf.readUInt32LE(c + 42);
  const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
  const data = buf.subarray(start, start + size);
  return (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8');
}

class DartError extends Error {}
const HELP = {
  '010': 'DART에 등록되지 않은 인증키입니다. Vercel에 넣은 키를 다시 확인해 주세요.',
  '011': '사용할 수 없는 인증키입니다. OpenDART에서 키 상태를 확인해 주세요.',
  '012': 'DART가 이 접속 위치(IP)를 허용하지 않습니다.',
  '020': '오늘 쓸 수 있는 DART 요청 횟수를 넘었습니다. 내일 다시 해 주세요.',
  '800': 'DART가 점검 중입니다. 잠시 뒤 다시 해 주세요.',
  '901': '인증키의 사용 기간이 끝났습니다. OpenDART에서 확인해 주세요.',
};
const fail = (status) => new DartError(HELP[status] || `DART가 숫자를 주지 않았습니다. (번호 ${status})`);

async function ask(path, params) {
  const q = new URLSearchParams({ crtfc_key: process.env.DART_API_KEY.trim(), ...params });
  let r;
  try { r = await fetch(DART + path + '?' + q, { signal: AbortSignal.timeout(25000) }); }
  catch (e) { throw new DartError('DART에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.'); }
  if (!r.ok) throw new DartError(`DART에 연결하지 못했습니다. (응답 ${r.status})`);
  return r;
}

// DART는 회사마다 8자리 고유번호를 씁니다. 주식 종목코드와 짝을 맞춘 표를 한 번만 받아 둡니다.
let book = null;
function corpBook() {
  if (!book) book = (async () => {
    const buf = Buffer.from(await (await ask('corpCode.xml', {})).arrayBuffer());
    const xml = unzip(buf);
    if (!xml) throw fail((buf.toString('utf8').match(/<status>(\d+)/) || [])[1] || '알 수 없음');
    const m = {};
    for (const [, x] of xml.matchAll(/<list>([\s\S]*?)<\/list>/g)) {
      const s = (x.match(/<stock_code>\s*([0-9A-Z]{6})\s*</) || [])[1];
      if (s && ALLOWED.has(s)) m[s] = x.match(/<corp_code>\s*(\d{8})\s*</)[1];
    }
    return m;
  })().catch((e) => { book = null; throw e; });
  return book;
}

module.exports = async (req, res) => {
  const { code, ping } = req.query;
  const ready = Boolean((process.env.DART_API_KEY || '').trim());
  res.setHeader('Cache-Control', 'no-store');
  if (ping) return res.status(200).json({ ready });
  if (!ready) return res.status(503).json({ error: 'Vercel에 DART_API_KEY가 아직 없습니다.' });
  if (!ALLOWED.has(code)) return res.status(400).json({ error: '이 사이트에 없는 기업입니다.' });
  try {
    const corp = (await corpBook())[code];
    if (!corp) throw new DartError('DART에서 이 기업을 찾지 못했습니다.');
    // CFS = 연결재무제표(자회사 포함), OFS = 별도재무제표(회사 혼자)
    for (const kind of ['CFS', 'OFS']) {
      const j = await (await ask('fnlttSinglAcntAll.json', { corp_code: corp, bsns_year: YEAR, reprt_code: '11011', fs_div: kind })).json();
      if (j.status === '013') continue; // 013 = 자료 없음
      if (j.status !== '000') throw fail(j.status);
      const no = String((j.list[0] || {}).rcept_no || '');
      // 한 번 받은 숫자는 하루 동안 기억해서 DART에 덜 물어봅니다.
      res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
      return res.status(200).json({ ...tidy(j.list), kind, no: /^\d{14}$/.test(no) ? no : '' });
    }
    throw new DartError(`${YEAR}년 사업보고서 숫자가 DART에 없습니다.`);
  } catch (e) {
    console.error(e instanceof DartError ? e.message : e);
    return res.status(502).json({ error: e instanceof DartError ? e.message : '숫자를 정리하다 문제가 생겼습니다.' });
  }
};
