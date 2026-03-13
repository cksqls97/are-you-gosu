"use client";

import { useState, useEffect } from 'react';
import { Settings, Calculator, Sparkles, Upload, Save, FolderOpen, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'framer-motion';
import { OcrUploader } from '@/components/OcrUploader';

// --- Types ---
type SkillRow = {
  id: string;
  name: string;
  dummyCooldown: number;
  dummyShare: number;
  realCooldown: number;
  realShare: number;
  isBackHead?: boolean;
  backHeadHitRate?: number;
  nameConfidence?: number; // 0-100: Tesseract per-word confidence for the skill name (100 = certain)
};

type Preset = {
  id: string;
  name: string;
  lopecScore: string;
  lumekilDps: string;
  backHeadDamageIncrease: string;
  skills: SkillRow[];
};

// --- Initial Demo Data ---
const initialSkills: SkillRow[] = [
  { id: '1', name: '종말의 날', dummyCooldown: 3.5, dummyShare: 25.0, realCooldown: 3.0, realShare: 20.0, isBackHead: false, backHeadHitRate: 0 },
  { id: '2', name: '천벌', dummyCooldown: 3.5, dummyShare: 20.0, realCooldown: 2.5, realShare: 15.0, isBackHead: false, backHeadHitRate: 0 },
  { id: '3', name: '익스플로전', dummyCooldown: 3.0, dummyShare: 15.0, realCooldown: 2.8, realShare: 12.0, isBackHead: false, backHeadHitRate: 0 },
];

export default function Home() {
  // --- Main Stats State ---
  const [lopecScore, setLopecScore] = useState<string>("4892.68");
  const [lumekilDps, setLumekilDps] = useState<string>("455075176");
  
  // --- Back/Head Damage State ---
  const [backHeadDamageIncrease, setBackHeadDamageIncrease] = useState<string>("50"); // e.g. 50%

  // --- Skills State ---
  const [skills, setSkills] = useState<SkillRow[]>(initialSkills);

  // --- Calculated Outputs State ---
  const [dummyMultiplier, setDummyMultiplier] = useState<number>(0);
  const [potential, setPotential] = useState<number>(0);
  const [realMultiplier, setRealMultiplier] = useState<number>(0);

  // --- Presets State ---
  const [presets, setPresets] = useState<Preset[]>([]);
  const [showPresetModal, setShowPresetModal] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");

  // --- Formatting Helpers ---
  const formatWithCommas = (str: string) => {
    if (!str) return "";
    const parts = str.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return parts.join(".");
  };

  const handleNumericInput = (val: string, setter: (v: string) => void) => {
    const unformatted = val.replace(/,/g, '');
    if (/^\d*\.?\d*$/.test(unformatted)) {
      setter(unformatted);
    }
  };

  // --- LocalStorage Persistence ---
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const savedLopec = localStorage.getItem('niju-lopec');
    if (savedLopec) setLopecScore(savedLopec);

    const savedDps = localStorage.getItem('niju-dps');
    if (savedDps) setLumekilDps(savedDps);

    const savedBkHdDmg = localStorage.getItem('niju-bkhd-dmg');
    if (savedBkHdDmg) setBackHeadDamageIncrease(savedBkHdDmg);

    const savedSkills = localStorage.getItem('niju-skills');
    if (savedSkills) {
      try {
        const parsed = JSON.parse(savedSkills);
        // Ensure backwards compatibility with old saves missing new fields
        setSkills(parsed.map((s: SkillRow) => ({
            ...s,
            isBackHead: s.isBackHead ?? false,
            backHeadHitRate: s.backHeadHitRate ?? 0
        })));
      } catch (e) {
        console.error("Failed to parse skills from local storage", e);
      }
    }

    const savedPresets = localStorage.getItem('niju-presets');
    if (savedPresets) {
      try {
        setPresets(JSON.parse(savedPresets));
      } catch (e) {
        console.error("Failed to parse presets", e);
      }
    }

    setIsLoaded(true);
  }, []);

  useEffect(() => {
    if (isLoaded) {
      localStorage.setItem('niju-lopec', lopecScore);
      localStorage.setItem('niju-dps', lumekilDps);
      localStorage.setItem('niju-bkhd-dmg', backHeadDamageIncrease);
      localStorage.setItem('niju-skills', JSON.stringify(skills));
      localStorage.setItem('niju-presets', JSON.stringify(presets));
    }
  }, [lopecScore, lumekilDps, backHeadDamageIncrease, skills, presets, isLoaded]);

  // --- Derived Calculations Function ---
  // Re-run calculations whenever inputs change
  useEffect(() => {
    // Calculate "Dummy Multiplier" (허수 배율)
    // Formula: (Lumekil DPS / Lopec Score) / 100000
    const parsedDps = parseFloat(lumekilDps.replace(/,/g, ''));
    const parsedLopec = parseFloat(lopecScore.replace(/,/g, ''));
    const parsedBkDmgInc = parseFloat(backHeadDamageIncrease) || 0;
    
    // K Multiplier for Ambush
    const kMultiplier = 1 + (parsedBkDmgInc / 100);

    let calculatedDummyMultiplier = 0;
    if (!isNaN(parsedDps) && !isNaN(parsedLopec) && parsedLopec > 0) {
       calculatedDummyMultiplier = (parsedDps / parsedLopec) / 100000;
       setDummyMultiplier(calculatedDummyMultiplier);
    } else {
       setDummyMultiplier(0);
    }

    let totalWeight = 0;

    // Calculate individual weights and sum them for "Potential"
    // Skills with realShare = 0 (유효지수 0%) are excluded from calculations.
    skills.forEach(skill => {
      if (skill.dummyCooldown > 0 && skill.dummyShare > 0 && skill.realShare > 0) {
        const cooldownUtilization = skill.realCooldown / skill.dummyCooldown;
        
        // Position Utilization factor (S)
        let positionUtilization = 1.0;
        if (skill.isBackHead) {
           const pRate = (skill.backHeadHitRate || 0) / 100;
           positionUtilization = ((pRate * kMultiplier) + (1 - pRate)) / kMultiplier;
        }

        const realWeight = skill.dummyShare * cooldownUtilization * positionUtilization;
        totalWeight += realWeight;
      }
    });

    setPotential(totalWeight);

    // Calculate "Real Combat Multiplier"
    if (calculatedDummyMultiplier > 0 && totalWeight > 0) {
      setRealMultiplier(calculatedDummyMultiplier * (totalWeight / 100)); // totalWeight is a percentage 0-100
    } else {
      setRealMultiplier(0);
    }
  }, [skills, lopecScore, lumekilDps, backHeadDamageIncrease]);

  // --- Handlers ---
  const handleOcrData = (parsedData: any[]) => {
    if (!parsedData || parsedData.length === 0) return;
    
    setSkills(() => {
      // OCR 업로드 시마다 기존 시트 전체 초기화
      let newSkills: typeof skills = [];
      
      parsedData.forEach(item => {
        // 공백 제거 후 이름 비교 (오타/띄어쓰기 방어)
        const normalizedIncomingName = item.name.replace(/\s+/g, "");
        if (!normalizedIncomingName) return;

        // 부분 문자열 매칭 허용 (예: "이 레이저 블레이드" -> "레이저블레이드"를 포함하므로 같은 스킬로 간주)
        const existingIndex = newSkills.findIndex(s => {
            const normalizedExisting = s.name.replace(/\s+/g, "");
            return normalizedExisting === normalizedIncomingName || 
                   normalizedIncomingName.includes(normalizedExisting) || 
                   normalizedExisting.includes(normalizedIncomingName);
        });
        
        if (existingIndex !== -1) {
          // 기존 스킬이 있으면 데이터만 덮어씌움 (이름은 기존 사용자가 쓴 깔끔한 이름 유지)
          if (item.dummyCooldown !== undefined && item.dummyCooldown > 0) newSkills[existingIndex].dummyCooldown = Number(item.dummyCooldown);
          if (item.dummyShare !== undefined && item.dummyShare > 0) newSkills[existingIndex].dummyShare = Number(item.dummyShare);
          if (item.realCooldown !== undefined && item.realCooldown > 0) newSkills[existingIndex].realCooldown = Number(item.realCooldown);
          if (item.realShare !== undefined && item.realShare > 0) newSkills[existingIndex].realShare = Number(item.realShare);
          
          if (item.backHeadHitRate !== undefined && Number(item.backHeadHitRate) > 0) {
            newSkills[existingIndex].isBackHead = true;
            newSkills[existingIndex].backHeadHitRate = Number(item.backHeadHitRate);
          }
        } else {
          // 없으면 새로 추가됨 (파싱된 원본 이름 그대로)
          newSkills.push({
            id: item.id || Date.now().toString() + Math.random().toString(36).substring(2, 9),
            name: item.name || "", 
            isBackHead: item.backHeadHitRate !== undefined && Number(item.backHeadHitRate) > 0,
            backHeadHitRate: item.backHeadHitRate !== undefined ? Number(item.backHeadHitRate) : 0,
            dummyCooldown: item.dummyCooldown !== undefined ? Number(item.dummyCooldown) : 0,
            dummyShare: item.dummyShare !== undefined ? Number(item.dummyShare) : 0,
            realCooldown: item.realCooldown !== undefined ? Number(item.realCooldown) : 0,
            realShare: item.realShare !== undefined ? Number(item.realShare) : 0,
          });
        }
      });
      return newSkills;
    });
  };

  const handleSkillChange = (id: string, field: keyof SkillRow, value: string) => {
    setSkills(skills.map(skill => {
      if (skill.id === id) {
        if (field === 'name') {
           return { ...skill, [field]: value };
        }
        if (field === 'isBackHead') {
           return { ...skill, [field]: value === 'true' };
        }
        const numericValue = parseFloat(value);
        return { ...skill, [field]: isNaN(numericValue) ? 0 : numericValue };
      }
      return skill;
    }));
  };

  const addSkill = () => {
    const newId = Math.random().toString(36).substr(2, 9);
    setSkills([...skills, { id: newId, name: '새 스킬', dummyCooldown: 0, dummyShare: 0, realCooldown: 0, realShare: 0, isBackHead: false, backHeadHitRate: 0 }]);
  };

  const deleteSkill = (id: string) => {
    setSkills(skills.filter(s => s.id !== id));
  };

  // --- Preset Handlers ---
  const savePreset = () => {
    if (!newPresetName.trim()) return;
    const newPreset: Preset = {
      id: Date.now().toString(),
      name: newPresetName.trim(),
      lopecScore,
      lumekilDps,
      backHeadDamageIncrease,
      skills: JSON.parse(JSON.stringify(skills)), // deep copy
    };
    setPresets([...presets, newPreset]);
    setNewPresetName("");
    setShowPresetModal(false);
  };

  const loadPreset = (preset: Preset) => {
    setLopecScore(preset.lopecScore);
    setLumekilDps(preset.lumekilDps);
    setBackHeadDamageIncrease(preset.backHeadDamageIncrease ?? "50");
    setSkills(JSON.parse(JSON.stringify(preset.skills)));
    setShowPresetModal(false);
  };

  const deletePreset = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPresets(presets.filter(p => p.id !== id));
  };


  return (
    <div className="min-h-screen relative overflow-hidden bg-slate-950 text-slate-200 selection:bg-purple-500/30">
      
      {/* Header */}
      <header className="mb-4 w-full flex flex-col sm:flex-row items-center justify-between">
          <div className="text-center sm:text-left mb-2 sm:mb-0">
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight mb-1 bg-clip-text text-transparent bg-gradient-to-r from-slate-100 via-purple-100 to-slate-300 drop-shadow-sm flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-purple-400" />
              <span>네 주제를 알라! <span className="text-purple-400 opacity-90">계산기</span></span>
            </h1>
            <p className="text-slate-400 max-w-xl leading-relaxed text-xs">
              기본 스펙과 스킬별 허수/실전 지분을 입력하여 진짜 포텐셜을 확인해보세요.
            </p>
          </div>

          <button 
             onClick={() => setShowPresetModal(true)}
             className="flex items-center space-x-2 px-3 py-1.5 bg-slate-900 border border-slate-700 hover:border-purple-500/50 hover:bg-slate-800 text-slate-200 rounded-lg text-xs font-medium transition-all shadow-lg"
          >
            <FolderOpen className="w-3.5 h-3.5 text-purple-400" />
            <span>프리셋 불러오기 / 저장</span>
          </button>
        </header>

      {/* Top Panels Container */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 w-full">
        
        {/* Left: Input Panel */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="lg:col-span-4 glass-panel rounded-xl p-3 flex flex-col space-y-3"
        >
          <div className="flex items-center space-x-2 border-b border-slate-800 pb-1.5">
            <Settings className="w-4 h-4 text-blue-400" />
            <h2 className="text-sm font-semibold text-slate-100">기본 스펙 제어판</h2>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[10px] font-medium text-slate-400">로펙 점수 (Lopec)</label>
              <input 
                type="text" 
                className="w-full bg-slate-900/80 border border-slate-700 rounded-md py-1 px-2 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500/50 focus:border-purple-500/50 transition-all hover:bg-slate-800"
                value={formatWithCommas(lopecScore)}
                onChange={(e) => handleNumericInput(e.target.value, setLopecScore)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-medium text-slate-400">루메킬 DPS</label>
              <input 
                type="text" 
                className="w-full bg-slate-900/80 border border-slate-700 rounded-md py-1 px-2 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500/50 focus:border-purple-500/50 transition-all hover:bg-slate-800"
                value={formatWithCommas(lumekilDps)}
                onChange={(e) => handleNumericInput(e.target.value, setLumekilDps)}
              />
            </div>
          </div>
            
          {/* Universal Ambush Field & Dummy */}
          <div className="flex space-x-2">
            <div className="flex-1 space-y-1 border border-rose-900/30 bg-rose-950/20 p-1.5 rounded-md">
              <label className="text-[10px] font-medium text-rose-300 leading-tight block">백헤드 데미지 증가(%)</label>
              <input 
                type="text" 
                className="w-full bg-slate-900/80 border border-rose-800/50 rounded-md py-1 px-2 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-rose-500/50 focus:border-rose-500/50 transition-all hover:bg-slate-800"
                value={formatWithCommas(backHeadDamageIncrease)}
                onChange={(e) => handleNumericInput(e.target.value, setBackHeadDamageIncrease)}
              />
            </div>

            <div className="flex-1 space-y-1 p-1.5 border border-purple-900/30 bg-purple-950/20 rounded-md">
              <label className="text-[10px] font-medium text-purple-300 flex items-center justify-between">
                <span>허수 배율</span>
              </label>
              <div className="w-full h-6 flex items-center bg-transparent text-lg font-bold bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-blue-400 select-all">
                {dummyMultiplier.toFixed(2)}
              </div>
            </div>
          </div>
        </motion.div>

        {/* Right: Results Panel */}
        <motion.div 
           initial={{ opacity: 0, y: 20 }}
           animate={{ opacity: 1, y: 0 }}
           transition={{ delay: 0.1 }}
          className="lg:col-span-8 glass-panel rounded-xl p-3 relative overflow-hidden flex flex-col justify-center"
        >
          {/* Subtle decoration inside array block */}
          <div className="absolute -top-24 -right-24 w-48 h-48 bg-purple-500/5 rounded-full blur-2xl" />
          
          <div className="flex items-center space-x-2 border-b border-slate-800 pb-1.5 mb-2 relative z-10">
            <Calculator className="w-4 h-4 text-purple-400" />
            <h2 className="text-sm font-semibold text-slate-100">이번 주 성적표</h2>
          </div>

          <div className="grid grid-cols-2 gap-3 relative z-10 h-full">
            <div className="flex flex-col items-center justify-center p-2 bg-slate-950/40 rounded-lg border border-slate-800/80 shadow-inner">
              <p className="text-[10px] text-slate-400 font-medium mb-1 uppercase tracking-wider">포텐셜 (Potential)</p>
              <div className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-br from-green-400 to-emerald-600 leading-none">
                {potential.toFixed(2)}<span className="text-xl">&nbsp;%</span>
              </div>
              <p className="text-[9px] text-slate-500 mt-1 font-medium tracking-wide">
                포지션 소화율 반응
              </p>
            </div>

            <div className="flex flex-col items-center justify-center p-2 bg-slate-950/40 rounded-lg border border-slate-800/80 shadow-inner">
              <p className="text-[10px] text-slate-400 font-medium mb-1 uppercase tracking-wider">실전 배율 (Real Multi)</p>
              <div className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-br from-purple-400 to-blue-500 leading-none">
                {realMultiplier.toFixed(2)}
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Main Table Panel */}
      <motion.div 
         initial={{ opacity: 0, y: 20 }}
         animate={{ opacity: 1, y: 0 }}
         transition={{ delay: 0.2 }}
        className="w-full glass-panel rounded-xl p-3 overflow-hidden flex flex-col mt-3"
      >
        <div className="flex flex-row items-center justify-between border-b border-slate-800 pb-1.5 mb-1.5">
          <div className="flex items-center space-x-2">
            <h2 className="text-sm font-semibold text-slate-100 flex items-center space-x-2">
              <span>스킬별 지분 분석</span>
            </h2>
          </div>
          <div className="flex space-x-2">
            <OcrUploader onParseComplete={handleOcrData} />
            <button 
              onClick={addSkill}
              className="px-2.5 py-1 bg-purple-600/80 hover:bg-purple-500 text-white rounded-md text-[10px] md:text-xs font-medium transition-colors shadow-lg shadow-purple-900/20"
            >
              + 스킬 추가
            </button>
          </div>
        </div>

        <div className="overflow-x-auto overflow-y-visible pb-1">
          <table className="w-full text-center border-collapse text-xs md:text-sm">
            <thead>
              <tr className="border-b border-slate-800">
                <th className="px-1 py-2 font-semibold text-slate-300 whitespace-nowrap">스킬명</th>
                <th className="px-1 py-2 font-semibold text-rose-300 whitespace-nowrap">백·헤드?</th>
                <th className="px-1 py-2 font-semibold text-rose-300 whitespace-nowrap">분석 적중(%)</th>
                <th className="px-1 py-2 font-semibold text-slate-300 whitespace-nowrap">허수 쿨비율</th>
                <th className="px-1 py-2 font-semibold text-slate-300 whitespace-nowrap">허수 지분(%)</th>
                <th className="px-1 py-2 font-semibold text-slate-300 whitespace-nowrap">실전 쿨비율</th>
                <th className="px-1 py-2 font-semibold text-slate-300 whitespace-nowrap">실전 지분(%)</th>
                <th className="px-1 py-2 font-semibold text-purple-300 whitespace-nowrap">쿨 소화율</th>
                <th className="px-1 py-2 font-semibold text-rose-400 whitespace-nowrap bg-rose-950/20">포지션 소화</th>
                <th className="px-1 py-2 font-semibold text-blue-300 whitespace-nowrap">실 가중치</th>
                <th className="px-1 py-2 font-semibold text-blue-300 whitespace-nowrap">이론 지분(%)</th>
                <th className="px-1 py-2 font-semibold text-emerald-300 whitespace-nowrap">유효 지수(%)</th>
                <th className="px-1 py-2 font-semibold text-slate-400 whitespace-nowrap">동작</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {skills.map((skill) => {
                // Individual calculations
                const cooldownUtil = skill.dummyCooldown > 0 ? (skill.realCooldown / skill.dummyCooldown) * 100 : 0;
                
                // Position Utilization
                let positionUtilRaw = 1.0;
                if (skill.isBackHead) {
                  const pRate = (skill.backHeadHitRate || 0) / 100;
                  const kMult = 1 + (parseFloat(backHeadDamageIncrease) || 0) / 100;
                  positionUtilRaw = ((pRate * kMult) + (1 - pRate)) / kMult;
                }

                const realWeight = skill.dummyCooldown > 0 ? skill.dummyShare * (skill.realCooldown / skill.dummyCooldown) * positionUtilRaw : 0;
                const theoreticalShare = potential > 0 ? (realWeight / potential) * 100 : 0;
                const effectiveIndex = theoreticalShare > 0 ? (skill.realShare / theoreticalShare) * 100 : 0;

                // 유효지수 0%인 항목은 계산식과 테이블에서 제외
                if (effectiveIndex === 0) return null;

                return (
                  <tr key={skill.id} className="hover:bg-slate-800/20 transition-colors">
                    <td className="px-1.5 py-2">
                       <input 
                         type="text" 
                         className="w-full min-w-[6rem] max-w-[10rem] bg-slate-900/80 border border-slate-700 rounded-md py-1.5 px-2 text-center text-sm text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500/50 focus:border-purple-500/50 transition-all hover:bg-slate-800"
                         value={skill.name}
                         onChange={(e) => handleSkillChange(skill.id, 'name', e.target.value)}
                         onFocus={(e) => {
                           if (e.target.value === '새 스킬') {
                             handleSkillChange(skill.id, 'name', '');
                           }
                         }}
                       />
                       {skill.nameConfidence !== undefined && (
                         <div className="flex items-center justify-center gap-1 mt-0.5"
                              title={`OCR 신뢰도: ${skill.nameConfidence}%`}>
                           <span className={`inline-block w-1.5 h-1.5 rounded-full ${
                             skill.nameConfidence >= 80 ? 'bg-emerald-400' :
                             skill.nameConfidence >= 60 ? 'bg-yellow-400' : 'bg-red-500'
                           }`} />
                           <span className={`text-[9px] font-mono ${
                             skill.nameConfidence >= 80 ? 'text-emerald-500' :
                             skill.nameConfidence >= 60 ? 'text-yellow-500' : 'text-red-400'
                           }`}>{skill.nameConfidence}%</span>
                         </div>
                       )}
                    </td>
                    <td className="px-1.5 py-2 bg-rose-950/10">
                       <input 
                         type="checkbox" 
                         className="w-4 h-4 mx-auto rounded border-slate-700 text-rose-500 focus:ring-rose-500/50 bg-slate-900/80 cursor-pointer" 
                         checked={skill.isBackHead}
                         onChange={(e) => handleSkillChange(skill.id, 'isBackHead', e.target.checked.toString())}
                       />
                    </td>
                    <td className="px-1.5 py-2 bg-rose-950/10">
                       <input 
                         type="number" 
                         className="w-full min-w-[3.5rem] max-w-[4.5rem] mx-auto bg-rose-950/30 border border-rose-800/50 rounded-md py-1.5 px-1.5 text-center text-sm text-rose-100 focus:outline-none focus:ring-1 focus:ring-rose-500/50 transition-all hover:bg-rose-900/40 disabled:opacity-50 disabled:cursor-not-allowed" 
                         value={skill.backHeadHitRate}
                         onChange={(e) => handleSkillChange(skill.id, 'backHeadHitRate', e.target.value)}
                         step="1"
                         min="0"
                         max="100"
                         disabled={!skill.isBackHead}
                       />
                    </td>
                    <td className="px-1.5 py-2">
                       <input 
                         type="number" 
                         className="w-full min-w-[3.5rem] max-w-[4.5rem] mx-auto bg-slate-900/80 border border-slate-700 rounded-md py-1.5 px-1.5 text-center text-sm text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500/50 transition-all hover:bg-slate-800" 
                         value={skill.dummyCooldown}
                         onChange={(e) => handleSkillChange(skill.id, 'dummyCooldown', e.target.value)}
                         step="0.1"
                       />
                    </td>
                    <td className="px-1.5 py-2">
                       <input 
                         type="number" 
                         className="w-full min-w-[3.5rem] max-w-[4.5rem] mx-auto bg-slate-900/80 border border-slate-700 rounded-md py-1.5 px-1.5 text-center text-sm text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500/50 transition-all hover:bg-slate-800" 
                         value={skill.dummyShare}
                         onChange={(e) => handleSkillChange(skill.id, 'dummyShare', e.target.value)}
                         step="0.1"
                       />
                    </td>
                    <td className="px-1.5 py-2">
                       <input 
                         type="number" 
                         className="w-full min-w-[3.5rem] max-w-[4.5rem] mx-auto bg-blue-950/30 border border-blue-800/50 rounded-md py-1.5 px-1.5 text-center text-sm text-blue-100 focus:outline-none focus:ring-1 focus:ring-blue-500/50 transition-all hover:bg-blue-900/40" 
                         value={skill.realCooldown}
                         onChange={(e) => handleSkillChange(skill.id, 'realCooldown', e.target.value)}
                         step="0.1"
                       />
                    </td>
                    <td className="px-1.5 py-2">
                       <input 
                         type="number" 
                         className="w-full min-w-[3.5rem] max-w-[4.5rem] mx-auto bg-blue-950/30 border border-blue-800/50 rounded-md py-1.5 px-1.5 text-center text-sm text-blue-100 focus:outline-none focus:ring-1 focus:ring-blue-500/50 transition-all hover:bg-blue-900/40" 
                         value={skill.realShare}
                         onChange={(e) => handleSkillChange(skill.id, 'realShare', e.target.value)}
                         step="0.1"
                       />
                    </td>

                    {/* Auto Calculated Outputs */}
                    <td className="px-1.5 py-2 text-slate-300 font-medium whitespace-nowrap text-sm">
                      {cooldownUtil.toFixed(2)}%
                    </td>
                    <td className="px-1.5 py-2 text-rose-300 font-bold whitespace-nowrap text-sm bg-rose-950/20">
                      {skill.isBackHead ? `${(positionUtilRaw * 100).toFixed(2)}%` : "-"}
                    </td>
                    <td className="px-1.5 py-2 text-slate-300 font-medium whitespace-nowrap text-sm">
                      {realWeight.toFixed(2)}
                    </td>
                    <td className="px-1.5 py-2 text-slate-300 font-medium whitespace-nowrap text-sm">
                      {theoreticalShare.toFixed(2)}%
                    </td>
                    <td className="px-1.5 py-2 whitespace-nowrap text-sm">
                      <span className={cn(
                        "font-bold",
                        effectiveIndex >= 100 ? "text-emerald-400" : 
                        effectiveIndex >= 80 ? "text-blue-400" :
                        effectiveIndex >= 60 ? "text-yellow-400" : "text-red-400"
                      )}>
                         {effectiveIndex.toFixed(2)}%
                      </span>
                    </td>
                    <td className="px-1.5 py-2 text-center">
                      <button 
                        onClick={() => deleteSkill(skill.id)}
                        className="text-slate-500 hover:text-red-400 transition-colors p-1"
                        title="삭제"
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {skills.length === 0 && (
            <div className="text-center py-8 text-slate-500 italic">
              추가된 스킬이 없습니다. 우측 상단의 [스킬 추가] 버튼을 눌러주세요.
            </div>
          )}
        </div>
      </motion.div>

      {/* --- Preset Modal --- */}
      <AnimatePresence>
        {showPresetModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-6 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
            >
              <div className="flex justify-between items-center border-b border-slate-800 pb-4 mb-4 shrink-0">
                <h3 className="text-lg font-semibold text-slate-100 flex items-center">
                  <FolderOpen className="w-5 h-5 mr-2 text-purple-400" /> 프리셋 관리
                </h3>
                <button onClick={() => setShowPresetModal(false)} className="text-slate-400 hover:text-slate-200 transition-colors p-1 text-2xl leading-none">
                  &times;
                </button>
              </div>

              {/* Save New Preset */}
              <div className="flex space-x-2 mb-6 shrink-0">
                <input 
                  type="text" 
                  placeholder="새로운 프리셋 이름 입력..." 
                  className="flex-1 glass-input py-2 px-3 text-sm focus:border-purple-500/50"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && savePreset()}
                />
                <button 
                  onClick={savePreset}
                  disabled={!newPresetName.trim()}
                  className="flex items-center space-x-1 px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-sm font-medium transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>저장</span>
                </button>
              </div>

              {/* Saved Presets List */}
              <div className="flex-1 overflow-y-auto pr-2 space-y-2">
                {presets.length === 0 ? (
                  <p className="text-center text-slate-500 text-sm py-8">저장된 프리셋이 없습니다.</p>
                ) : (
                  presets.map(preset => (
                    <div 
                      key={preset.id} 
                      onClick={() => loadPreset(preset)}
                      className="group flex items-center justify-between p-3 rounded-xl bg-slate-800/40 border border-slate-700/50 hover:bg-slate-800 hover:border-purple-500/30 cursor-pointer transition-all"
                    >
                      <div>
                        <p className="font-medium text-slate-200 group-hover:text-purple-300 transition-colors">{preset.name}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          루메킬 DPS: {Number(preset.lumekilDps.replace(/,/g, '')).toLocaleString()} | 스킬 {preset.skills.length}개
                        </p>
                      </div>
                      <button 
                        onClick={(e) => deletePreset(preset.id, e)}
                        className="p-2 text-slate-500 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors"
                        title="프리셋 삭제"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
