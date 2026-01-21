const STORAGE_KEYS = {
  logs: "ht_day_logs_v1",
  settings: "ht_settings_v1"
};

const state = {
  logs: [],
  settings: {},
  currentScreen: "overview",
  selectedHistoryDate: null
};

const elements = {};

function toLocalISODate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseLocalDate(dateStr) {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatDate(dateStr) {
  const date = parseLocalDate(dateStr);
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function startOfWeek(date) {
  const day = date.getDay();
  const diff = (day + 6) % 7;
  const start = new Date(date);
  start.setDate(date.getDate() - diff);
  start.setHours(0, 0, 0, 0);
  return start;
}

function normalizeLessons(raw) {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.map((item) => {
    if (typeof item === "string") {
      return { text: item, subject: "", completed: false };
    }
    return {
      text: typeof item.text === "string" ? item.text : (item.name || ""),
      subject: typeof item.subject === "string" ? item.subject : "",
      completed: typeof item.completed === "boolean" ? item.completed : false,
      notes: typeof item.notes === "string" ? item.notes : ""
    };
  }).filter((item) => item.text.length > 0);
}

function normalizeLogs(raw) {
  if (!Array.isArray(raw)) {
    return [];
  }
  const byDate = new Map();
  raw.forEach((entry) => {
    if (!entry || typeof entry.date !== "string") {
      return;
    }
    const log = {
      date: entry.date,
      lessons: normalizeLessons(entry.lessons || []),
      notes: typeof entry.notes === "string" ? entry.notes : ""
    };
    byDate.set(entry.date, log);
  });
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function loadLogs() {
  const raw = localStorage.getItem(STORAGE_KEYS.logs);
  if (!raw) {
    return [];
  }
  try {
    return normalizeLogs(JSON.parse(raw));
  } catch (error) {
    return [];
  }
}

function saveLogs() {
  localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(state.logs));
}

function loadSettings() {
  const raw = localStorage.getItem(STORAGE_KEYS.settings);
  if (!raw) {
    return { childName: "", schoolYearStart: "" };
  }
  try {
    const parsed = JSON.parse(raw);
    return {
      childName: typeof parsed.childName === "string" ? parsed.childName : "",
      schoolYearStart: typeof parsed.schoolYearStart === "string" ? parsed.schoolYearStart : ""
    };
  } catch (error) {
    return { childName: "", schoolYearStart: "" };
  }
}

function saveSettings() {
  localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
}

function getTodayDate() {
  return toLocalISODate(new Date());
}

function getLog(dateStr) {
  return state.logs.find((log) => log.date === dateStr) || null;
}

function getOrCreateLog(dateStr) {
  let log = getLog(dateStr);
  if (!log) {
    log = { date: dateStr, lessons: [], notes: "" };
    state.logs.push(log);
  }
  return log;
}

function upsertLog(log) {
  const index = state.logs.findIndex((entry) => entry.date === log.date);
  if (index === -1) {
    state.logs.push(log);
  } else {
    state.logs[index] = log;
  }
  state.logs = normalizeLogs(state.logs);
  saveLogs();
}

function computeStateForDate(logs, dateStr) {
  const sorted = normalizeLogs(logs);
  let rolledForward = [];
  let found = null;

  for (const log of sorted) {
    if (log.date > dateStr) {
      break;
    }

    const rolledIn = rolledForward.slice();
    const todayLessons = log.lessons.filter(l => !rolledIn.some(r => r.text === l.text && r.subject === l.subject));
    const allLessons = [...rolledIn, ...todayLessons];
    const completed = allLessons.filter(l => l.completed);
    const remaining = allLessons.filter(l => !l.completed);

    const dayState = {
      date: log.date,
      rolledIn,
      todayLessons,
      allLessons,
      completed,
      remaining
    };

    rolledForward = remaining;

    if (log.date === dateStr) {
      found = dayState;
    }
  }

  if (!found) {
    const rolledIn = rolledForward.slice();
    return {
      date: dateStr,
      rolledIn,
      todayLessons: [],
      allLessons: rolledIn.slice(),
      completed: [],
      remaining: rolledIn.slice()
    };
  }

  return found;
}

function computeAllStates(logs) {
  const sorted = normalizeLogs(logs);
  const states = [];
  let rolledForward = [];

  sorted.forEach((log) => {
    const rolledIn = rolledForward.slice();
    const todayLessons = log.lessons.filter(l => !rolledIn.some(r => r.text === l.text && r.subject === l.subject));
    const allLessons = [...rolledIn, ...todayLessons];
    const completed = allLessons.filter(l => l.completed);
    const remaining = allLessons.filter(l => !l.completed);

    states.push({
      date: log.date,
      rolledIn,
      todayLessons,
      allLessons,
      completed,
      remaining
    });

    rolledForward = remaining;
  });

  return states;
}

function getStatusLabel(state, withPrefix) {
  const remaining = state.remaining.length;
  if (remaining === 0) {
    return withPrefix ? "Today: Complete" : "Complete";
  }
  if (state.completed.length === 0) {
    return withPrefix ? "Today: Not started" : "Not started";
  }
  const message = `In progress (${remaining} remaining)`;
  return withPrefix ? `Today: ${message}` : message;
}

function cacheElements() {
  elements.appHeader = document.getElementById("appHeader");
  elements.childNameDisplay = document.getElementById("childNameDisplay");
  elements.todayDateDisplay = document.getElementById("todayDateDisplay");
  elements.todayStatusText = document.getElementById("todayStatusText");
  elements.needsAttentionEmpty = document.getElementById("needsAttentionEmpty");
  elements.needsAttentionGroups = document.getElementById("needsAttentionGroups");
  elements.rolledAttentionGroup = document.getElementById("rolledAttentionGroup");
  elements.plannedAttentionGroup = document.getElementById("plannedAttentionGroup");
  elements.rolledAttentionList = document.getElementById("rolledAttentionList");
  elements.plannedAttentionList = document.getElementById("plannedAttentionList");
  elements.weekDaysLogged = document.getElementById("weekDaysLogged");
  elements.weekLessonsCompleted = document.getElementById("weekLessonsCompleted");
  elements.weekDaysComplete = document.getElementById("weekDaysComplete");
  elements.todayLogDate = document.getElementById("todayLogDate");
  elements.rolledList = document.getElementById("rolledList");
  elements.rolledEmpty = document.getElementById("rolledEmpty");
  elements.subjectSelect = document.getElementById("subjectSelect");
  elements.plannedInput = document.getElementById("plannedInput");
  elements.addPlannedBtn = document.getElementById("addPlannedBtn");
  elements.plannedList = document.getElementById("plannedList");
  elements.plannedEmpty = document.getElementById("plannedEmpty");
  elements.notesInput = document.getElementById("notesInput");
  elements.historyList = document.getElementById("historyList");
  elements.historyEmpty = document.getElementById("historyEmpty");
  elements.historyDetailCard = document.getElementById("historyDetailCard");
  elements.historyDetailTitle = document.getElementById("historyDetailTitle");
  elements.historyDetailStatus = document.getElementById("historyDetailStatus");
  elements.historyDetailLessons = document.getElementById("historyDetailLessons");
  elements.historyDetailNotes = document.getElementById("historyDetailNotes");
  elements.childNameInput = document.getElementById("childNameInput");
  elements.schoolYearStartInput = document.getElementById("schoolYearStartInput");
  elements.exportFormatSelect = document.getElementById("exportFormatSelect");
  elements.exportMonthInput = document.getElementById("exportMonthInput");
  elements.exportBtn = document.getElementById("exportBtn");
  elements.resetDataBtn = document.getElementById("resetDataBtn");
  elements.navButtons = document.querySelectorAll(".bottom-nav button");
  elements.screens = {
    overview: document.getElementById("screen-overview"),
    today: document.getElementById("screen-today"),
    history: document.getElementById("screen-history"),
    settings: document.getElementById("screen-settings")
  };
}

function showScreen(name) {
  state.currentScreen = name;
  Object.entries(elements.screens).forEach(([key, screen]) => {
    screen.classList.toggle("is-active", key === name);
  });
  updateNav();
}

function updateNav() {
  elements.navButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.screen === state.currentScreen);
  });
}

function handleAddPlanned() {
  const text = elements.plannedInput.value.trim();
  const subject = elements.subjectSelect.value;
  if (!text || !subject) {
    return;
  }
  const today = getTodayDate();
  const log = getOrCreateLog(today);
  log.lessons.push({ text, subject, completed: false, notes: "" });
  upsertLog(log);
  elements.plannedInput.value = "";
  elements.subjectSelect.value = "";
  elements.plannedInput.focus();
  renderAll();
}

function toggleCompletion(dateStr, lessonIndex, isComplete) {
  const log = getOrCreateLog(dateStr);
  const todayState = computeStateForDate(state.logs, dateStr);
  const lesson = todayState.allLessons[lessonIndex];

  if (!lesson) return;

  const lessonInLog = log.lessons.find(l => l.text === lesson.text && l.subject === lesson.subject);
  if (lessonInLog) {
    lessonInLog.completed = isComplete;
  } else {
    log.lessons.push({ ...lesson, completed: isComplete });
  }

  upsertLog(log);
  renderAll();
}

function updateNotes(value) {
  const today = getTodayDate();
  const log = getOrCreateLog(today);
  log.notes = value;
  upsertLog(log);
}

function updateChildName(value) {
  state.settings.childName = value.trim();
  saveSettings();
  renderHeader();
}

function updateSchoolYearStart(value) {
  state.settings.schoolYearStart = value;
  saveSettings();
}

function bindEvents() {
  elements.appHeader.addEventListener("click", () => {
    showScreen("overview");
    renderAll();
  });
  elements.appHeader.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      showScreen("overview");
      renderAll();
    }
  });
  elements.navButtons.forEach((button) => {
    button.addEventListener("click", () => {
      showScreen(button.dataset.screen);
      renderAll();
    });
  });
  elements.addPlannedBtn.addEventListener("click", handleAddPlanned);
  elements.plannedInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleAddPlanned();
    }
  });
  elements.notesInput.addEventListener("input", (event) => {
    updateNotes(event.target.value);
  });
  elements.childNameInput.addEventListener("input", (event) => {
    updateChildName(event.target.value);
  });
  elements.schoolYearStartInput.addEventListener("change", (event) => {
    updateSchoolYearStart(event.target.value);
  });
  elements.exportBtn.addEventListener("click", handleExport);
  elements.resetDataBtn.addEventListener("click", resetData);
  elements.historyList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-date]");
    if (!button) {
      return;
    }
    state.selectedHistoryDate = button.dataset.date;
    renderHistory();
  });
}

function renderHeader() {
  const childName = state.settings.childName || "";
  elements.childNameDisplay.textContent = childName ? childName : "Single child";
  elements.todayDateDisplay.textContent = formatDate(getTodayDate());
}

function computeWeekStats() {
  const today = parseLocalDate(getTodayDate());
  const start = startOfWeek(today);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const startStr = toLocalISODate(start);
  const endStr = toLocalISODate(end);
  const states = computeAllStates(state.logs);
  const inWeek = states.filter((entry) => entry.date >= startStr && entry.date <= endStr);
  const daysLogged = inWeek.length;
  const lessonsCompleted = inWeek.reduce((total, entry) => total + entry.completed.length, 0);
  const daysComplete = inWeek.filter((entry) => entry.remaining.length === 0).length;
  return { daysLogged, lessonsCompleted, daysComplete };
}

function renderAttentionList(container, items, maxItems) {
  container.innerHTML = "";
  const limit = Math.min(items.length, maxItems);
  items.slice(0, limit).forEach((item) => {
    const row = document.createElement("div");
    row.className = "attention-item";
    const subject = item.subject ? `[${item.subject}] ` : "";
    row.textContent = subject + item.text;
    container.appendChild(row);
  });
  if (items.length > limit) {
    const more = document.createElement("div");
    more.className = "attention-item";
    more.textContent = `+${items.length - limit} more`;
    container.appendChild(more);
  }
}

function renderOverview() {
  const today = getTodayDate();
  const todayState = computeStateForDate(state.logs, today);
  elements.todayStatusText.textContent = getStatusLabel(todayState, true);

  const rolledAttention = todayState.rolledIn.filter(l => !l.completed);
  const todayAttention = todayState.todayLessons.filter(l => !l.completed);
  const hasAttention = rolledAttention.length > 0 || todayAttention.length > 0;

  elements.needsAttentionEmpty.style.display = hasAttention ? "none" : "block";
  elements.needsAttentionGroups.style.display = hasAttention ? "grid" : "none";
  elements.rolledAttentionGroup.style.display = rolledAttention.length ? "block" : "none";
  elements.plannedAttentionGroup.style.display = todayAttention.length ? "block" : "none";
  renderAttentionList(elements.rolledAttentionList, rolledAttention, 3);
  renderAttentionList(elements.plannedAttentionList, todayAttention, 3);

  const weekStats = computeWeekStats();
  elements.weekDaysLogged.textContent = weekStats.daysLogged;
  elements.weekLessonsCompleted.textContent = weekStats.lessonsCompleted;
  elements.weekDaysComplete.textContent = weekStats.daysComplete;
}

function renderLessonList(container, items, dateStr, startIndex) {
  container.innerHTML = "";
  items.forEach((item, index) => {
    const row = document.createElement("label");
    row.className = "lesson-item";
    if (item.completed) {
      row.classList.add("completed");
    }
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = item.completed;
    checkbox.addEventListener("change", () => {
      toggleCompletion(dateStr, startIndex + index, checkbox.checked);
    });
    const text = document.createElement("span");
    const subject = item.subject ? `[${item.subject}] ` : "";
    text.textContent = subject + item.text;
    row.appendChild(checkbox);
    row.appendChild(text);
    container.appendChild(row);
  });
}

function renderToday() {
  const today = getTodayDate();
  const todayState = computeStateForDate(state.logs, today);
  elements.todayLogDate.textContent = formatDate(today);

  renderLessonList(elements.rolledList, todayState.rolledIn, today, 0);
  elements.rolledEmpty.style.display = todayState.rolledIn.length ? "none" : "block";

  renderLessonList(elements.plannedList, todayState.todayLessons, today, todayState.rolledIn.length);
  elements.plannedEmpty.style.display = todayState.todayLessons.length ? "none" : "block";

  const log = getLog(today);
  elements.notesInput.value = log ? log.notes : "";
}

function renderHistoryDetail(dayState) {
  elements.historyDetailCard.style.display = "block";
  elements.historyDetailTitle.textContent = formatDate(dayState.date);
  elements.historyDetailStatus.textContent = getStatusLabel(dayState, false);

  elements.historyDetailLessons.innerHTML = "";

  if (dayState.allLessons.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No lessons logged for this day.";
    elements.historyDetailLessons.appendChild(empty);
  } else {
    dayState.allLessons.forEach((lesson) => {
      const row = document.createElement("div");
      row.className = "lesson-item";
      if (lesson.completed) {
        row.classList.add("completed");
      }
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = lesson.completed;
      checkbox.disabled = true;
      const text = document.createElement("span");
      const subject = lesson.subject ? `[${lesson.subject}] ` : "";
      text.textContent = subject + lesson.text;
      row.appendChild(checkbox);
      row.appendChild(text);
      elements.historyDetailLessons.appendChild(row);
    });
  }

  const log = getLog(dayState.date);
  const notes = log && log.notes ? log.notes.trim() : "";
  elements.historyDetailNotes.textContent = notes ? `Notes: ${notes}` : "No notes for this day.";
  elements.historyDetailNotes.classList.toggle("empty-state", !notes);
}

function renderHistory() {
  const states = computeAllStates(state.logs).sort((a, b) => b.date.localeCompare(a.date));
  elements.historyList.innerHTML = "";

  if (states.length === 0) {
    elements.historyEmpty.style.display = "block";
    elements.historyDetailCard.style.display = "none";
    return;
  }

  elements.historyEmpty.style.display = "none";
  states.forEach((entry) => {
    const row = document.createElement("div");
    row.className = "history-item";

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.date = entry.date;
    button.textContent = formatDate(entry.date);

    const status = document.createElement("div");
    status.className = "history-status";
    status.textContent = getStatusLabel(entry, false);

    row.appendChild(button);
    row.appendChild(status);
    elements.historyList.appendChild(row);
  });

  const selected = state.selectedHistoryDate
    ? states.find((entry) => entry.date === state.selectedHistoryDate)
    : null;

  if (selected) {
    renderHistoryDetail(selected);
  } else {
    elements.historyDetailCard.style.display = "none";
  }
}

function renderSettings() {
  elements.childNameInput.value = state.settings.childName || "";
  elements.schoolYearStartInput.value = state.settings.schoolYearStart || "";

  const today = new Date();
  const currentMonth = toLocalISODate(today).substring(0, 7);
  elements.exportMonthInput.value = currentMonth;
}

function renderAll() {
  renderHeader();
  renderOverview();
  renderToday();
  renderHistory();
  renderSettings();
  updateNav();
}

function handleExport() {
  const format = elements.exportFormatSelect.value;
  const monthInput = elements.exportMonthInput.value;

  if (format === "monthly-pdf" || format === "csv") {
    if (!monthInput) {
      alert("Please select a month for monthly exports.");
      return;
    }
    const [year, month] = monthInput.split("-").map(Number);
    if (format === "monthly-pdf") {
      exportMonthlyPDF(year, month);
    } else {
      exportCSV(year, month);
    }
  } else if (format === "yearly-pdf") {
    const year = monthInput ? parseInt(monthInput.split("-")[0]) : new Date().getFullYear();
    exportYearlyPDF(year);
  } else if (format === "json") {
    exportJSON();
  }
}

function exportMonthlyPDF(year, month) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();

  const monthName = new Date(year, month - 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const childName = state.settings.childName || "Single child";

  doc.setFontSize(16);
  doc.text("Homeschool Instruction Log", 14, 20);
  doc.setFontSize(12);
  doc.text(childName, 14, 28);
  doc.text(monthName, 14, 34);

  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const endDate = `${year}-${String(month).padStart(2, "0")}-31`;
  const monthLogs = state.logs.filter(log => log.date >= startDate && log.date <= endDate);

  const tableData = [];
  monthLogs.forEach(log => {
    const dayState = computeStateForDate(state.logs, log.date);
    const formattedDate = formatDate(log.date);

    if (dayState.allLessons.length === 0) {
      tableData.push([formattedDate, "No lessons", "", "", ""]);
    } else {
      dayState.allLessons.forEach((lesson, index) => {
        tableData.push([
          index === 0 ? formattedDate : "",
          lesson.text,
          lesson.subject,
          lesson.completed ? "Yes" : "No",
          lesson.notes || ""
        ]);
      });
      if (log.notes) {
        tableData.push(["", `Day notes: ${log.notes}`, "", "", ""]);
      }
    }
  });

  doc.autoTable({
    startY: 40,
    head: [["Date", "Lesson Description", "Subject", "Completed", "Notes"]],
    body: tableData,
    theme: "grid",
    styles: { fontSize: 9 }
  });

  doc.save(`homeschool-log-${year}-${String(month).padStart(2, "0")}.pdf`);
}

function exportYearlyPDF(year) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();

  const childName = state.settings.childName || "Single child";

  doc.setFontSize(16);
  doc.text("Homeschool Instruction Log", 14, 20);
  doc.setFontSize(12);
  doc.text(childName, 14, 28);
  doc.text(`Year ${year}`, 14, 34);

  const startDate = `${year}-01-01`;
  const endDate = `${year}-12-31`;
  const yearLogs = state.logs.filter(log => log.date >= startDate && log.date <= endDate);

  const tableData = [];
  yearLogs.forEach(log => {
    const dayState = computeStateForDate(state.logs, log.date);
    const formattedDate = formatDate(log.date);

    if (dayState.allLessons.length === 0) {
      tableData.push([formattedDate, "No lessons", "", "", ""]);
    } else {
      dayState.allLessons.forEach((lesson, index) => {
        tableData.push([
          index === 0 ? formattedDate : "",
          lesson.text,
          lesson.subject,
          lesson.completed ? "Yes" : "No",
          lesson.notes || ""
        ]);
      });
      if (log.notes) {
        tableData.push(["", `Day notes: ${log.notes}`, "", "", ""]);
      }
    }
  });

  doc.autoTable({
    startY: 40,
    head: [["Date", "Lesson Description", "Subject", "Completed", "Notes"]],
    body: tableData,
    theme: "grid",
    styles: { fontSize: 9 }
  });

  doc.save(`homeschool-log-${year}.pdf`);
}

function exportCSV(year, month) {
  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const endDate = `${year}-${String(month).padStart(2, "0")}-31`;
  const monthLogs = state.logs.filter(log => log.date >= startDate && log.date <= endDate);

  let csv = "Date,Lesson,Subject,Completed,Day Notes,Lesson Notes\n";

  monthLogs.forEach(log => {
    const dayState = computeStateForDate(state.logs, log.date);
    const dayNotes = log.notes || "";

    if (dayState.allLessons.length === 0) {
      csv += `"${log.date}","No lessons","","","${dayNotes.replace(/"/g, '""')}",""\n`;
    } else {
      dayState.allLessons.forEach(lesson => {
        csv += `"${log.date}","${lesson.text.replace(/"/g, '""')}","${lesson.subject}","${lesson.completed ? "Yes" : "No"}","${dayNotes.replace(/"/g, '""')}","${(lesson.notes || "").replace(/"/g, '""')}"\n`;
      });
    }
  });

  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `homeschool-log-${year}-${String(month).padStart(2, "0")}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function exportJSON() {
  const payload = JSON.stringify({ settings: state.settings, logs: state.logs }, null, 2);
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `homeschool-tracker-${getTodayDate()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function resetData() {
  const confirmed = window.confirm("Reset all logs and settings? This cannot be undone.");
  if (!confirmed) {
    return;
  }
  localStorage.removeItem(STORAGE_KEYS.logs);
  localStorage.removeItem(STORAGE_KEYS.settings);
  state.logs = [];
  state.settings = { childName: "", schoolYearStart: "" };
  state.selectedHistoryDate = null;
  renderAll();
}

function init() {
  cacheElements();
  state.logs = loadLogs();
  state.settings = loadSettings();
  bindEvents();
  showScreen("overview");
  renderAll();
}

document.addEventListener("DOMContentLoaded", init);
