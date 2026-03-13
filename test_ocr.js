// Test for multi-algorithm improvements to the OCR parser
function parseOcrLayout(rawText, isDummy) {
  if (!rawText || rawText.trim().length === 0) return {};
  const lines = rawText.split('\n');

  // 1. Find + tokenize header
  let headerLineIdx = -1, headerTokens = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if ((l.includes('이름') || l.includes('이롬')) && (l.includes('피해량') || l.includes('지분') || l.includes('비율'))) {
      const toks = l.split(/\s{2,}/).map(t => t.trim()).filter(Boolean);
      if (toks.length >= 4) { headerTokens = toks; headerLineIdx = i; break; }
    }
  }
  if (headerLineIdx === -1) { console.log('HEADER NOT FOUND'); return {}; }
  console.log('headerTokens:', headerTokens);

  const findHeaderCol = (keywords, startFrom = 0) => {
    for (let i = startFrom; i < headerTokens.length; i++) {
      if (keywords.some(k => headerTokens[i].includes(k))) return i;
    }
    return -1;
  };
  const backCol  = findHeaderCol(['백어택']);
  const headCol  = findHeaderCol(['헤드어택']);
  const shareCol = findHeaderCol(['지분', '시분']);
  const coolCol  = findHeaderCol(['쿨타임', '비율'], shareCol + 1);
  console.log(`Cols: back=${backCol} head=${headCol} share=${shareCol} cool=${coolCol}`);

  // Helper: count Korean chars in a string
  const koreanCount = s => (s.match(/[가-힣]/g) || []).length;

  const parsedData = {};

  for (let i = headerLineIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().length === 0) continue;

    let tokens = line.split(/\s{2,}/).map(t => t.trim()).filter(Boolean);
    if (tokens.length < 2) continue;

    // ─────────────────────────────────────────────
    // ALGORITHM 1: Trailing garbage removal
    // Pop tokens from the end that are non-numeric, non-%, non-Korean until
    // token count matches (or is ≤) the header token count.
    // ─────────────────────────────────────────────
    while (tokens.length > headerTokens.length) {
      const last = tokens[tokens.length - 1];
      if (/\d/.test(last) || last === '-') break; // real data → stop
      tokens.pop();
    }

    // ─────────────────────────────────────────────
    // ALGORITHM 2: Smart leading icon-noise stripping
    //   Strip leading tokens if:
    //   (a) Zero Korean characters (e.g., "Nb", "br)", "5 |")
    //   (b) Exactly 1 Korean char AND the NEXT token has 2+ Korean chars
    //       (single char = icon misread, e.g., "념" before "크림슨 브레이커")
    //   Never strip if doing so would leave < headerLen tokens.
    // ─────────────────────────────────────────────
    while (tokens.length > 1) {
      const first = tokens[0];
      const next  = tokens[1];
      if (/^EX\b/i.test(first)) break;           // "EX - XXX" is a real skill name start
      const kCount = koreanCount(first);
      if (kCount >= 2) break;                      // 2+ Korean chars → real name token
      if (kCount === 1 && koreanCount(next) >= 2) { // single Korean icon char before real name
        tokens.shift(); continue;
      }
      if (kCount === 0) { tokens.shift(); continue; } // pure non-Korean noise
      break;
    }

    if (tokens.length < Math.max(shareCol, coolCol) + 1) continue;

    // ─────────────────────────────────────────────
    // Name cleanup: strip inline leading ASCII noise from within the name token
    // (e.g., "5 소닉 임팩트" → "소닉 임팩트")
    // ─────────────────────────────────────────────
    let rawName = tokens[0].replace(/[^가-힣a-zA-Z\s\-]/g, ' ').replace(/\s+/g, ' ').trim();
    const np = rawName.split(' ');
    while (np.length > 0 && !/^[가-힣]/.test(np[0]) && !/^EX\b/i.test(np[0])) np.shift();
    rawName = np.join(' ').trim();
    if (rawName.length === 0) continue;

    const extractVal = tok => {
      if (!tok || tok === '-') return 0;
      const m = tok.match(/(\d[\d,]*\.?\d*)/);
      return m ? parseFloat(m[1].replace(/,/g, '')) : 0;
    };

    const shareVal = extractVal(tokens[shareCol]);
    const coolVal  = extractVal(tokens[coolCol]);

    // ─────────────────────────────────────────────
    // ALGORITHM 3: Back/Head hit-rate sanity check
    // Hit rates are percentages (0–100). If a value > 105 it's a damage number
    // that landed in that column due to misalignment → treat as 0 (not back/head).
    // ─────────────────────────────────────────────
    let backVal = backCol >= 0 ? extractVal(tokens[backCol]) : 0;
    let headVal = headCol >= 0 ? extractVal(tokens[headCol]) : 0;
    if (backVal > 105) backVal = 0;
    if (headVal > 105) headVal = 0;

    if (shareVal === 0 && coolVal === 0) continue;

    // ─────────────────────────────────────────────
    // ALGORITHM 4: Back/head directional attack detection
    // If EITHER back OR head has a valid hit rate → isBackHead = true.
    // ─────────────────────────────────────────────
    const hitRate = backVal > 0 ? backVal : headVal;

    console.log(`  [${rawName}] share=${shareVal} cool=${coolVal} back=${backVal} head=${headVal} hitRate=${hitRate}`);

    if (isDummy) {
      parsedData[rawName] = { dummyShare: shareVal, dummyCooldown: coolVal };
    } else {
      parsedData[rawName] = { realShare: shareVal, realCooldown: coolVal, backHeadHitRate: hitRate };
    }
  }
  return parsedData;
}

const ocrText = `이름                        피해량               초당 피해량            백어택 적중률          헤드어택 적중률          치명타 적중률            피해량 지분             쿨타임 비율

5 | 소닉 임팩트                  339.28억            1.02억              -                -              75.00%            20.95%           68.15%     nN
 포인트 익스클루션               281.50억           8,530.32만              -                  -               75.71%             17.37%            90.63%

이 레이저 블레이드                272.85억           8,268.41만             -                 -              92.50%             16.85%           55.02%

br)  He 어셈블리 빔                     188.78억              5,720.62만                  -                       -                   87.50%                 11.66%               72.26%

5  버스트 블로우                  183.54억           5,562.08만              -                  -               79.47%             11.33%            49.11%

Nb   EX - 제로 포인트                               77.13억                      2,337.50만                          -                                 -                            80.82%                         4.75%                       76.71%

» ag 스트라이크                 74.28%            2,250,988              -                  -               77.17%             4.58%            32.73%

념  크림슨 브레이커                  70.17억            2,126.41만               -                  -                83.52%              4.33%             69.65%

bi 엑셀리온 빔                    46.53억            1,410.26만              -                  -               81.81%              2.87%            41.77%

  프로젝트 타이탄                        33.469                 1,014.23만                   -                        -                        -                      2.06%                 20.19%

|  슬러그 A                      30.16억             913.98만               -                  -                83.07%              1.86%               -

& 성창해방                               10.59억                 320.97만                    -                        -                        -                      0.65%                    -

PAS  기본 공격                    5.75억            174.42만              -                -              88.88%             0.35%             -

§ =                                   4819                  146.038                    -                        -                     82.07%                   0.29%                    -           =`;

console.log('=== PARSING ===');
const result = parseOcrLayout(ocrText, false);
console.log('\n=== RESULT ===');
for (const [name, data] of Object.entries(result)) {
  console.log(`${name}: share=${data.realShare} cool=${data.realCooldown} hitRate=${data.backHeadHitRate}`);
}
