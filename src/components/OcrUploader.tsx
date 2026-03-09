import { useState } from 'react';
import { UploadCloud, X, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export function OcrUploader({ onParseComplete }: { onParseComplete?: (data: any) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const handleSimulateUpload = () => {
    setIsProcessing(true);
    // Simulate OCR processing time
    setTimeout(() => {
      setIsProcessing(false);
      setIsOpen(false);
      if (onParseComplete) {
        onParseComplete({ success: true, message: "OCR Parsing logic will be implemented here." });
      }
      alert("OCR 기능은 추후 업데이트 예정입니다. (Placeholder)");
    }, 1500);
  };

  return (
    <>
      <button 
        onClick={() => setIsOpen(true)}
        className="flex items-center space-x-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-sm font-medium transition-colors border border-slate-700"
      >
        <UploadCloud className="w-4 h-4" />
        <span>OCR 미터기 업로드</span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 shadow-2xl"
            >
              <div className="flex justify-between items-center border-b border-slate-800 pb-4 mb-4">
                <h3 className="text-lg font-semibold text-slate-100">전투 기록지 업로드 (OCR)</h3>
                <button 
                  onClick={() => setIsOpen(false)}
                  className="text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <div 
                className="border-2 border-dashed border-slate-700 rounded-xl p-8 flex flex-col items-center justify-center space-y-4 hover:border-purple-500/50 hover:bg-purple-500/5 transition-colors cursor-pointer group"
                onClick={handleSimulateUpload}
              >
                <div className="p-4 bg-slate-800 rounded-full group-hover:bg-purple-500/20 transition-colors">
                   {isProcessing ? (
                     <Loader2 className="w-8 h-8 text-purple-400 animate-spin" />
                   ) : (
                     <UploadCloud className="w-8 h-8 text-slate-400 group-hover:text-purple-400 transition-colors" />
                   )}
                </div>
                <div className="text-center">
                  <p className="text-sm font-medium text-slate-300">
                    {isProcessing ? "이미지 분석 중..." : "미터기 스크린샷을 클릭하거나 끌어다 놓으세요."}
                  </p>
                  {!isProcessing && (
                     <p className="text-xs text-slate-500 mt-1">PNG, JPG, GIF 지원 (Max 5MB)</p>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
