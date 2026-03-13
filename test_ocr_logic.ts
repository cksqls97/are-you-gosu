const fs = require('fs');

const textLines = [
  "이름 피해량 초당 피해량 백어택 적중률 헤드어택 적중률 치명타 적중률 피해량 지분 쿨타임 비율",
  "5 | 소닉 임팩트 339.28억 1.02억 - - 75.00% 20.95% 68.15% nN",
  "포인트 익스클루션 281.50억 8,530.32만 - - 75.71% 17.37% 90.63%"
];

let words: any[] = [];
let y = 100;

textLines.forEach(line => {
  let x = 100;
  const parts = line.split(" ");
  parts.forEach(p => {
    words.push({
      text: p,
      bbox: { x0: x, y0: y, x1: x + p.length * 15, y1: y + 20 }
    });
    x += p.length * 15 + 20; 
  });
  y += 40; 
});

let rows: Array<Array<any>> = [];
words.forEach((w: any) => {
    let foundRow = false;
    for (const row of rows) {
      const rowY = row.reduce((sum, rw) => sum + (rw.bbox.y0 + rw.bbox.y1) / 2, 0) / row.length;
      if (Math.abs(rowY - (w.bbox.y0 + w.bbox.y1) / 2) < 30) { 
        row.push(w);
        foundRow = true;
        break;
      }
    }
    if (!foundRow) rows.push([w]);
});
rows.forEach(r => r.sort((a, b) => a.bbox.x0 - b.bbox.x0));

let headerY = -1;
let headerRowInfo: any = null;

for (const row of rows) {
  const rowText = row.map(w => w.text.replace(/\s+/g, '')).join("");
  const hasName = rowText.includes("이름") || rowText.includes("이롬") || rowText.includes("이듬");
  const hasDmg = rowText.includes("피해량") || rowText.includes("초당") || rowText.includes("재량");
  const hasShare = rowText.includes("지분") || rowText.includes("시분") || rowText.includes("비율");
  
  if (hasName && (hasDmg || hasShare)) {
    const getColX = (keywords: string[]) => {
        for (const w of row) {
          if (keywords.some(k => w.text.includes(k))) return (w.bbox.x0 + w.bbox.x1) / 2;
        }
        return -1;
    };
    
    headerRowInfo = {
      name: getColX(["이름", "이롬"]),
      dmg: getColX(["피해량", "초등"]), 
      dps: getColX(["초당"]),
      back: getColX(["백어택", "백", "어택"]),
      head: getColX(["헤드어택", "헤드"]),
      crit: getColX(["치명타", "치명", "적중귤"]),
      share: getColX(["지분", "시분", "비귤"]),
      cool: getColX(["비율", "쿨타임", "쿨", "쿨타임비율"]),
    };
    
    const dpsWords = row.filter(w => w.text.includes("초당") && w.bbox.x0 > headerRowInfo.name + 30);
    if (dpsWords.length > 0) headerRowInfo.dps = (dpsWords[0].bbox.x0 + dpsWords[0].bbox.x1) / 2;
    const dmgWords = row.filter(w => w.text.includes("피해량") && w.bbox.x0 > headerRowInfo.name + 30 && w.bbox.x0 < (headerRowInfo.dps > 0 ? headerRowInfo.dps : 9999));
    if (dmgWords.length > 0) headerRowInfo.dmg = (dmgWords[0].bbox.x0 + dmgWords[0].bbox.x1) / 2;

    headerY = row[0].bbox.y0;
    break;
  }
}

console.log("Header Info:", headerRowInfo);

const parsedData: Record<string, any> = {};

if (headerRowInfo) {
  for (const row of rows) {
      if (row[0].bbox.y0 <= headerY + 10) continue;

      let nameWords: string[] = [];
      let backStr = ""; let headStr = ""; let shareStr = ""; let coolStr = "";

      for (const w of row) {
        const xCenter = (w.bbox.x0 + w.bbox.x1) / 2;
        
        if (headerRowInfo.dmg > 0 && xCenter < headerRowInfo.dmg - 80) {
            nameWords.push(w.text);
        } else if (headerRowInfo.dmg === -1 && xCenter < (headerRowInfo.name > 0 ? headerRowInfo.name + 200 : 350)) {
            nameWords.push(w.text);
        } else {
            const cols = [
              { key: 'dmg', x: headerRowInfo.dmg },
              { key: 'dps', x: headerRowInfo.dps },
              { key: 'back', x: headerRowInfo.back },
              { key: 'head', x: headerRowInfo.head },
              { key: 'crit', x: headerRowInfo.crit },
              { key: 'share', x: headerRowInfo.share },
              { key: 'cool', x: headerRowInfo.cool },
            ].filter(c => c.x !== -1);
            
            if (cols.length > 0) {
              const closestCol = cols.reduce((prev, curr) => Math.abs(curr.x - xCenter) < Math.abs(prev.x - xCenter) ? curr : prev);
              const numMatch = w.text.match(/(\d+\.?\d*)/);
              if (numMatch) {
                  if (closestCol.key === 'back') backStr = numMatch[1];
                  if (closestCol.key === 'head') headStr = numMatch[1];
                  if (closestCol.key === 'share') shareStr = numMatch[1];
                  if (closestCol.key === 'cool') coolStr = numMatch[1];
              }
            }
        }
      }

      console.log("nameWords", nameWords, "shareStr", shareStr, "coolStr", coolStr);

      if (nameWords.length > 0) {
        let rawName = nameWords.join(" ")
            .replace(/[^가-힣a-zA-Z\s\-]/g, " ")
            .replace(/\s+/g, " ")
            .trim();
        
        const parts = rawName.split(" ");
        while (parts.length > 0) {
            if (/^[a-zA-Z]{1,3}$/.test(parts[0]) && parts[0].toUpperCase() !== "EX") {
              parts.shift();
            } else {
              break;
            }
        }
        rawName = parts.join(" ");

        if (rawName.length > 0 && (shareStr !== "" || coolStr !== "")) {
              const backMatch = backStr !== "" ? backStr.match(/(\d+\.?\d*)/) : null;
              const headMatch = headStr !== "" ? headStr.match(/(\d+\.?\d*)/) : null;
              const shareMatch = shareStr !== "" ? shareStr.match(/(\d+\.?\d*)/) : null;
              const coolMatch = coolStr !== "" ? coolStr.match(/(\d+\.?\d*)/) : null;

              let backHit = backMatch ? parseFloat(backMatch[1]) : 0;
              let headHit = headMatch ? parseFloat(headMatch[1]) : 0;
              
              parsedData[rawName] = {
                realShare: shareMatch ? parseFloat(shareMatch[1]) : 0,
                realCooldown: coolMatch ? parseFloat(coolMatch[1]) : 0,
                backHeadHitRate: backHit > 0 ? backHit : (headHit > 0 ? headHit : 0)
              };
        }
      }
  }
}
console.log("Parsed Data:", parsedData);
