import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { UploadCloud, X, Loader2, Image as ImageIcon, CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import Tesseract from 'tesseract.js';

export function OcrUploader({ onParseComplete }: { onParseComplete?: (data: any) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressText, setProgressText] = useState("");
  
  const [dummyImage, setDummyImage] = useState<File | null>(null);
  const [realImage, setRealImage] = useState<File | null>(null);

  // --- Debug Mode State ---
  const [isDebugMode, setIsDebugMode] = useState(false);
  const [debugDummyImg, setDebugDummyImg] = useState<string>("");
  const [debugRealImg, setDebugRealImg] = useState<string>("");
  const [debugDummyText, setDebugDummyText] = useState<string>("");
  const [debugRealText, setDebugRealText] = useState<string>("");

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const dummyInputRef = useRef<HTMLInputElement>(null);
  const realInputRef = useRef<HTMLInputElement>(null);

  // Ctrl+V 붙여넣기 이벤트 리스너 추가
  useEffect(() => {
    if (!isOpen) return;

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            // 순차적으로 빈 곳에 할당. 둘 다 찼으면 경고.
            if (!dummyImage) {
              setDummyImage(file);
            } else if (!realImage) {
              setRealImage(file);
            } else {
              alert("이미 두 장의 이미지가 모두 등록되어 있습니다.");
            }
          }
          break; // 클립보드에 이미지가 여러 개일 수 있으나 첫 번째만 처리
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('paste', handlePaste);
    };
  }, [isOpen, dummyImage, realImage]);

  // 전처리: Tesseract.js 정확도를 높이기 위해 흑백/고대비 모드로 변환
  const preprocessImage = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d')!;
          
          ctx.drawImage(img, 0, 0);
          
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const data = imgData.data;
          
          // 1. Auto-Crop: 전투 분석기 창 찾기 (어두운 사각형 창)
          const isDarkBackground = (x: number, y: number) => {
             if (x < 0 || x >= canvas.width || y < 0 || y >= canvas.height) return false;
             const idx = (y * canvas.width + x) * 4;
             const r = data[idx]; const g = data[idx+1]; const b = data[idx+2];
             return r < 55 && g < 55 && b < 65; 
          };

          const cx = Math.floor(canvas.width / 2);
          const cy = Math.floor(canvas.height / 2);
          const TOLERANCE = 150; // 긴 파란색 바나 스크롤바를 뚫고 지나가도록 넉넉한 톨러런스 부여

          const getBoundX = (startY: number, dir: 1 | -1) => {
              let failCount = 0; let x = cx;
              while (x > 0 && x < canvas.width) {
                  if (!isDarkBackground(x, startY)) failCount++; else failCount = 0;
                  if (failCount > TOLERANCE) return x - (TOLERANCE * dir);
                  x += dir;
              }
              return dir === 1 ? canvas.width : 0;
          };

          const getBoundY = (startX: number, dir: 1 | -1) => {
              let failCount = 0; let y = cy;
              while (y > 0 && y < canvas.height) {
                  if (!isDarkBackground(startX, y)) failCount++; else failCount = 0;
                  if (failCount > TOLERANCE) return y - (TOLERANCE * dir);
                  y += dir;
              }
              return dir === 1 ? canvas.height : 0;
          };

          // Y축으로 5군데를 스캔하여 가장 넓은 바운딩 박스를 채택 (파란색 바 등에 막히는 현상 방지)
          const minX = Math.max(0, Math.min(getBoundX(cy, -1), getBoundX(cy-150, -1), getBoundX(cy+150, -1), getBoundX(cy-300, -1), getBoundX(cy+300, -1)));
          const maxX = Math.min(canvas.width, Math.max(getBoundX(cy, 1), getBoundX(cy-150, 1), getBoundX(cy+150, 1), getBoundX(cy-300, 1), getBoundX(cy+300, 1)));
          
          // X축으로 5군데 스캔
          const minY = Math.max(0, Math.min(getBoundY(cx, -1), getBoundY(cx-200, -1), getBoundY(cx+200, -1), getBoundY(cx-400, -1), getBoundY(cx+400, -1)));
          const maxY = Math.min(canvas.height, Math.max(getBoundY(cx, 1), getBoundY(cx-200, 1), getBoundY(cx+200, 1), getBoundY(cx-400, 1), getBoundY(cx+400, 1)));

          // Crop Width & Height (만약 인식 실패시 너무 작아질수 있으므로 안전장치)
          const cWidth = (maxX - minX > 500) ? maxX - minX : canvas.width;
          const cHeight = (maxY - minY > 300) ? maxY - minY : canvas.height;
          const sx = (maxX - minX > 500) ? minX : 0;
          const sy = (maxY - minY > 300) ? minY : 0;

          // ── IMPROVEMENT 1: 2x upscale before OCR ────────────────────────────
          // Tesseract accuracy improves dramatically with larger text pixels.
          const SCALE = 2;
          const scaledCanvas = document.createElement('canvas');
          scaledCanvas.width  = cWidth  * SCALE;
          scaledCanvas.height = cHeight * SCALE;
          const scaleCtx = scaledCanvas.getContext('2d')!;
          scaleCtx.imageSmoothingEnabled = true;
          scaleCtx.imageSmoothingQuality = 'high';
          scaleCtx.drawImage(canvas, sx, sy, cWidth, cHeight, 0, 0, scaledCanvas.width, scaledCanvas.height);

          // ── IMPROVEMENT 2: Sharpening convolution (Unsharp Mask) ─────────────
          // Sharpens Korean glyph edges so Tesseract can distinguish similar
          // shapes (e.g. "샷" vs "A"). Applied after scaling.
          const sharpData = scaleCtx.getImageData(0, 0, scaledCanvas.width, scaledCanvas.height);
          const sd = sharpData.data;
          const w2 = scaledCanvas.width, h2 = scaledCanvas.height;
          const sharpOut = new Uint8ClampedArray(sd);
          // 3x3 sharpening kernel: center=5, cardinal=-1
          for (let y = 1; y < h2 - 1; y++) {
            for (let x = 1; x < w2 - 1; x++) {
              for (let c = 0; c < 3; c++) {
                const i  = (y * w2 + x) * 4 + c;
                const tl = ((y-1)*w2+(x-1))*4+c; const t = ((y-1)*w2+x)*4+c; const tr = ((y-1)*w2+(x+1))*4+c;
                const l  = (y*w2+(x-1))*4+c;                                   const r  = (y*w2+(x+1))*4+c;
                const bl = ((y+1)*w2+(x-1))*4+c; const b = ((y+1)*w2+x)*4+c; const br = ((y+1)*w2+(x+1))*4+c;
                // Laplacian sharpening
                const v = 5*sd[i] - sd[t] - sd[b] - sd[l] - sd[r];
                sharpOut[i] = Math.max(0, Math.min(255, v));
              }
            }
          }
          scaleCtx.putImageData(new ImageData(sharpOut, w2, h2), 0, 0);

          // ── IMPROVEMENT 3: Grayscale + tuned binarization ────────────────────
          const finalData = scaleCtx.getImageData(0, 0, w2, h2);
          const fd = finalData.data;
          for (let i = 0; i < fd.length; i += 4) {
            const avg = (fd[i] + fd[i+1] + fd[i+2]) / 3;
            const color = avg > 130 ? 255 : 0;   // raised threshold (110→130): faint gray → black
            fd[i] = color; fd[i+1] = color; fd[i+2] = color;
          }
          scaleCtx.putImageData(finalData, 0, 0);

          // Invert: white background, black text (Tesseract prefers this)
          scaleCtx.globalCompositeOperation = 'difference';
          scaleCtx.fillStyle = 'white';
          scaleCtx.fillRect(0, 0, w2, h2);

          resolve(scaledCanvas.toDataURL('image/png'));
        };
        img.src = e.target?.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  // Multi-algorithm token-based parser (validated in Node.js)
  const parseOcrLayout = (rawText: string, isDummy: boolean) => {
    if (!rawText || rawText.trim().length === 0) return {};
    const lines = rawText.split('\n');

    // 1. Find + tokenize header (split on 2+ spaces)
    let headerLineIdx = -1;
    let headerTokens: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if ((l.includes('이름') || l.includes('이롬')) && (l.includes('피해량') || l.includes('지분') || l.includes('비율'))) {
        const toks = l.split(/\s{2,}/).map(t => t.trim()).filter(Boolean);
        if (toks.length >= 4) { headerTokens = toks; headerLineIdx = i; break; }
      }
    }
    if (headerLineIdx === -1) return {};

    const findHeaderCol = (keywords: string[], startFrom = 0) => {
      for (let i = startFrom; i < headerTokens.length; i++) {
        if (keywords.some(k => headerTokens[i].includes(k))) return i;
      }
      return -1;
    };
    const backCol  = findHeaderCol(['백어택']);
    const headCol  = findHeaderCol(['헤드어택']);
    const shareCol = findHeaderCol(['지분', '시분']);
    const coolCol  = findHeaderCol(['쿨타임', '비율'], shareCol + 1);
    if (shareCol === -1 && coolCol === -1) return {};

    // Helper: count Korean chars in a string
    const koreanCount = (s: string) => (s.match(/[가-힣]/g) || []).length;

    const parsedData: Record<string, any> = {};

    for (let i = headerLineIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim().length === 0) continue;

      let tokens = line.split(/\s{2,}/).map(t => t.trim()).filter(Boolean);
      if (tokens.length < 2) continue;

      // ── ALGORITHM 1: Trailing garbage removal ─────────────────────────────
      // Pop non-data tokens from the end until count ≤ headerLen
      while (tokens.length > headerTokens.length) {
        const last = tokens[tokens.length - 1];
        if (/\d/.test(last) || last === '-') break;
        tokens.pop();
      }

      // ── ALGORITHM 2: Smart leading icon-noise stripping ────────────────────
      // Strip if: (a) no Korean at all, OR
      //           (b) exactly 1 Korean char AND the next token has 2+ Korean chars
      //               (icon mislabels like "념" before "크림슨 브레이커")
      // Never strip EX (it's part of skill names like "EX - 제로 포인트")
      while (tokens.length > 1) {
        const first = tokens[0];
        const next  = tokens[1];
        if (/^EX\b/i.test(first)) break;                            // real EX skill
        const kFirst = koreanCount(first);
        if (kFirst >= 2) break;                                      // 2+ Korean = real name
        if (kFirst === 1 && koreanCount(next) >= 2) { tokens.shift(); continue; } // single-char icon noise
        if (kFirst === 0)                            { tokens.shift(); continue; } // pure ASCII noise
        break;
      }

      if (tokens.length < Math.max(shareCol, coolCol) + 1) continue;

      // ── Name cleanup: strip inline prefix noise within the name token ──────
      // e.g., "5 소닉 임팩트" → "소닉 임팩트"  |  "이 레이저 블레이드" → "레이저 블레이드"
      // "이" here is the Korean numeral for 2nd rank displayed by the combat meter icon.
      let rawName = tokens[0].replace(/[^가-힣a-zA-Z\s\-]/g, ' ').replace(/\s+/g, ' ').trim();
      const np = rawName.split(' ');
      while (np.length > 1) {  // Only strip when there are more words after
        const p = np[0];
        if (/^EX\b/i.test(p)) break;            // "EX" is a real skill name prefix
        if (!/^[가-힣]/.test(p)) { np.shift(); continue; } // non-Korean prefix → strip
        // Single Korean syllable at start (rank labels like "이", "삼", "사") → strip
        if (p.length === 1) { np.shift(); continue; }
        break;                                   // 2+ syllables = real name start
      }
      // ── Strip trailing lone ASCII letters OCR-mistakenly appended to Korean names ─────
      // "슬러그 A" → "슬러그"  (OCR reads "샷" as "A" due to font similarity)
      // Only strip if: trailing word is 1–2 uppercase letters AND the rest of the name has Korean.
      // Exception: keep as-is if the name is ONLY ASCII (e.g., EX - XXX)
      const hasKorean = (s: string) => /[가-힣]/.test(s);
      while (np.length > 1 && /^[A-Z]{1,2}$/.test(np[np.length - 1]) && hasKorean(np.slice(0, -1).join(' '))) {
        np.pop();
      }
      rawName = np.join(' ').trim();
      if (rawName.length === 0) continue;

      const extractVal = (tok: string | undefined) => {
        if (!tok || tok === '-') return 0;
        const m = tok.match(/(\d[\d,]*\.?\d*)/);
        return m ? parseFloat(m[1].replace(/,/g, '')) : 0;
      };

      const shareVal = extractVal(tokens[shareCol]);
      const coolVal  = extractVal(tokens[coolCol]);

      // ── ALGORITHM 3: Back/Head hit-rate sanity check ──────────────────────
      // Hit rates must be 0–100%. Values > 105 are damage numbers that
      // drifted into this column due to a misaligned row → discard.
      let backVal = backCol >= 0 ? extractVal(tokens[backCol]) : 0;
      let headVal = headCol >= 0 ? extractVal(tokens[headCol]) : 0;
      if (backVal > 105) backVal = 0;
      if (headVal > 105) headVal = 0;

      if (shareVal === 0 && coolVal === 0) continue;

      // ── ALGORITHM 4: Directional attack auto-detection ────────────────────
      // If EITHER back OR head column has a valid non-zero hit rate → skill is directional.
      const hitRate = backVal > 0 ? backVal : headVal;

      if (isDummy) {
        parsedData[rawName] = { dummyShare: shareVal, dummyCooldown: coolVal };
      } else {
        parsedData[rawName] = { realShare: shareVal, realCooldown: coolVal, backHeadHitRate: hitRate };
      }
    }

    return parsedData;
  };


  // ── Fuzzy name matching helpers ──────────────────────────────────────────
  // Normalise skill name for comparison: remove spaces, lowercase
  const normalizeKey = (s: string) => s.replace(/\s+/g, '').toLowerCase();

  // Levenshtein edit distance (operates on normalised strings)
  const levenshtein = (a: string, b: string): number => {
    const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = dp[j];
        dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
        prev = tmp;
      }
    }
    return dp[b.length];
  };

  // Find the best matching existing key for a skill name.
  // Returns the matched key, or null if no close match found.
  const findFuzzyKey = (name: string, existingKeys: string[]): string | null => {
    const norm = normalizeKey(name);
    let bestKey: string | null = null;
    let bestDist = Infinity;
    for (const key of existingKeys) {
      const normKey = normalizeKey(key);
      if (normKey === norm) return key;                         // exact normalised match
      const dist = levenshtein(norm, normKey);
      const threshold = Math.max(1, Math.floor(Math.min(norm.length, normKey.length) * 0.2)); // ≤20% tolerance
      if (dist <= threshold && dist <= 3 && dist < bestDist) {
        bestDist = dist;
        bestKey = key;
      }
    }
    return bestKey;
  };

  const handleStartOCR = async () => {
    if (!dummyImage && !realImage) {
      alert("최소 하나의 분석할 이미지를 등록해주세요.");
      return;
    }

    setIsProcessing(true);
    let finalMergedData: Record<string, any> = {};

    try {
      // 초기화
      setDebugDummyImg(""); setDebugRealImg("");
      setDebugDummyText(""); setDebugRealText("");

      if (dummyImage) {
        setProgressText("허수아비 지표 이미지 전처리 중...");
        const dImgSrc = await preprocessImage(dummyImage);
        setDebugDummyImg(dImgSrc);
        
        setProgressText("허수아비 데이터 OCR 분석 중...");
        const result = await Tesseract.recognize(dImgSrc, 'kor+eng', {
           logger: (m: any) => console.log(m),
           // PSM 6: treat image as a single uniform block of text (matches table layout)
           // OEM 1: LSTM only - more accurate than legacy+LSTM combined for Korean
           tessedit_pageseg_mode: '6',
           tessedit_ocr_engine_mode: '1',
        } as any);
        setDebugDummyText(result.data.text);
        const parsedDummy = parseOcrLayout(result.data.text, true);

        // ── Word-level confidence annotation ───────────────────────────────────
        // Build word → min confidence map from Tesseract's word data
        const confMap = new Map<string, number>();
        ((result.data as any).words || []).forEach((w: any) => {
          const key = (w.text || '').trim();
          if (key && (confMap.get(key) === undefined || w.confidence < confMap.get(key)!)) {
            confMap.set(key, Math.round(w.confidence));
          }
        });
        Object.keys(parsedDummy).forEach(name => {
          const confs = name.split(/\s+/).map(w => confMap.get(w) ?? 60);
          (parsedDummy as any)[name].nameConfidence = Math.min(...confs);
        });

        finalMergedData = { ...finalMergedData, ...(parsedDummy as any) };
      }

      if (realImage) {
        setProgressText("실전 지표 이미지 전처리 중...");
        const rImgSrc = await preprocessImage(realImage);
        setDebugRealImg(rImgSrc);

        setProgressText("실전 데이터 OCR 분석 중...");
        const result = await Tesseract.recognize(rImgSrc, 'kor+eng', {
           logger: (m: any) => console.log(m),
           tessedit_pageseg_mode: '6',
           tessedit_ocr_engine_mode: '1',
        } as any);
        setDebugRealText(result.data.text);
        const parsedReal = parseOcrLayout(result.data.text, false);

        // ── Word-level confidence annotation (real image) ──────────────────────
        const confMapR = new Map<string, number>();
        ((result.data as any).words || []).forEach((w: any) => {
          const key = (w.text || '').trim();
          if (key && (confMapR.get(key) === undefined || w.confidence < confMapR.get(key)!)) {
            confMapR.set(key, Math.round(w.confidence));
          }
        });
        Object.keys(parsedReal).forEach(name => {
          const confs = name.split(/\s+/).map(w => confMapR.get(w) ?? 60);
          (parsedReal as any)[name].nameConfidence = Math.min(...confs);
        });

        // ── Fuzzy merge: real → dummy ─────────────────────────────────────────
        // Same skill may have been read with slightly different names in each
        // image due to OCR noise. findFuzzyKey matches by normalised name or
        // Levenshtein distance so they merge into the same row.
        for (const [skillName, data] of Object.entries(parsedReal)) {
          const matchKey = findFuzzyKey(skillName, Object.keys(finalMergedData));
          if (matchKey) {
            // Prefer whichever name had higher OCR confidence as the canonical key
            const existingConf = finalMergedData[matchKey].nameConfidence ?? 0;
            const newConf      = (data as any).nameConfidence ?? 0;
            const canonicalKey = newConf > existingConf ? skillName : matchKey;
            const merged = {
              ...finalMergedData[matchKey],
              ...data,
              nameConfidence: Math.min(existingConf, newConf),
            };
            if (canonicalKey !== matchKey) {
              delete finalMergedData[matchKey];
            }
            finalMergedData[canonicalKey] = merged;
          } else {
            finalMergedData[skillName] = { ...data };
          }
        }
      }

      setProgressText("데이터 병합 및 적용 중...");
      
      console.log("OCR 최종 추출결과:", finalMergedData);

      if (onParseComplete) {
        // 객체 맵을 배열로 변환
        const outputArray = Object.keys(finalMergedData).map(name => ({
           id: Date.now().toString() + Math.random().toString(36).substring(2, 9),
           name: name,
           ...finalMergedData[name]
        }));
        onParseComplete(outputArray);
      }
      
      setIsOpen(false);
    } catch (error) {
      console.error(error);
      alert("OCR 분석 중 오류가 발생했습니다. 개발자도구를 확인해주세요.");
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // Hydration fix for Portal
  if (!mounted) return (
    <button 
      className="flex items-center space-x-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-sm font-medium transition-colors border border-slate-700 disabled:opacity-50"
      disabled
    >
      <UploadCloud className="w-4 h-4" />
      <span>OCR 미터기 업로드</span>
    </button>
  );

  return (
    <>
      <button 
        onClick={() => setIsOpen(true)}
        className="flex items-center space-x-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-sm font-medium transition-colors border border-slate-700"
      >
        <UploadCloud className="w-4 h-4" />
        <span>OCR 미터기 업로드</span>
      </button>

      {createPortal(
        <AnimatePresence>
          {isOpen && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-6 shadow-2xl overflow-y-auto max-h-[90vh]"
              >
                <div className="flex justify-between items-center border-b border-slate-800 pb-4 mb-4">
                  <div className="flex items-center space-x-3">
                    <h3 className="text-lg font-semibold text-slate-100">전투 기록지 업로드 (OCR)</h3>
                    <label className="flex items-center space-x-1.5 cursor-pointer bg-slate-800 px-2 py-1 rounded-md">
                      <input 
                         type="checkbox" 
                         className="rounded border-slate-700 text-purple-500 focus:ring-purple-500/50 bg-slate-900"
                         checked={isDebugMode}
                         onChange={(e) => setIsDebugMode(e.target.checked)}
                      />
                      <span className="text-[10px] text-slate-300 font-medium">디버그 모드 작동</span>
                    </label>
                  </div>
                  <button 
                    onClick={() => setIsOpen(false)}
                    className="text-slate-400 hover:text-slate-200 transition-colors"
                    disabled={isProcessing}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                
                <div className="space-y-4 mb-6">
                <p className="text-xs text-slate-400 leading-relaxed border-l-2 border-purple-500 pl-3">
                  <strong className="text-purple-400">전체 화면 스크린샷(1920x1080 등)</strong>을 그대로 붙여넣으셔도 브라우저가 자동으로 표 부분만 스마트 인식(Auto-Crop)하여 분석합니다.
                  <br />(Shift+Win+S 로 전체화면 캡처 후 이 창에서 <strong>Ctrl+V</strong>)
                </p>

                  {/* 허수 이미지 업로드 */}
                  <div 
                    className="border-2 border-dashed border-slate-700 rounded-xl p-4 flex flex-col items-center justify-center space-y-2 hover:border-purple-500/50 hover:bg-purple-500/5 transition-colors cursor-pointer relative"
                    onClick={() => !isProcessing && dummyInputRef.current?.click()}
                  >
                    <input 
                      type="file" 
                      accept="image/*" 
                      className="hidden" 
                      ref={dummyInputRef}
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setDummyImage(e.target.files[0]);
                        }
                      }}
                    />
                    {dummyImage ? (
                      <div className="flex flex-col items-center select-none">
                        <CheckCircle2 className="w-6 h-6 text-emerald-400 mb-1" />
                        <span className="text-sm text-emerald-300 font-medium">허수아비 지표 선택됨</span>
                        <span className="text-xs text-slate-500">{dummyImage.name}</span>
                      </div>
                    ) : (
                      <>
                        <ImageIcon className="w-6 h-6 text-slate-500" />
                        <span className="text-sm font-medium text-slate-300">허수(측정기) 결과 스크린샷 추가</span>
                      </>
                    )}
                  </div>

                  {/* 실전 이미지 업로드 */}
                  <div 
                    className="border-2 border-dashed border-slate-700 rounded-xl p-4 flex flex-col items-center justify-center space-y-2 hover:border-blue-500/50 hover:bg-blue-500/5 transition-colors cursor-pointer relative"
                    onClick={() => !isProcessing && realInputRef.current?.click()}
                  >
                    <input 
                      type="file" 
                      accept="image/*" 
                      className="hidden" 
                      ref={realInputRef}
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setRealImage(e.target.files[0]);
                        }
                      }}
                    />
                    {realImage ? (
                      <div className="flex flex-col items-center select-none">
                        <CheckCircle2 className="w-6 h-6 text-emerald-400 mb-1" />
                        <span className="text-sm text-emerald-300 font-medium">실전 지표 선택됨</span>
                        <span className="text-xs text-slate-500">{realImage.name}</span>
                      </div>
                    ) : (
                      <>
                        <ImageIcon className="w-6 h-6 text-slate-500" />
                        <span className="text-sm font-medium text-slate-300">실전 전투 결과 스크린샷 추가</span>
                      </>
                    )}
                  </div>
                </div>

                {/* 디버그 모드 UI */}
                {isDebugMode && (debugDummyImg || debugRealImg) && (
                  <div className="mb-6 p-4 border border-rose-900/50 bg-rose-950/20 rounded-xl space-y-4">
                    <h4 className="text-xs font-bold text-rose-400 border-b border-rose-900/50 pb-2">🛠️ 전처리 및 원시 텍스트 결과 (디버그)</h4>
                    
                    {debugDummyImg && (
                      <div className="space-y-2">
                         <p className="text-[10px] text-amber-500 font-medium">1. 허수아비 흑백 전처리 이미지 (이 이미지가 Tesseract로 들어갑니다)</p>
                         <img src={debugDummyImg} alt="Dummy Debug" className="max-h-32 w-auto border border-slate-700 bg-black block mx-auto object-contain" />
                         <p className="text-[10px] text-amber-500 font-medium mt-2">1. 허수아비 원시 텍스트 (Tesseract)</p>
                         <pre className="text-[9px] text-slate-400 bg-slate-950 p-2 rounded-md overflow-y-auto max-h-32 whitespace-pre-wrap font-mono">
                           {debugDummyText}
                         </pre>
                      </div>
                    )}

                    {debugRealImg && (
                      <div className="space-y-2 pt-4 border-t border-rose-900/30">
                         <p className="text-[10px] text-cyan-500 font-medium">2. 실전 흑백 전처리 이미지 (이 이미지가 Tesseract로 들어갑니다)</p>
                         <img src={debugRealImg} alt="Real Debug" className="max-h-32 w-auto border border-slate-700 bg-black block mx-auto object-contain" />
                         <p className="text-[10px] text-cyan-500 font-medium mt-2">2. 실전 원시 텍스트 (Tesseract)</p>
                         <pre className="text-[9px] text-slate-400 bg-slate-950 p-2 rounded-md overflow-y-auto max-h-32 whitespace-pre-wrap font-mono">
                           {debugRealText}
                         </pre>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between mt-6">
                  {isProcessing ? (
                    <div className="flex items-center space-x-2 text-sm text-purple-400 font-medium w-full justify-center py-2 bg-slate-800 rounded-lg">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{progressText}</span>
                    </div>
                  ) : (
                    <div className="flex space-x-3 w-full">
                      <button 
                        onClick={() => { setDummyImage(null); setRealImage(null); }}
                        className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors font-medium text-sm"
                      >
                          초기화
                      </button>
                      <button 
                        onClick={handleStartOCR}
                        disabled={!dummyImage && !realImage}
                        className="flex-2 w-2/3 py-3 bg-purple-600 hover:bg-purple-500 text-white rounded-lg transition-colors font-medium text-sm shadow-lg shadow-purple-900/20 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                          분석 시작
                      </button>
                    </div>
                  )}
                </div>

              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
