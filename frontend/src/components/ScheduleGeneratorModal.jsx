import { useState } from "react";
import { useStudy } from "../context/studycontext";
import { generateSmartSchedule, getLocalDateStr } from "../utils/scheduleGenerator";

const WINDOW_PRESETS = [
  { label: "Morning", start: "08:00", end: "11:00" },
  { label: "Afternoon", start: "14:00", end: "17:00" },
  { label: "Night", start: "18:00", end: "22:00" },
];

const DAYS_OF_WEEK = [
  { id: 1, label: "Mon" },
  { id: 2, label: "Tue" },
  { id: 3, label: "Wed" },
  { id: 4, label: "Thu" },
  { id: 5, label: "Fri" },
  { id: 6, label: "Sat" },
  { id: 0, label: "Sun" },
];

const DIFFICULTY_BADGE = {
  Hard: "bg-red-500/10 border-red-500/30 text-red-400",
  Medium: "bg-amber-500/10 border-amber-500/30 text-amber-400",
  Easy: "bg-green-500/10 border-green-500/30 text-green-400",
};

function formatDisplayDate(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function ScheduleGeneratorModal({ isOpen, onClose, onApplied }) {
  const { subjects, tasks, addSubject, updateSubject, addScheduleBulk } = useStudy();

  const [step, setStep] = useState("setup"); // "setup" | "preview"
  const [quickSubject, setQuickSubject] = useState("");
  const [quickDifficulty, setQuickDifficulty] = useState("Medium");

  const [startTime, setStartTime] = useState("18:00");
  const [endTime, setEndTime] = useState("22:00");
  const [activeDays, setActiveDays] = useState([1, 2, 3, 4, 5, 6]);
  const [blockMinutes, setBlockMinutes] = useState(45);
  const [breakMinutes, setBreakMinutes] = useState(10);
  const [mode, setMode] = useState("balanced");
  const [shuffleSeed, setShuffleSeed] = useState(1);

  const [previewSlots, setPreviewSlots] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [isApplying, setIsApplying] = useState(false);

  if (!isOpen) return null;

  function toggleDay(dayId) {
    setActiveDays((prev) =>
      prev.includes(dayId)
        ? prev.length > 1
          ? prev.filter((d) => d !== dayId)
          : prev
        : [...prev, dayId]
    );
  }

  function handleQuickAddSubject(e) {
    e.preventDefault();
    if (!quickSubject.trim()) return;
    addSubject({
      name: quickSubject.trim(),
      difficulty: quickDifficulty,
      examDate: null,
    });
    setQuickSubject("");
    setQuickDifficulty("Medium");
  }

  function cycleSubjectDifficulty(sub) {
    const order = ["Easy", "Medium", "Hard"];
    const current = sub.difficulty || "Medium";
    const next = order[(order.indexOf(current) + 1) % order.length];
    updateSubject(sub.id, { difficulty: next });
  }

  function buildPreview(nextSeed = shuffleSeed) {
    const slots = generateSmartSchedule({
      subjects,
      tasks,
      startTime,
      endTime,
      activeDays,
      blockMinutes,
      breakMinutes,
      mode,
      shuffleSeed: nextSeed,
    });
    setPreviewSlots(slots);
    setStep("preview");
  }

  function handleShuffle() {
    const nextSeed = shuffleSeed + 1;
    setShuffleSeed(nextSeed);
    buildPreview(nextSeed);
  }

  function handleRemoveSlot(tempId) {
    setPreviewSlots((prev) => prev.filter((s) => s.tempId !== tempId));
  }

  function handleUpdateSlot(tempId, field, value) {
    setPreviewSlots((prev) =>
      prev.map((s) => (s.tempId === tempId ? { ...s, [field]: value } : s))
    );
  }

  async function handleApply() {
    if (previewSlots.length === 0) return;
    setIsApplying(true);
    const upcoming7Dates = Array.from({ length: 7 }, (_, i) => getLocalDateStr(i));
    await addScheduleBulk(
      previewSlots.map((slot) => ({
        title: slot.title,
        subject: slot.subject,
        date: slot.date,
        startTime: slot.startTime,
        endTime: slot.endTime,
        completed: false,
        isGenerated: true,
      })),
      replaceExisting ? upcoming7Dates : null
    );
    setIsApplying(false);
    setStep("setup");
    onApplied?.(previewSlots.length);
    onClose();
  }

  // Group preview slots by date
  const groupedPreview = previewSlots.reduce((acc, slot) => {
    if (!acc[slot.date]) acc[slot.date] = [];
    acc[slot.date].push(slot);
    return acc;
  }, {});

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-[fadeIn_0.2s_ease]">
      <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-zinc-900 border border-zinc-800 rounded-3xl p-6 md:p-8 shadow-2xl modal-animation">
        {/* Top Header */}
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-zinc-800">
          <div>
            <div className="tagline-badge inline-flex items-center gap-2 px-3 py-1 rounded-full border border-zinc-800 bg-zinc-950 text-[11px] font-medium text-zinc-400 mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
              <span>
                {step === "setup"
                  ? "Step 1 of 2 • 30-Second Setup"
                  : `Step 2 of 2 • Preview & Tweak (${previewSlots.length} blocks)`}
              </span>
            </div>
            <h3 className="text-2xl font-bold tracking-tight text-white">
              Smart Schedule Generator
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              {step === "setup"
                ? "Generates a weighted, interleaved 7-day timetable matched to your peak energy and pending tasks."
                : "Review your generated week. Shuffle, edit any block, or apply it straight to your timetable."}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close generator"
            className="w-9 h-9 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white hover:border-zinc-600 transition shrink-0"
          >
            ✕
          </button>
        </div>

        {/* ================= STEP 1: SETUP ================= */}
        {step === "setup" && (
          <div className="mt-6 space-y-6">
            {/* Subjects Pool */}
            <div className="bg-zinc-950/60 border border-zinc-800 rounded-2xl p-4 md:p-5">
              <div className="flex items-center justify-between gap-3 mb-3">
                <div>
                  <h4 className="text-sm font-semibold text-white">
                    1. Your Subjects ({subjects.length})
                  </h4>
                  <p className="text-xs text-zinc-500">
                    Click a difficulty pill to cycle Easy / Medium / Hard. Hard subjects get more slots & earlier peak hours.
                  </p>
                </div>
              </div>

              {subjects.length > 0 ? (
                <div className="flex flex-wrap gap-2 mb-4">
                  {subjects.map((sub) => {
                    const diff = sub.difficulty || "Medium";
                    return (
                      <div
                        key={sub.id}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs"
                      >
                        <span className="font-medium text-white">{sub.name}</span>
                        <button
                          type="button"
                          onClick={() => cycleSubjectDifficulty(sub)}
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase cursor-pointer transition hover:scale-105 ${
                            DIFFICULTY_BADGE[diff] || DIFFICULTY_BADGE.Medium
                          }`}
                        >
                          {diff}
                        </button>
                        {sub.examDate && (
                          <span className="text-[10px] font-mono text-zinc-400">
                            ({sub.examDate})
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-amber-400 mb-3">
                  Add 2–6 subjects below to generate your weekly schedule.
                </p>
              )}

              {/* Quick Add Subject Inline */}
              <form onSubmit={handleQuickAddSubject} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  placeholder="Quick-add subject (e.g. DBMS, Operating Systems)..."
                  value={quickSubject}
                  onChange={(e) => setQuickSubject(e.target.value)}
                  className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-zinc-600"
                />
                <select
                  value={quickDifficulty}
                  onChange={(e) => setQuickDifficulty(e.target.value)}
                  className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-zinc-600"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition shrink-0"
                >
                  + Add Subject
                </button>
              </form>
            </div>

            {/* Study Window & Days */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-zinc-950/60 border border-zinc-800 rounded-2xl p-4 md:p-5">
                <h4 className="text-sm font-semibold text-white mb-2">
                  2. Daily Study Window
                </h4>
                <div className="flex flex-wrap gap-2 mb-3">
                  {WINDOW_PRESETS.map((preset) => {
                    const active = startTime === preset.start && endTime === preset.end;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setStartTime(preset.start);
                          setEndTime(preset.end);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                          active
                            ? "bg-white text-black border-white"
                            : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white"
                        }`}
                      >
                        {preset.label} ({preset.start}–{preset.end})
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold block mb-1">
                      Start Time
                    </label>
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-zinc-600"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold block mb-1">
                      End Time
                    </label>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-zinc-600"
                    />
                  </div>
                </div>
              </div>

              {/* Active Days & Mode */}
              <div className="bg-zinc-950/60 border border-zinc-800 rounded-2xl p-4 md:p-5 space-y-4">
                <div>
                  <h4 className="text-sm font-semibold text-white mb-2">
                    3. Study Days
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {DAYS_OF_WEEK.map((d) => {
                      const active = activeDays.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => toggleDay(d.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                            active
                              ? "bg-white text-black border-white"
                              : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white"
                          }`}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold block mb-1">
                      Block Length
                    </label>
                    <select
                      value={blockMinutes}
                      onChange={(e) => setBlockMinutes(Number(e.target.value))}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white outline-none"
                    >
                      <option value={25}>25 min (Pomodoro)</option>
                      <option value={45}>45 min (Deep)</option>
                      <option value={60}>60 min (Extended)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold block mb-1">
                      Break Between
                    </label>
                    <select
                      value={breakMinutes}
                      onChange={(e) => setBreakMinutes(Number(e.target.value))}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white outline-none"
                    >
                      <option value={5}>5 min break</option>
                      <option value={10}>10 min break</option>
                      <option value={15}>15 min break</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Strategy Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMode("balanced")}
                className={`p-4 rounded-2xl border text-left transition ${
                  mode === "balanced"
                    ? "bg-zinc-950 border-white shadow-md"
                    : "bg-zinc-950/50 border-zinc-800 hover:border-zinc-700"
                }`}
              >
                <p className="text-sm font-semibold text-white">
                  Balanced Semester Mode
                </p>
                <p className="text-xs text-zinc-400 mt-1">
                  Even weekly rotation weighted by difficulty, interleaved to boost retention.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode("crunch")}
                className={`p-4 rounded-2xl border text-left transition ${
                  mode === "crunch"
                    ? "bg-zinc-950 border-white shadow-md"
                    : "bg-zinc-950/50 border-zinc-800 hover:border-zinc-700"
                }`}
              >
                <p className="text-sm font-semibold text-white">
                  Exam Crunch Mode
                </p>
                <p className="text-xs text-zinc-400 mt-1">
                  Front-loads subjects with upcoming Exam Dates and prioritizes urgent prep.
                </p>
              </button>
            </div>

            {/* Setup Footer */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-800">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-300 hover:text-white transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={subjects.length === 0}
                onClick={() => buildPreview(shuffleSeed)}
                className="px-6 py-2.5 rounded-xl bg-white text-black text-sm font-semibold hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                Generate Preview →
              </button>
            </div>
          </div>
        )}

        {/* ================= STEP 2: PREVIEW & TWEAK ================= */}
        {step === "preview" && (
          <div className="mt-6 space-y-5">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-950/60 border border-zinc-800 rounded-2xl p-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep("setup")}
                  className="px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-300 hover:text-white transition"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={handleShuffle}
                  className="px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-semibold text-white hover:border-zinc-600 transition"
                >
                  ↻ Shuffle Order
                </button>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="rounded border-zinc-700"
                />
                <span>Replace existing sessions in next 7 days</span>
              </label>
            </div>

            {previewSlots.length === 0 ? (
              <div className="border border-dashed border-zinc-800 rounded-2xl p-10 text-center">
                <p className="text-sm text-zinc-400">
                  No slots fit in that time window. Try widening your Start/End time or reducing Block Length.
                </p>
              </div>
            ) : (
              <div className="space-y-4 max-h-[45vh] overflow-y-auto pr-1">
                {Object.entries(groupedPreview).map(([dateStr, daySlots]) => (
                  <div
                    key={dateStr}
                    className="bg-zinc-950/60 border border-zinc-800 rounded-2xl p-4"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="text-sm font-bold text-white">
                        {formatDisplayDate(dateStr)}
                      </h4>
                      <span className="text-[11px] font-mono text-zinc-500">
                        {daySlots.length} {daySlots.length === 1 ? "block" : "blocks"}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {daySlots.map((slot) => {
                        const isEditing = editingId === slot.tempId;
                        return (
                          <div
                            key={slot.tempId}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-900 border border-zinc-800 rounded-xl p-3"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span className="text-xs font-mono text-zinc-400 shrink-0">
                                {slot.startTime}–{slot.endTime}
                              </span>

                              {isEditing ? (
                                <input
                                  type="text"
                                  value={slot.title}
                                  onChange={(e) =>
                                    handleUpdateSlot(slot.tempId, "title", e.target.value)
                                  }
                                  onBlur={() => setEditingId(null)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") setEditingId(null);
                                  }}
                                  autoFocus
                                  className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs text-white outline-none"
                                />
                              ) : (
                                <p className="text-sm font-medium text-white truncate">
                                  {slot.title}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full border ${
                                  DIFFICULTY_BADGE[slot.difficulty] || DIFFICULTY_BADGE.Medium
                                }`}
                              >
                                {slot.difficulty}
                              </span>

                              <button
                                type="button"
                                onClick={() =>
                                  setEditingId(isEditing ? null : slot.tempId)
                                }
                                title="Edit title"
                                className="px-2 py-1 rounded-lg text-xs text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
                              >
                                {isEditing ? "Done" : "Edit"}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleRemoveSlot(slot.tempId)}
                                title="Remove slot"
                                className="px-2 py-1 rounded-lg text-xs text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition"
                              >
                                ✕
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Preview Footer */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-800">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-300 hover:text-white transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={previewSlots.length === 0 || isApplying}
                onClick={handleApply}
                className="px-6 py-2.5 rounded-xl bg-white text-black text-sm font-semibold hover:bg-zinc-200 disabled:opacity-40 transition"
              >
                {isApplying
                  ? "Applying..."
                  : `Apply ${previewSlots.length} Blocks to Schedule`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default ScheduleGeneratorModal;
