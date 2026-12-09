import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  Send,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ACADEMY_LESSONS, NSE_UNIVERSE } from '../data/nseUniverse';
import { formatINR, formatSignedPct } from '../engine/quantMath';
import { sendAiGuruChat } from '../services/geminiService';
import { CitationLinks, SebiDisclaimer, getVerdictStyle } from '../components/MarketWidgets';
import { ChatMessage } from '../types';

const STARTER_CHIPS = [
  'I have ₹15,000 for 2 weeks swing trade, low risk — top 3 NSE setups?',
  "Check today's latest news on TATAMOTORS and HDFCBANK",
  'Audit my current Paper Portfolio risk & diversification',
  'Explain Stop-Loss, RSI, and Delivery % in simple Hinglish',
];

function extractMentionedSymbols(text: string): string[] {
  const upper = text.toUpperCase();
  const found: string[] = [];
  for (const s of NSE_UNIVERSE) {
    const escaped = s.symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^A-Z0-9])${escaped}([^A-Z0-9]|$)`);
    if (regex.test(upper)) {
      found.push(s.symbol);
    }
  }
  return found.slice(0, 4);
}

export const AiGuruWorkspace: React.FC = () => {
  const {
    stocks,
    stockMap,
    selectedSymbol,
    profile,
    positions,
    paperCash,
    chatMessages,
    appendChatMessage,
    clearChat,
    openAnalyzer,
    pendingGuruPrompt,
    clearPendingGuruPrompt,
    completedLessons,
    markLessonComplete,
  } = useApp();

  const [subTab, setSubTab] = useState<'chat' | 'academy'>('chat');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [activeLessonId, setActiveLessonId] = useState(ACADEMY_LESSONS[0].id);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const scrollRef = useRef<HTMLDivElement>(null);

  const appContextSummary = useMemo(() => {
    const active = stockMap[selectedSymbol];
    const topSetups = [...stocks]
      .sort((a, b) => b.analysis.score - a.analysis.score)
      .slice(0, 6)
      .map(
        (s) =>
          `${s.seed.symbol} (₹${s.price}, Score ${s.analysis.score}/100 ${s.analysis.verdict}, RSI ${s.indicators.latestRsi.toFixed(0)}, SL ₹${s.analysis.setup.stopLoss}, T1 ₹${s.analysis.setup.target1})`
      )
      .join('; ');

    const posSummary =
      positions.length === 0
        ? `Cash ₹${paperCash.toLocaleString('en-IN')}, 0 open positions`
        : `Cash ₹${paperCash.toLocaleString('en-IN')}, Open: ` +
          positions
            .map((p) => {
              const cur = stockMap[p.symbol]?.price ?? p.entryPrice;
              const pnl = (cur - p.entryPrice) * p.qty;
              return `${p.symbol} ${p.qty}qty @ ₹${p.entryPrice} (Now ₹${cur}, P&L ₹${pnl.toFixed(0)}, SL ₹${p.stopLoss})`;
            })
            .join('; ');

    return {
      activeStockSummary: active
        ? `${active.seed.symbol} (${active.seed.name}) @ ₹${active.price}, AI Score ${active.analysis.score}/100 (${active.analysis.verdict}), RSI ${active.indicators.latestRsi.toFixed(1)}, Delivery ${active.seed.fundamentals.deliveryPct}%`
        : 'None',
      topSetupsSummary: topSetups,
      portfolioSummary: posSummary,
    };
  }, [stocks, stockMap, selectedSymbol, positions, paperCash]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
    };
    appendChatMessage(userMsg);
    setInput('');
    setSending(true);

    try {
      const history = chatMessages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
      const res = await sendAiGuruChat({
        message: trimmed,
        history,
        context: {
          capital: profile.capital,
          style: profile.style,
          riskPct: profile.riskPct,
          language: profile.language,
          ...appContextSummary,
        },
      });

      const mentionedSymbols = extractMentionedSymbols(res.reply);
      const botMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        mentionedSymbols,
        sources: res.sources,
        modelUsed: res.modelUsed,
        timestamp: res.timestamp,
      };
      appendChatMessage(botMsg);
    } catch (err) {
      appendChatMessage({
        id: `e-${Date.now()}`,
        role: 'assistant',
        content: err instanceof Error ? err.message : 'Unable to reach BharatQuant AI Guru right now.',
        timestamp: Date.now(),
        isError: true,
      });
    } finally {
      setSending(false);
    }
  };

  // Auto-send prompt if navigated from "Ask AI Guru" button in Analyzer
  useEffect(() => {
    if (pendingGuruPrompt) {
      setSubTab('chat');
      const prompt = pendingGuruPrompt;
      clearPendingGuruPrompt();
      sendMessage(prompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingGuruPrompt]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chatMessages, sending]);

  const activeLesson = ACADEMY_LESSONS.find((l) => l.id === activeLessonId) ?? ACADEMY_LESSONS[0];
  const chosenOpt = selectedAnswers[activeLesson.id];

  return (
    <div className="space-y-4">
      {/* Header & Sub-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            AI Guru &amp; Micro-Academy
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Live Google Search grounded Indian market copilot plus free visual trading lessons.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('chat')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'chat'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            Live AI Copilot
          </button>
          <button
            type="button"
            onClick={() => setSubTab('academy')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'academy'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Micro-Academy ({completedLessons.length}/{ACADEMY_LESSONS.length})
          </button>
        </div>
      </div>

      {subTab === 'chat' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col h-[calc(100vh-250px)] min-h-[500px]">
          {/* Chat Context Bar */}
          <div className="px-4 py-2.5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">
              Context synced: {formatINR(profile.capital, 0)} · {profile.style} · {profile.language} · {positions.length} open paper trades
            </span>
            <button
              type="button"
              onClick={clearChat}
              className="inline-flex items-center gap-1 text-slate-400 hover:text-red-500 shrink-0"
              title="Clear chat history"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>

          {/* Messages Feed */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
            {chatMessages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white rounded-br-sm'
                      : msg.isError
                      ? 'bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 rounded-bl-sm'
                      : 'bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 rounded-bl-sm'
                  }`}
                >
                  <div className="whitespace-pre-line">{msg.content}</div>

                  {/* Interactive Mini Stock Setup Cards embedded in AI replies */}
                  {msg.role === 'assistant' && msg.mentionedSymbols && msg.mentionedSymbols.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-800/80">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                        Referenced NSE Setups (Tap to Deep Analyze)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {msg.mentionedSymbols.map((sym) => {
                          const st = stockMap[sym];
                          if (!st) return null;
                          const vs = getVerdictStyle(st.analysis.verdict);
                          return (
                            <button
                              key={sym}
                              type="button"
                              onClick={() => openAnalyzer(sym)}
                              className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-indigo-500/50 text-left transition-colors flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold text-xs text-slate-900 dark:text-white">{sym}</span>
                                  <span className={`text-[10px] font-bold ${vs.text}`}>AI {st.analysis.score}</span>
                                </div>
                                <div className="text-[10px] font-mono-num text-slate-500">
                                  SL {formatINR(st.analysis.setup.stopLoss, 0)} · T1 {formatINR(st.analysis.setup.target1, 0)}
                                </div>
                              </div>
                              <div className="text-right font-mono-num shrink-0 flex items-center gap-1.5">
                                <div>
                                  <div className="text-xs font-bold text-slate-900 dark:text-white">{formatINR(st.price)}</div>
                                  <div className={`text-[10px] ${st.changePct >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                                    {formatSignedPct(st.changePct)}
                                  </div>
                                </div>
                                <ArrowRight className="w-3.5 h-3.5 text-indigo-500" />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Grounded Web Citations */}
                  {msg.sources && msg.sources.length > 0 && (
                    <CitationLinks sources={msg.sources} label="Google Search Sources" />
                  )}
                </div>
              </div>
            ))}

            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-sm px-4 py-3 bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  Analyzing NSE confluence &amp; searching live market feeds…
                </div>
              </div>
            )}
          </div>

          {/* One-Tap Starter Chips */}
          <div className="px-3 pt-2 pb-1 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {STARTER_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={sending}
                onClick={() => sendMessage(chip)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D16] hover:border-indigo-500/40 text-[11px] font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 transition-colors"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="p-3 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about NSE setups, today's stock news, Hinglish concepts, or portfolio audit..."
              className="flex-1 h-11 px-3.5 rounded-xl bg-slate-100 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="h-11 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Ask Guru</span>
            </button>
          </form>
        </div>
      ) : (
        /* Micro-Academy Tab ("Learn Without ₹50,000 Courses") */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Lesson Selector List */}
          <div className="lg:col-span-4 space-y-2">
            <div className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
              Learn Without ₹50,000 Courses · 6 Visual Lessons
            </div>
            {ACADEMY_LESSONS.map((lesson, idx) => {
              const active = lesson.id === activeLesson.id;
              const done = completedLessons.includes(lesson.id);
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => setActiveLessonId(lesson.id)}
                  className={`w-full p-3.5 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 ${
                    active
                      ? 'border-indigo-500 bg-indigo-500/10'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-indigo-500/35'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      0{idx + 1}. {lesson.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {lesson.level} · {lesson.duration}
                    </div>
                  </div>
                  {done && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />}
                </button>
              );
            })}
          </div>

          {/* Active Lesson Detail & Interactive Quiz */}
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-5">
            <div>
              <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                {activeLesson.level} · {activeLesson.duration} Read
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mt-0.5">{activeLesson.title}</h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                {activeLesson.summary}
              </p>
            </div>

            {/* Simple Hinglish Takeaway */}
            <div className="p-3.5 rounded-xl bg-indigo-500/8 border border-indigo-500/20">
              <div className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 mb-1">Simple Hinglish Takeaway</div>
              <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200">{activeLesson.hinglishHook}</p>
            </div>

            {/* Visual Data Example Card */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800">
              <div className="text-xs font-bold text-slate-900 dark:text-white mb-2">{activeLesson.visualExample.label}</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono-num text-xs">
                <div className="p-2.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                  {activeLesson.visualExample.metricA}
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                  {activeLesson.visualExample.metricB}
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-400 font-bold">
                  {activeLesson.visualExample.verdict}
                </div>
              </div>
            </div>

            {/* Key Rules */}
            <ul className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
              {activeLesson.keyPoints.map((pt, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-emerald-500 font-bold">•</span>
                  <span>{pt}</span>
                </li>
              ))}
            </ul>

            {/* Interactive Mini Quiz */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-bold text-slate-900 dark:text-white mb-2">Quick Check Quiz</div>
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-3">{activeLesson.quiz.question}</p>
              <div className="space-y-2">
                {activeLesson.quiz.options.map((opt, idx) => {
                  const isSelected = chosenOpt === idx;
                  const isCorrect = idx === activeLesson.quiz.correctIndex;
                  const showState = chosenOpt !== undefined;
                  let btnCls = 'border-slate-200 dark:border-slate-800 hover:border-indigo-500/40';
                  if (showState && isCorrect) btnCls = 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
                  else if (showState && isSelected && !isCorrect) btnCls = 'border-red-500 bg-red-500/10 text-red-600 dark:text-red-400';

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSelectedAnswers((prev) => ({ ...prev, [activeLesson.id]: idx }));
                        if (idx === activeLesson.quiz.correctIndex) {
                          markLessonComplete(activeLesson.id);
                        }
                      }}
                      className={`w-full p-3 rounded-lg border text-left text-xs font-medium transition-colors ${btnCls}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>

              {chosenOpt !== undefined && (
                <div className="mt-3 p-3 rounded-lg bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                  <strong className={chosenOpt === activeLesson.quiz.correctIndex ? 'text-emerald-500' : 'text-amber-500'}>
                    {chosenOpt === activeLesson.quiz.correctIndex ? 'Correct! ' : 'Good try — '}
                  </strong>
                  {activeLesson.quiz.explanation}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <SebiDisclaimer />
    </div>
  );
};
