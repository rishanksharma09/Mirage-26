import React, { useState } from 'react';
import { HelpCircle, Sparkles, CheckCircle2, AlertCircle, X, ChevronRight } from 'lucide-react';
import { HeistTarget } from '@mirage/shared';

interface QuestionModalProps {
  target: HeistTarget;
  isOpen: boolean;
  onClose: () => void;
  onSubmitAnswer: (answer: string) => Promise<{ success: boolean; message: string; nextTarget?: HeistTarget }>;
}

export const QuestionModal: React.FC<QuestionModalProps> = ({
  target,
  isOpen,
  onClose,
  onSubmitAnswer,
}) => {
  const [answerInput, setAnswerInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<{ message: string; nextTarget?: HeistTarget } | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answerInput.trim() || loading) return;

    setLoading(true);
    setErrorMessage(null);

    try {
      const res = await onSubmitAnswer(answerInput.trim());
      if (res.success) {
        setSuccessResult({
          message: res.message,
          nextTarget: res.nextTarget,
        });
      } else {
        setErrorMessage(res.message || 'Incorrect answer. Try again!');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Submission error. Check connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleFinish = () => {
    setSuccessResult(null);
    setAnswerInput('');
    setErrorMessage(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in font-mono select-none">
      <div className="relative w-full max-w-sm rounded-2xl glass-panel-glow bg-heist-surface border border-heist-border shadow-2xl p-6 overflow-hidden">
        {/* Glow ambient background bar */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-cyan-400 via-heist-neon to-pink-500" />

        {/* Close Button */}
        {!successResult && (
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-lg bg-heist-bg/50 border border-heist-border text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* SUCCESS VIEW */}
        {successResult ? (
          <div className="space-y-4 text-center py-2 animate-scale-up">
            <div className="w-14 h-14 mx-auto rounded-full bg-heist-neon/20 border border-heist-neon/60 flex items-center justify-center text-heist-neon">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-lg font-black text-slate-100">OBJECT SECURED!</h3>
              <p className="text-xs text-heist-neon font-bold mt-1">+{target.points} POINTS ADDED TO SCORE</p>
            </div>

            {successResult.nextTarget && (
              <div className="p-3.5 rounded-xl bg-heist-bg border border-heist-accent/40 text-left space-y-1">
                <span className="text-[10px] text-heist-accent font-bold uppercase tracking-wider block">
                  🎯 NEXT LOCATION HINT
                </span>
                <p className="text-xs text-slate-200 italic font-semibold">
                  "{successResult.nextTarget.hint || successResult.nextTarget.location}"
                </p>
              </div>
            )}

            <button
              onClick={handleFinish}
              className="w-full py-3 rounded-xl font-bold text-xs uppercase tracking-wider bg-heist-neon hover:bg-emerald-400 text-black flex items-center justify-center space-x-1.5 shadow-neon transition active:scale-[0.98]"
            >
              <span>CONTINUE TO NEXT MISSION</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          /* QUESTION VIEW */
          <div className="space-y-4">
            <div className="flex items-center space-x-2 text-heist-accent">
              <HelpCircle className="w-5 h-5 animate-pulse" />
              <span className="text-xs font-bold uppercase tracking-wider">
                DECRYPT {target.model?.name || 'HEIST OBJECT'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-heist-bg border border-heist-border space-y-1.5">
              <div className="flex justify-between text-[10px] text-heist-textMuted uppercase">
                <span>Location: <strong>{target.location}</strong></span>
                <span className="text-heist-neon font-bold">+{target.points} PTS</span>
              </div>
              <p className="text-xs text-slate-100 leading-relaxed font-semibold">
                "{target.question}"
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-[10px] text-heist-textMuted uppercase mb-1">
                  Enter Your Decryption Answer:
                </label>
                <input
                  type="text"
                  value={answerInput}
                  onChange={(e) => setAnswerInput(e.target.value)}
                  placeholder="TYPE ANSWER HERE..."
                  autoFocus
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-heist-bg border border-heist-border text-slate-100 text-xs font-mono uppercase focus:outline-none focus:border-heist-accent"
                />
              </div>

              {errorMessage && (
                <div className="p-2.5 rounded-lg bg-heist-danger/15 border border-heist-danger/40 flex items-center space-x-2 text-heist-danger text-[11px] animate-shake">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !answerInput.trim()}
                className="w-full py-3 rounded-xl font-bold text-xs uppercase tracking-wider bg-heist-accent hover:bg-cyan-400 text-black flex items-center justify-center space-x-1.5 shadow-neon transition active:scale-[0.98] disabled:opacity-50"
              >
                {loading ? (
                  <span>VERIFYING CODES...</span>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 fill-black" />
                    <span>CLAIM {target.points} POINTS</span>
                  </>
                )}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

