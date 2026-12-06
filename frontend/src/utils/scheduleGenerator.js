// Smart Rule-Based Study Schedule Generator & Rebalancer

const PRIORITY_RANK = { High: 3, Medium: 2, Low: 1 };
const DIFFICULTY_WEIGHT = { Hard: 3, Medium: 2, Easy: 1 };

export function timeToMinutes(timeStr) {
  if (!timeStr || !timeStr.includes(":")) return 0;
  const [h, m] = timeStr.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(totalMinutes) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60)
    .toString()
    .padStart(2, "0");
  const m = (clamped % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

export function getLocalDateStr(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toLocaleDateString("en-CA");
}

function daysUntil(dateStr, fromDateStr) {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  const base = new Date(`${fromDateStr}T00:00:00`);
  if (Number.isNaN(target.getTime()) || Number.isNaN(base.getTime())) return null;
  return Math.ceil((target - base) / (1000 * 60 * 60 * 24));
}

function getSubjectWeight(subject, mode, todayStr) {
  let weight = DIFFICULTY_WEIGHT[subject.difficulty] || 2;
  if (mode === "crunch" && subject.examDate) {
    const daysLeft = daysUntil(subject.examDate, todayStr);
    if (daysLeft !== null && daysLeft >= 0) {
      if (daysLeft <= 3) weight += 4;
      else if (daysLeft <= 7) weight += 3;
      else if (daysLeft <= 14) weight += 2;
      else if (daysLeft <= 30) weight += 1;
    }
  }
  return weight;
}

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Generates a 7-day smart study timetable from subjects, tasks, and user preferences.
 */
export function generateSmartSchedule({
  subjects = [],
  tasks = [],
  startTime = "18:00",
  endTime = "22:00",
  activeDays = [1, 2, 3, 4, 5, 6], // 0=Sun .. 6=Sat
  blockMinutes = 45,
  breakMinutes = 10,
  mode = "balanced", // "balanced" | "crunch"
  shuffleSeed = 1,
}) {
  const validSubjects = subjects.filter((s) => s?.name?.trim());
  if (validSubjects.length === 0) return [];

  const startMin = timeToMinutes(startTime);
  const endMin = timeToMinutes(endTime);
  if (endMin <= startMin || blockMinutes <= 0) return [];

  // Build daily time slots within the study window
  const dailySlots = [];
  let cursor = startMin;
  while (cursor + blockMinutes <= endMin) {
    dailySlots.push({
      startTime: minutesToTime(cursor),
      endTime: minutesToTime(cursor + blockMinutes),
    });
    cursor += blockMinutes + Math.max(0, breakMinutes);
  }
  if (dailySlots.length === 0) return [];

  const todayStr = getLocalDateStr(0);
  const rand = seededRandom(shuffleSeed);

  // Compute weights & sort subjects
  const weightedSubjects = validSubjects
    .map((sub) => ({
      ...sub,
      weight: getSubjectWeight(sub, mode, todayStr),
      randOrder: rand(),
    }))
    .sort((a, b) => b.weight - a.weight || a.randOrder - b.randOrder);

  // Pre-index pending tasks per subject (High -> Medium -> Low, earliest dueDate first)
  const pendingTasksBySubject = {};
  for (const sub of weightedSubjects) {
    const key = sub.name.trim().toLowerCase();
    pendingTasksBySubject[key] = tasks
      .filter((t) => !t.completed && t.subject?.trim().toLowerCase() === key)
      .sort((a, b) => {
        const pDiff = (PRIORITY_RANK[b.priority] || 2) - (PRIORITY_RANK[a.priority] || 2);
        if (pDiff !== 0) return pDiff;
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return 0;
      });
  }
  const taskCursorBySubject = {};

  // Build weighted pool for fair distribution across the week
  const pool = [];
  weightedSubjects.forEach((sub) => {
    for (let i = 0; i < sub.weight; i++) {
      pool.push(sub);
    }
  });

  let poolIdx = Math.floor(rand() * pool.length);
  const generated = [];

  for (let offset = 0; offset < 7; offset++) {
    const dateObj = new Date();
    dateObj.setDate(dateObj.getDate() + offset);
    const dayOfWeek = dateObj.getDay();
    if (!activeDays.includes(dayOfWeek)) continue;

    const dateStr = dateObj.toLocaleDateString("en-CA");
    const dayPicked = [];

    for (let slotIdx = 0; slotIdx < dailySlots.length; slotIdx++) {
      let chosen = null;
      const lastPickedName = dayPicked[dayPicked.length - 1]?.name;

      // Try to avoid scheduling the same subject back-to-back on the same day
      for (let attempt = 0; attempt < pool.length; attempt++) {
        const candidate = pool[(poolIdx + attempt) % pool.length];
        if (weightedSubjects.length === 1 || candidate.name !== lastPickedName) {
          chosen = candidate;
          poolIdx = (poolIdx + attempt + 1) % pool.length;
          break;
        }
      }
      if (!chosen) {
        chosen = pool[poolIdx % pool.length];
        poolIdx = (poolIdx + 1) % pool.length;
      }
      dayPicked.push(chosen);
    }

    // Peak Energy Matching:
    // Sort today's picked subjects so Hard / higher-weight subjects go in earlier slots,
    // while keeping interleaving where possible
    const sortedForPeak = [...dayPicked].sort((a, b) => b.weight - a.weight);
    const interleavedPeak = [];
    const remaining = [...sortedForPeak];
    while (remaining.length > 0) {
      const prevName = interleavedPeak[interleavedPeak.length - 1]?.name;
      const nextIdx = remaining.findIndex((item) => item.name !== prevName);
      if (nextIdx !== -1) {
        interleavedPeak.push(remaining.splice(nextIdx, 1)[0]);
      } else {
        interleavedPeak.push(remaining.shift());
      }
    }

    interleavedPeak.forEach((sub, slotIdx) => {
      const slot = dailySlots[slotIdx];
      const key = sub.name.trim().toLowerCase();
      const subTasks = pendingTasksBySubject[key] || [];
      const usedIdx = taskCursorBySubject[key] || 0;

      let title;
      if (usedIdx < subTasks.length) {
        title = `${sub.name} — ${subTasks[usedIdx].title}`;
        taskCursorBySubject[key] = usedIdx + 1;
      } else if (mode === "crunch" && sub.examDate) {
        title = `${sub.name} — Exam Prep & Practice`;
      } else if (sub.difficulty === "Hard") {
        title = `${sub.name} — Deep Focus & Problem Solving`;
      } else {
        title = `${sub.name} — Revision & Practice`;
      }

      generated.push({
        tempId: `${dateStr}-${slotIdx}-${sub.name}`,
        title,
        subject: sub.name,
        difficulty: sub.difficulty || "Medium",
        date: dateStr,
        startTime: slot.startTime,
        endTime: slot.endTime,
        completed: false,
        isGenerated: true,
      });
    });
  }

  return generated;
}

/**
 * Finds today's uncompleted sessions and moves them into open non-overlapping slots
 * across the next 6 days.
 */
export function computeMissedTodayRebalance({
  schedule = [],
  windowStart = "18:00",
  windowEnd = "22:00",
  breakMinutes = 10,
}) {
  const todayStr = getLocalDateStr(0);
  const missed = schedule.filter((s) => s.date === todayStr && !s.completed);
  if (missed.length === 0) return [];

  const minStart = timeToMinutes(windowStart);
  const maxEnd = Math.max(timeToMinutes(windowEnd), 22 * 60);

  // Track occupied intervals per upcoming date
  const occupiedByDate = {};
  for (let offset = 1; offset <= 6; offset++) {
    const dStr = getLocalDateStr(offset);
    occupiedByDate[dStr] = schedule
      .filter((s) => s.date === dStr)
      .map((s) => ({
        start: timeToMinutes(s.startTime),
        end: timeToMinutes(s.endTime),
      }))
      .sort((a, b) => a.start - b.start);
  }

  const updates = [];

  for (const item of missed) {
    const duration = Math.max(
      15,
      timeToMinutes(item.endTime) - timeToMinutes(item.startTime) || 45
    );
    let placed = false;

    for (let offset = 1; offset <= 6 && !placed; offset++) {
      const dStr = getLocalDateStr(offset);
      const intervals = occupiedByDate[dStr];
      let candidateStart = minStart;

      while (candidateStart + duration <= maxEnd) {
        const candidateEnd = candidateStart + duration;
        const conflict = intervals.find(
          (iv) => candidateStart < iv.end && candidateEnd > iv.start
        );
        if (!conflict) {
          intervals.push({ start: candidateStart, end: candidateEnd });
          intervals.sort((a, b) => a.start - b.start);
          updates.push({
            id: item.id,
            updates: {
              date: dStr,
              startTime: minutesToTime(candidateStart),
              endTime: minutesToTime(candidateEnd),
            },
          });
          placed = true;
          break;
        }
        candidateStart = conflict.end + breakMinutes;
      }
    }
  }

  return updates;
}
