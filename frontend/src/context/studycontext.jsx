import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../services/api";

const StudyContext = createContext();

// Helper to retrieve persisted items while purging legacy mock data
function loadAndSanitizeStorage(key, isLegacyMock) {
  const saved = localStorage.getItem(key);
  if (!saved) return [];
  try {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    const cleaned = parsed.filter((item) => !isLegacyMock(item));
    if (cleaned.length !== parsed.length) {
      localStorage.setItem(key, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return [];
  }
}

export function StudyProvider({ children }) {
  // =========================
  // TASKS
  // =========================
  const [tasks, setTasks] = useState(() =>
    loadAndSanitizeStorage("study-mate-tasks", (t) =>
      (t.id === "1" && t.title === "Study JavaScript") ||
      (t.id === "2" && t.title === "Complete React Module")
    )
  );

  useEffect(() => {
    localStorage.setItem("study-mate-tasks", JSON.stringify(tasks));
  }, [tasks]);

  async function addTask(task) {
    const tempId = String(Date.now());
    const optimisticTask = { ...task, id: tempId, completed: false };
    setTasks((prev) => [optimisticTask, ...prev]);

    try {
      const savedTask = await api.createTask({
        title: task.title,
        subject: task.subject || "General",
        priority: task.priority || "Medium",
        dueDate: task.dueDate || null,
        completed: false,
      });
      setTasks((prev) =>
        prev.map((t) => (t.id === tempId ? savedTask : t))
      );
    } catch {
      // Saved locally in state & localStorage fallback
    }
  }

  async function toggleTask(id) {
    setTasks((prev) =>
      prev.map((task) =>
        task.id === id ? { ...task, completed: !task.completed } : task
      )
    );
    try {
      await api.toggleTask(id);
    } catch {
      // local fallback
    }
  }

  async function deleteTask(id) {
    setTasks((prev) => prev.filter((task) => task.id !== id));
    try {
      await api.deleteTask(id);
    } catch {
      // local fallback
    }
  }

  async function updateTask(id, updates) {
    setTasks((prev) =>
      prev.map((task) => (task.id === id ? { ...task, ...updates } : task))
    );
    try {
      await api.updateTask(id, updates);
    } catch {
      // local fallback
    }
  }

  // =========================
  // NOTES
  // =========================
  const [notes, setNotes] = useState(() =>
    loadAndSanitizeStorage("study-mate-notes", (n) =>
      n.id === "1" && n.title === "React Basics"
    )
  );

  useEffect(() => {
    localStorage.setItem("study-mate-notes", JSON.stringify(notes));
  }, [notes]);

  async function addNote(note) {
    const tempId = String(Date.now());
    const optimisticNote = { ...note, id: tempId };
    setNotes((prev) => [optimisticNote, ...prev]);

    try {
      const savedNote = await api.createNote({
        title: note.title,
        subject: note.subject || "General",
        content: note.content || "",
      });
      setNotes((prev) =>
        prev.map((n) => (n.id === tempId ? savedNote : n))
      );
    } catch {
      // local fallback
    }
  }

  async function deleteNote(id) {
    setNotes((prev) => prev.filter((note) => note.id !== id));
    try {
      await api.deleteNote(id);
    } catch {
      // local fallback
    }
  }

  async function updateNote(id, updates) {
    setNotes((prev) =>
      prev.map((note) => (note.id === id ? { ...note, ...updates } : note))
    );
    try {
      await api.updateNote(id, updates);
    } catch {
      // local fallback
    }
  }

  // =========================
  // SUBJECTS
  // =========================
  const [subjects, setSubjects] = useState(() =>
    loadAndSanitizeStorage("study-mate-subjects", (s) =>
      (s.id === "1" && s.name === "JavaScript") ||
      (s.id === "2" && s.name === "React")
    )
  );

  useEffect(() => {
    localStorage.setItem("study-mate-subjects", JSON.stringify(subjects));
  }, [subjects]);

  async function addSubject(subjectInput) {
    const name = typeof subjectInput === "string" ? subjectInput : subjectInput.name;
    const difficulty =
      typeof subjectInput === "object" && subjectInput.difficulty
        ? subjectInput.difficulty
        : "Medium";
    const examDate =
      typeof subjectInput === "object" && subjectInput.examDate
        ? subjectInput.examDate
        : null;

    const tempId = String(Date.now());
    const optimisticSub = {
      id: tempId,
      name,
      tasks: 0,
      progress: 0,
      difficulty,
      examDate,
    };
    setSubjects((prev) => [...prev, optimisticSub]);

    try {
      const savedSub = await api.createSubject({
        name,
        tasks: 0,
        progress: 0,
        difficulty,
        examDate,
      });
      setSubjects((prev) =>
        prev.map((s) => (s.id === tempId ? savedSub : s))
      );
    } catch {
      // local fallback
    }
  }

  async function updateSubject(id, updates) {
    setSubjects((prev) =>
      prev.map((subject) =>
        subject.id === id ? { ...subject, ...updates } : subject
      )
    );
    try {
      await api.updateSubject(id, updates);
    } catch {
      // local fallback
    }
  }

  async function deleteSubject(id) {
    setSubjects((prev) => prev.filter((subject) => subject.id !== id));
    try {
      await api.deleteSubject(id);
    } catch {
      // local fallback
    }
  }

  // =========================
  // SCHEDULE
  // =========================
  const [schedule, setSchedule] = useState(() =>
    loadAndSanitizeStorage("study-mate-schedule", (item) =>
      (item.id === "1" && item.title === "React Practice") ||
      (item.id === "2" && item.title === "DBMS Revision")
    )
  );

  useEffect(() => {
    localStorage.setItem("study-mate-schedule", JSON.stringify(schedule));
  }, [schedule]);

  async function addSchedule(item) {
    const tempId = String(Date.now());
    const optimisticItem = {
      completed: false,
      isGenerated: false,
      ...item,
      id: tempId,
    };
    setSchedule((prev) => [...prev, optimisticItem]);

    try {
      const savedItem = await api.createSchedule({
        title: item.title,
        subject: item.subject || "General",
        date: item.date,
        startTime: item.startTime,
        endTime: item.endTime,
        completed: Boolean(item.completed),
        isGenerated: Boolean(item.isGenerated),
      });
      setSchedule((prev) =>
        prev.map((s) => (s.id === tempId ? savedItem : s))
      );
    } catch {
      // local fallback
    }
  }

  async function addScheduleBulk(items, replaceDates = null) {
    const baseTime = Date.now();
    const optimisticItems = items.map((item, idx) => ({
      completed: false,
      isGenerated: true,
      ...item,
      id: `${baseTime}-${idx}`,
    }));
    const tempIds = new Set(optimisticItems.map((i) => i.id));

    setSchedule((prev) => {
      const filtered = replaceDates?.length
        ? prev.filter((s) => !replaceDates.includes(s.date))
        : prev;
      return [...filtered, ...optimisticItems];
    });

    try {
      const savedItems = await api.createScheduleBulk(
        items.map((item) => ({
          title: item.title,
          subject: item.subject || "General",
          date: item.date,
          startTime: item.startTime,
          endTime: item.endTime,
          completed: Boolean(item.completed),
          isGenerated: item.isGenerated ?? true,
        })),
        replaceDates
      );
      if (Array.isArray(savedItems)) {
        setSchedule((prev) => [
          ...prev.filter((s) => !tempIds.has(s.id)),
          ...savedItems,
        ]);
      }
    } catch {
      // local fallback
    }
  }

  async function toggleSchedule(id) {
    setSchedule((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, completed: !item.completed } : item
      )
    );
    try {
      await api.toggleSchedule(id);
    } catch {
      // local fallback
    }
  }

  async function deleteSchedule(id) {
    setSchedule((prev) => prev.filter((item) => item.id !== id));
    try {
      await api.deleteSchedule(id);
    } catch {
      // local fallback
    }
  }

  async function updateSchedule(id, updates) {
    setSchedule((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );
    try {
      await api.updateSchedule(id, updates);
    } catch {
      // local fallback
    }
  }

  // =========================
  // STUDY SESSIONS
  // =========================
  const [sessions, setSessions] = useState(() => {
    const savedSessions = localStorage.getItem("study-mate-sessions");
    return savedSessions ? Number(savedSessions) : 0;
  });

  useEffect(() => {
    localStorage.setItem("study-mate-sessions", String(sessions));
  }, [sessions]);

  const completeSession = useCallback(async () => {
    setSessions((prev) => prev + 1);
    try {
      await api.recordSession();
    } catch {
      // local fallback
    }
  }, []);

  // =========================
  // FEEDBACK
  // =========================
  async function sendFeedback(item) {
    try {
      await api.sendFeedback(item);
    } catch {
      // local fallback
    }
  }

  // =========================
  // FULL RESET (FRONTEND + BACKEND)
  // =========================
  async function resetAllData() {
    setTasks([]);
    setNotes([]);
    setSubjects([]);
    setSchedule([]);
    setSessions(0);

    try {
      await api.resetAllData();
    } catch {
      // local fallback if offline
    }
  }

  // =========================
  // CLOUD SYNC & STATUS
  // =========================
  const [isCloudConnected, setIsCloudConnected] = useState(false);

  const syncFromCloud = useCallback(async () => {
    try {
      const [cloudTasks, cloudNotes, cloudSubjects, cloudSchedule, cloudSessions] =
        await Promise.all([
          api.getTasks().catch(() => null),
          api.getNotes().catch(() => null),
          api.getSubjects().catch(() => null),
          api.getSchedule().catch(() => null),
          api.getSessions().catch(() => null),
        ]);

      if (Array.isArray(cloudTasks)) {
        setTasks(cloudTasks);
        setIsCloudConnected(true);
      } else {
        setIsCloudConnected(false);
      }

      if (Array.isArray(cloudNotes)) {
        setNotes(cloudNotes);
      }
      if (Array.isArray(cloudSubjects)) {
        setSubjects(cloudSubjects);
      }
      if (Array.isArray(cloudSchedule)) {
        setSchedule(cloudSchedule);
      }
      if (cloudSessions && typeof cloudSessions.sessions === "number") {
        setSessions(cloudSessions.sessions);
      }
    } catch (err) {
      setIsCloudConnected(false);
      console.warn("[StudyMate Cloud] Fallback to local storage:", err.message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    syncFromCloud();

    // Automatically re-sync whenever user returns to the tab (e.g. after modifying backend/database)
    const handleFocus = () => {
      syncFromCloud();
    };
    window.addEventListener("focus", handleFocus);
    return () => {
      window.removeEventListener("focus", handleFocus);
    };
  }, [syncFromCloud]);

  // =========================
  // THEME
  // =========================
  const [theme, setTheme] = useState(
    () => localStorage.getItem("study-mate-theme") || "dark"
  );

  useEffect(() => {
    localStorage.setItem("study-mate-theme", theme);
    const root = document.documentElement;

    function applyResolvedTheme(resolved) {
      if (resolved === "dark") {
        root.classList.remove("light");
        root.classList.add("dark");
      } else {
        root.classList.remove("dark");
        root.classList.add("light");
      }
    }

    if (theme === "system") {
      const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      applyResolvedTheme(mediaQuery.matches ? "dark" : "light");

      const listener = (e) => {
        applyResolvedTheme(e.matches ? "dark" : "light");
      };
      mediaQuery.addEventListener("change", listener);
      return () => mediaQuery.removeEventListener("change", listener);
    } else {
      applyResolvedTheme(theme);
    }
  }, [theme]);

  // =========================
  // PROVIDER
  // =========================
  return (
    <StudyContext.Provider
      value={{
        // Tasks
        tasks,
        addTask,
        updateTask,
        toggleTask,
        deleteTask,

        // Notes
        notes,
        addNote,
        updateNote,
        deleteNote,

        // Subjects
        subjects,
        addSubject,
        updateSubject,
        deleteSubject,

        // Schedule
        schedule,
        addSchedule,
        addScheduleBulk,
        updateSchedule,
        toggleSchedule,
        deleteSchedule,

        // Timer
        sessions,
        completeSession,

        // Feedback
        sendFeedback,

        // Reset
        resetAllData,

        // Theme
        theme,
        setTheme,

        // Cloud Connection & Sync
        isCloudConnected,
        refreshCloudData: syncFromCloud,
      }}
    >
      {children}
    </StudyContext.Provider>
  );
}

// =========================
// CUSTOM HOOK
// =========================
// eslint-disable-next-line react-refresh/only-export-components
export function useStudy() {
  return useContext(StudyContext);
}