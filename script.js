const STORAGE_KEY = "kanban-cards";
const ARCHIVE_STORAGE_KEY = "kanban-archive";
const THEME_STORAGE_KEY = "kanban-theme";
const STORAGE_VERSION_KEY = "kanban-storage-version";
const PENDING_STORAGE_KEY = "kanban-state-pending";
const STORAGE_VERSION = "2";
const FEEDBACK_OPTIONS = [
  { value: "weak", emoji: "👎", label: "ضعیف" },
  { value: "good", emoji: "👍", label: "خوب" },
  { value: "great", emoji: "🤩", label: "خیلی خوب" },
];
const PRIORITY_OPTIONS = [
  { value: "low", label: "کم" },
  { value: "medium", label: "متوسط" },
  { value: "high", label: "فوری" },
];
const STATUS_LABELS = {
  todo: "برای انجام",
  doing: "در حال انجام",
  done: "انجام‌شده",
};
const persianCalendarParts = new Intl.DateTimeFormat(
  "en-u-ca-persian-nu-latn",
  { year: "numeric", month: "numeric", day: "numeric" },
);
const persianMonthFormatter = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  year: "numeric",
  month: "long",
});
const persianDayFormatter = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  day: "numeric",
});
const weekdayFormatter = new Intl.DateTimeFormat("fa-IR", {
  weekday: "long",
});

const cardDialog = document.querySelector("#card-dialog");
const cardForm = document.querySelector("#card-form");
const dialogTitle = document.querySelector("#dialog-title");
const titleInput = document.querySelector("#card-title");
const subjectInput = document.querySelector("#card-subject");
const noteInput = document.querySelector("#card-note");
const dateInput = document.querySelector("#card-date");
const statusInput = document.querySelector("#card-status");
const priorityInput = document.querySelector("#card-priority");
const addButton = document.querySelector("#add-card-button");
const cancelButton = document.querySelector("#cancel-button");
const searchInput = document.querySelector("#search-input");
const undoToast = document.querySelector("#undo-toast");
const undoButton = document.querySelector("#undo-delete-button");
const calendarMonth = document.querySelector("#calendar-month");
const calendarDays = document.querySelector("#calendar-days");
const previousMonthButton = document.querySelector("#previous-month");
const nextMonthButton = document.querySelector("#next-month");
const themeToggle = document.querySelector("#theme-toggle");
const themeToggleLabel = document.querySelector("#theme-toggle-label");
const storageError = document.querySelector("#storage-error");
const archiveSearchInput = document.querySelector("#archive-search");
const archiveDateFilter = document.querySelector("#archive-date-filter");
const archivePriorityFilter = document.querySelector("#archive-priority-filter");
const clearArchiveFiltersButton = document.querySelector("#clear-archive-filters");
const archiveList = document.querySelector("#archive-list");
const archiveCount = document.querySelector("#archive-count");
const statValues = {
  active: document.querySelector("#stat-active"),
  todo: document.querySelector("#stat-todo"),
  doing: document.querySelector("#stat-doing"),
  completedToday: document.querySelector("#stat-completed-today"),
  progress: document.querySelector("#stat-progress"),
  highPriority: document.querySelector("#stat-high-priority"),
  overdue: document.querySelector("#stat-overdue"),
};
const progressFill = document.querySelector("#progress-fill");

let cards = [];
let archivedCards = [];
let storageReady = true;
try {
  ({ cards, archivedCards } = loadState());
} catch (error) {
  storageReady = false;
  showStorageError("خواندن اطلاعات ذخیره‌شده ممکن نشد؛ داده‌های قبلی دست‌نخورده باقی مانده‌اند.", error);
}
let currentTheme = loadTheme();
applyTheme();
let displayedMonth = firstPersianMonthDay(new Date());
let observedDate = getLocalDateKey();
let editingCardId = null;
let draggedCardId = null;
let touchDrag = null;
let editingFeedbackCardId = null;
let pendingDeletion = null;
let undoTimer = null;

function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function showStorageError(message, error) {
  storageError.textContent = message;
  storageError.hidden = false;
  if (error) console.error(error);
}

function readStoredCards(key) {
  const storedValue = localStorage.getItem(key);
  if (storedValue === null) return [];

  let parsedValue;
  try {
    parsedValue = JSON.parse(storedValue);
  } catch (error) {
    throw new Error(`ساختار ذخیره‌سازی ${key} معتبر نیست.`, { cause: error });
  }
  if (!Array.isArray(parsedValue)) {
    throw new Error(`دادهٔ ${key} باید آرایه باشد.`);
  }

  return normalizeCardList(parsedValue, key);
}

function normalizeCardList(cardList, key) {
  const today = getLocalDateKey();
  return cardList.map((card, index) => {
    if (!card || typeof card !== "object" || Array.isArray(card) ||
      typeof card.title !== "string") {
      throw new Error(`کارت شمارهٔ ${index + 1} در ${key} معتبر نیست.`);
    }

    const normalizedCard = { ...card };
    if (typeof normalizedCard.id !== "string" || !normalizedCard.id) {
      normalizedCard.id = crypto.randomUUID
        ? crypto.randomUUID()
        : `migrated-${today}-${index}`;
    }
    if (!isValidDateKey(normalizedCard.date)) normalizedCard.date = today;
    if (!isValidDateKey(normalizedCard.createdAt)) normalizedCard.createdAt = today;
    if (!STATUS_LABELS[normalizedCard.status]) normalizedCard.status = "todo";
    if (!PRIORITY_OPTIONS.some((option) => option.value === normalizedCard.priority)) {
      normalizedCard.priority = "medium";
    }
    if (normalizedCard.status === "done") {
      if (!isValidDateKey(normalizedCard.completedAt)) {
        normalizedCard.completedAt = today;
      }
    } else {
      delete normalizedCard.completedAt;
    }
    return normalizedCard;
  });
}

function isValidDateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00`);
  return !Number.isNaN(date.getTime()) && getLocalDateKey(date) === value;
}

function loadState() {
  recoverPendingState();
  const today = getLocalDateKey();
  const archivedById = new Map();
  readStoredCards(ARCHIVE_STORAGE_KEY).forEach((card) => {
    archivedById.set(card.id, { ...card, status: "done" });
  });

  const activeById = new Map();
  readStoredCards(STORAGE_KEY).forEach((card) => {
    if (!archivedById.has(card.id) && !activeById.has(card.id)) {
      activeById.set(card.id, card);
    }
  });

  const activeCards = [];
  activeById.forEach((card) => {
    if (card.status === "done" && card.completedAt < today) {
      archivedById.set(card.id, card);
    } else {
      activeCards.push(card);
    }
  });

  if (!persistState(activeCards, Array.from(archivedById.values()))) {
    throw new Error("ذخیرهٔ مهاجرت امن اطلاعات کامل نشد.");
  }
  return { cards, archivedCards };
}

function persistState(nextCards, nextArchivedCards) {
  if (!storageReady) return false;

  const archiveById = new Map();
  nextArchivedCards.forEach((card) => {
    if (!archiveById.has(card.id)) archiveById.set(card.id, card);
  });
  const archivedIds = new Set(archiveById.keys());
  const activeById = new Map();
  nextCards.forEach((card) => {
    if (!archivedIds.has(card.id) && !activeById.has(card.id)) {
      activeById.set(card.id, card);
    }
  });
  const activeCards = Array.from(activeById.values());
  const archiveCards = Array.from(archiveById.values());

  try {
    localStorage.setItem(
      PENDING_STORAGE_KEY,
      JSON.stringify({ activeCards, archiveCards }),
    );
    localStorage.setItem(ARCHIVE_STORAGE_KEY, JSON.stringify(archiveCards));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(activeCards));
    localStorage.setItem(STORAGE_VERSION_KEY, STORAGE_VERSION);
    cards = activeCards;
    archivedCards = archiveCards;
    storageError.hidden = true;
    try {
      localStorage.removeItem(PENDING_STORAGE_KEY);
    } catch (error) {
      showStorageError("اطلاعات ذخیره شد؛ تکمیل پاک‌سازی مهاجرت در بارگذاری بعدی انجام می‌شود.", error);
    }
  } catch (error) {
    showStorageError("ذخیره‌سازی انجام نشد. فضای ذخیره‌سازی مرورگر را بررسی و دوباره تلاش کن.", error);
    return false;
  }

  return true;
}

function recoverPendingState() {
  const pendingValue = localStorage.getItem(PENDING_STORAGE_KEY);
  if (pendingValue === null) return;

  let pendingState;
  try {
    pendingState = JSON.parse(pendingValue);
  } catch (error) {
    throw new Error("اطلاعات موقت مهاجرت قابل خواندن نیست.", { cause: error });
  }
  if (!pendingState || !Array.isArray(pendingState.activeCards) ||
    !Array.isArray(pendingState.archiveCards)) {
    throw new Error("ساختار اطلاعات موقت مهاجرت معتبر نیست.");
  }

  const activeCards = normalizeCardList(
    pendingState.activeCards,
    STORAGE_KEY,
  );
  const archiveCards = normalizeCardList(
    pendingState.archiveCards,
    ARCHIVE_STORAGE_KEY,
  );
  localStorage.setItem(
    ARCHIVE_STORAGE_KEY,
    JSON.stringify(archiveCards),
  );
  localStorage.setItem(STORAGE_KEY, JSON.stringify(activeCards));
  localStorage.setItem(STORAGE_VERSION_KEY, STORAGE_VERSION);
  localStorage.removeItem(PENDING_STORAGE_KEY);
}

function archiveExpiredCards() {
  const today = getLocalDateKey();
  const expiredCards = cards.filter(
    (card) => card.status === "done" && card.completedAt < today,
  );
  if (expiredCards.length === 0) return false;

  const expiredIds = new Set(expiredCards.map((card) => card.id));
  return persistState(
    cards.filter((card) => !expiredIds.has(card.id)),
    [...archivedCards, ...expiredCards],
  );
}

function loadTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch (error) {
    showStorageError("تنظیم تم خوانده نشد؛ از تم روشن استفاده می‌شود.", error);
    return "light";
  }
}

function applyTheme() {
  document.documentElement.dataset.theme = currentTheme;
  const isDark = currentTheme === "dark";
  themeToggle.setAttribute("aria-pressed", String(isDark));
  themeToggleLabel.textContent = isDark ? "حالت روشن" : "حالت تاریک";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatPersianDate(dateValue) {
  if (!dateValue) return "";

  const date = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(date.getTime())) return escapeHtml(dateValue);

  return new Intl.DateTimeFormat("fa-IR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

function getPersianDateParts(date) {
  return Object.fromEntries(
    persianCalendarParts
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
}

function firstPersianMonthDay(date) {
  const firstDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  while (getPersianDateParts(firstDay).day !== 1) {
    firstDay.setDate(firstDay.getDate() - 1);
  }
  return firstDay;
}

function renderCalendar() {
  const monthParts = getPersianDateParts(displayedMonth);
  calendarMonth.textContent = persianMonthFormatter.format(displayedMonth);

  const offset = (displayedMonth.getDay() + 1) % 7;
  const cells = Array.from({ length: offset }, () =>
    '<div class="calendar-day calendar-day-empty" role="gridcell" aria-hidden="true"></div>',
  );
  const date = new Date(displayedMonth);

  while (true) {
    const parts = getPersianDateParts(date);
    if (parts.year !== monthParts.year || parts.month !== monthParts.month) break;

    const dateKey = getLocalDateKey(date);
    const dayCards = cards.filter((card) => card.date === dateKey);
    const isToday = dateKey === getLocalDateKey();
    const cardMarkup = dayCards.map((card) => `
      <div class="calendar-card" data-status="${escapeHtml(card.status)}" title="${escapeHtml(card.title)}">
        <span class="calendar-card-title">${escapeHtml(card.title)}</span>
        <span class="calendar-card-status">${escapeHtml(STATUS_LABELS[card.status] || "وضعیت نامشخص")}</span>
      </div>
    `).join("");

    cells.push(`
      <div class="calendar-day${isToday ? " calendar-day-today" : ""}" role="gridcell" aria-label="${persianDayFormatter.format(date)}${isToday ? "، امروز" : ""}"${isToday ? ' aria-current="date"' : ""}>
        <div class="calendar-day-heading">
          <span class="calendar-day-weekday">${weekdayFormatter.format(date)}</span>
          <span class="calendar-day-number">${persianDayFormatter.format(date)}</span>
        </div>
        <div class="calendar-day-cards">${cardMarkup}</div>
      </div>
    `);
    date.setDate(date.getDate() + 1);
  }

  calendarDays.innerHTML = cells.join("");
}

function render() {
  archiveExpiredCards();
  const query = searchInput.value.trim().toLocaleLowerCase("fa");
  const statuses = ["todo", "doing", "done"];

  statuses.forEach((status) => {
    const list = document.querySelector(`[data-list="${status}"]`);
    const statusCards = cards.filter((card) => card.status === status);
    const visibleCards = statusCards.filter((card) => {
      const searchableText = `${card.title} ${card.note || ""}`.toLocaleLowerCase("fa");
      return searchableText.includes(query);
    });
    list.innerHTML = "";

    if (visibleCards.length === 0) {
      list.innerHTML = `<p class="empty-state">${statusCards.length === 0 ? "کارتی نیست" : "موردی با این جست‌وجو پیدا نشد"}</p>`;
    } else {
      visibleCards.forEach((card) => list.append(createCardElement(card)));
    }

    document.querySelector(`[data-count-for="${status}"]`).textContent =
      visibleCards.length;
  });
  renderStatistics();
  renderArchive();
  renderCalendar();
}

function renderStatistics() {
  const activeCards = cards.filter(
    (card) => card.status === "todo" || card.status === "doing",
  );
  const completedCards = [
    ...archivedCards,
    ...cards.filter((card) => card.status === "done"),
  ];
  const completedToday = cards.filter(
    (card) => card.status === "done" && card.completedAt === getLocalDateKey(),
  );
  const highPriority = activeCards.filter((card) => card.priority === "high");
  const overdue = activeCards.filter(
    (card) => isValidDateKey(card.date) && card.date < getLocalDateKey(),
  );
  const totalTracked = activeCards.length + completedCards.length;
  const progress = totalTracked === 0
    ? 0
    : Math.round((completedCards.length / totalTracked) * 100);
  const numberFormatter = new Intl.NumberFormat("fa-IR");

  statValues.active.textContent = numberFormatter.format(activeCards.length);
  statValues.todo.textContent = numberFormatter.format(
    activeCards.filter((card) => card.status === "todo").length,
  );
  statValues.doing.textContent = numberFormatter.format(
    activeCards.filter((card) => card.status === "doing").length,
  );
  statValues.completedToday.textContent = numberFormatter.format(completedToday.length);
  statValues.progress.textContent = `${numberFormatter.format(progress)}٪`;
  statValues.highPriority.textContent = numberFormatter.format(highPriority.length);
  statValues.overdue.textContent = numberFormatter.format(overdue.length);
  progressFill.style.width = `${progress}%`;
  progressFill.parentElement.setAttribute("aria-valuenow", String(progress));
  progressFill.parentElement.setAttribute(
    "aria-label",
    `پیشرفت کل ${numberFormatter.format(progress)} درصد`,
  );
  archiveCount.textContent = numberFormatter.format(archivedCards.length);
}

function renderArchive() {
  const query = archiveSearchInput.value.trim().toLocaleLowerCase("fa");
  const completedDate = archiveDateFilter.value;
  const priority = archivePriorityFilter.value;
  const filteredCards = archivedCards
    .filter((card) => {
      const searchableText =
        `${card.title} ${card.subject || ""} ${card.note || ""}`.toLocaleLowerCase("fa");
      return searchableText.includes(query) &&
        (!completedDate || card.completedAt === completedDate) &&
        (!priority || card.priority === priority);
    })
    .sort((first, second) =>
      String(second.completedAt).localeCompare(String(first.completedAt)),
    );

  if (filteredCards.length === 0) {
    archiveList.innerHTML =
      `<p class="archive-empty">${archivedCards.length === 0 ? "هنوز کاری در آرشیو نیست." : "کاری با این فیلترها پیدا نشد."}</p>`;
    return;
  }

  archiveList.innerHTML = filteredCards.map((card) => {
    const priorityOption = PRIORITY_OPTIONS.find(
      (option) => option.value === card.priority,
    ) || PRIORITY_OPTIONS[1];
    return `
      <article class="archive-card" data-archive-id="${escapeHtml(card.id)}">
        <div class="archive-card-content">
          <h3>${escapeHtml(card.title)}</h3>
          <span class="priority-badge" data-priority="${priorityOption.value}">اولویت: ${priorityOption.label}</span>
          ${card.subject ? `<p class="card-subject">موضوع: ${escapeHtml(card.subject)}</p>` : ""}
          ${card.note ? `<p>${escapeHtml(card.note)}</p>` : ""}
          <div class="archive-dates">
            <span>ایجاد: ${formatPersianDate(card.createdAt) || "نامشخص"}</span>
            <span>تکمیل: ${formatPersianDate(card.completedAt) || "نامشخص"}</span>
          </div>
        </div>
        <div class="archive-actions">
          <button class="secondary-button restore-button" type="button" data-action="restore">بازگردانی</button>
          <button class="secondary-button permanent-delete-button" type="button" data-action="delete">حذف دائمی</button>
        </div>
      </article>
    `;
  }).join("");

  archiveList.querySelectorAll(".archive-card").forEach((element) => {
    const cardId = element.dataset.archiveId;
    element.querySelector('[data-action="restore"]').addEventListener("click", () => {
      restoreArchivedCard(cardId);
    });
    element.querySelector('[data-action="delete"]').addEventListener("click", () => {
      permanentlyDeleteArchivedCard(cardId);
    });
  });
}

function restoreArchivedCard(cardId) {
  const card = archivedCards.find((item) => item.id === cardId);
  if (!card) return;

  const restoredCard = { ...card, status: "todo" };
  delete restoredCard.completedAt;
  const nextArchivedCards = archivedCards.filter((item) => item.id !== cardId);
  if (persistState([...cards, restoredCard], nextArchivedCards)) render();
}

function permanentlyDeleteArchivedCard(cardId) {
  const card = archivedCards.find((item) => item.id === cardId);
  if (!card || !window.confirm(`«${card.title}» برای همیشه حذف شود؟`)) return;

  const nextArchivedCards = archivedCards.filter((item) => item.id !== cardId);
  if (persistState(cards, nextArchivedCards)) render();
}

function createCardElement(card) {
  const selectedFeedback = FEEDBACK_OPTIONS.find(
    (option) => option.value === card.feedback,
  );
  const isEditingFeedback = editingFeedbackCardId === card.id;
  const feedbackContent = selectedFeedback && !isEditingFeedback
    ? `<div class="feedback-saved">
        <span class="feedback-result" role="status" aria-label="بازخورد ثبت‌شده: ${selectedFeedback.label}">
          <span aria-hidden="true">${selectedFeedback.emoji}</span>
          <span>${selectedFeedback.label}</span>
        </span>
        <div class="feedback-actions">
          <button class="text-button feedback-change-button" type="button">تغییر</button>
          <button class="text-button feedback-clear-button" type="button">پاک‌کردن</button>
        </div>
      </div>`
    : `<div class="feedback-options">
        ${FEEDBACK_OPTIONS.map(
          (option) => `<button class="feedback-button" type="button" data-feedback="${option.value}" aria-label="${option.label}" aria-pressed="false">${option.emoji}</button>`,
        ).join("")}
        ${selectedFeedback ? '<button class="text-button feedback-cancel-button" type="button">انصراف</button>' : ""}
      </div>`;
  const priority = PRIORITY_OPTIONS.find(
    (option) => option.value === card.priority,
  ) || PRIORITY_OPTIONS[1];

  const cardElement = document.createElement("article");
  cardElement.className = "card";
  cardElement.dataset.cardId = card.id;
  cardElement.dataset.status = card.status;
  cardElement.draggable = true;
  cardElement.innerHTML = `
    <div class="card-actions">
      <button class="icon-button edit-button" type="button" aria-label="ویرایش کارت" title="ویرایش">✎</button>
      <button class="icon-button delete-button" type="button" aria-label="حذف کارت" title="حذف">×</button>
    </div>
    <h3>${escapeHtml(card.title)}</h3>
    <span class="priority-badge" data-priority="${priority.value}">اولویت: ${priority.label}</span>
    ${card.subject ? `<p class="card-subject">موضوع: ${escapeHtml(card.subject)}</p>` : ""}
    ${card.note ? `<p>${escapeHtml(card.note)}</p>` : ""}
    ${card.date ? `<p class="card-date">تاریخ: ${formatPersianDate(card.date)}</p>` : ""}
    <div class="card-feedback" role="group" aria-label="ثبت بازخورد">
      <span class="feedback-label">بازخورد</span>
      ${feedbackContent}
    </div>
  `;

  cardElement.addEventListener("dragstart", handleDragStart);
  cardElement.addEventListener("dragend", handleDragEnd);
  cardElement.addEventListener("pointerdown", handlePointerDown);
  cardElement.querySelector(".edit-button").addEventListener("click", () => openDialog(card.id));
  cardElement.querySelector(".delete-button").addEventListener("click", () => deleteCard(card.id));
  cardElement.querySelectorAll(".feedback-button").forEach((button) => {
    button.addEventListener("click", () => setCardFeedback(card.id, button.dataset.feedback));
  });
  cardElement.querySelector(".feedback-change-button")?.addEventListener("click", () => {
    editingFeedbackCardId = card.id;
    render();
  });
  cardElement.querySelector(".feedback-clear-button")?.addEventListener("click", () => {
    setCardFeedback(card.id, null);
  });
  cardElement.querySelector(".feedback-cancel-button")?.addEventListener("click", () => {
    editingFeedbackCardId = null;
    render();
  });

  return cardElement;
}

function setCardFeedback(cardId, feedback) {
  const card = cards.find((item) => item.id === cardId);
  if (!card) return;

  const updatedCard = { ...card };
  if (feedback) updatedCard.feedback = feedback;
  else delete updatedCard.feedback;
  const nextCards = cards.map((item) =>
    item.id === cardId ? updatedCard : item,
  );
  if (!persistState(nextCards, archivedCards)) return;
  editingFeedbackCardId = null;
  render();
}

function openDialog(cardId = null) {
  editingCardId = cardId;

  if (cardId) {
    const card = cards.find((item) => item.id === cardId);
    if (!card) return;
    dialogTitle.textContent = "ویرایش کارت";
    titleInput.value = card.title;
    subjectInput.value = card.subject || "";
    noteInput.value = card.note;
    dateInput.value = card.date || "";
    statusInput.value = card.status;
    priorityInput.value = card.priority || "medium";
  } else {
    dialogTitle.textContent = "کارت جدید";
    cardForm.reset();
    dateInput.value = getLocalDateKey();
  }

  cardDialog.showModal();
  titleInput.focus();
}

function closeDialog() {
  editingCardId = null;
  cardDialog.close();
  cardForm.reset();
}

function clearPendingDeletion() {
  if (undoTimer) clearTimeout(undoTimer);
  undoTimer = null;
  pendingDeletion = null;
  undoToast.hidden = true;
}

function deleteCard(cardId) {
  if (!window.confirm("این کارت حذف شود؟")) return;
  const cardIndex = cards.findIndex((card) => card.id === cardId);
  if (cardIndex === -1) return;

  const deletedCard = cards[cardIndex];
  const nextCards = cards.filter((card) => card.id !== cardId);
  if (!persistState(nextCards, archivedCards)) return;
  clearPendingDeletion();
  pendingDeletion = { card: deletedCard, index: cardIndex };
  render();

  undoToast.hidden = false;
  undoTimer = setTimeout(clearPendingDeletion, 8000);
}

function undoDelete() {
  if (!pendingDeletion) return;

  const nextCards = [...cards];
  nextCards.splice(pendingDeletion.index, 0, pendingDeletion.card);
  if (!persistState(nextCards, archivedCards)) return;
  clearPendingDeletion();
  render();
}

cardForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!storageReady) return;

  const title = titleInput.value.trim();
  if (!title) {
    titleInput.focus();
    return;
  }

  let nextCards;
  if (editingCardId) {
    const existingCard = cards.find((item) => item.id === editingCardId);
    if (!existingCard) return;
    const updatedCard = {
      ...existingCard,
      title,
      subject: subjectInput.value.trim(),
      note: noteInput.value.trim(),
      date: dateInput.value,
      priority: priorityInput.value,
      status: statusInput.value,
    };
    if (statusInput.value === "done" && existingCard.status !== "done") {
      updatedCard.completedAt = getLocalDateKey();
    } else if (statusInput.value !== "done") {
      delete updatedCard.completedAt;
    }
    nextCards = cards.map((card) =>
      card.id === editingCardId ? updatedCard : card,
    );
  } else {
    nextCards = [...cards, {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      title,
      subject: subjectInput.value.trim(),
      note: noteInput.value.trim(),
      date: dateInput.value,
      createdAt: getLocalDateKey(),
      status: statusInput.value,
      priority: priorityInput.value,
      completedAt: statusInput.value === "done" ? getLocalDateKey() : undefined,
    }];
  }

  if (!persistState(nextCards, archivedCards)) return;
  closeDialog();
  render();
});

addButton.addEventListener("click", () => {
  if (storageReady) openDialog();
});
cancelButton.addEventListener("click", closeDialog);
searchInput.addEventListener("input", render);
undoButton.addEventListener("click", undoDelete);
archiveSearchInput.addEventListener("input", renderArchive);
archiveDateFilter.addEventListener("input", renderArchive);
archivePriorityFilter.addEventListener("change", renderArchive);
clearArchiveFiltersButton.addEventListener("click", () => {
  archiveSearchInput.value = "";
  archiveDateFilter.value = "";
  archivePriorityFilter.value = "";
  renderArchive();
});
themeToggle.addEventListener("click", () => {
  const nextTheme = currentTheme === "dark" ? "light" : "dark";
  try {
    localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    currentTheme = nextTheme;
    applyTheme();
  } catch (error) {
    showStorageError("ذخیرهٔ انتخاب تم انجام نشد. فضای ذخیره‌سازی مرورگر را بررسی کن.", error);
  }
});
previousMonthButton.addEventListener("click", () => {
  const previousDay = new Date(displayedMonth);
  previousDay.setDate(previousDay.getDate() - 1);
  displayedMonth = firstPersianMonthDay(previousDay);
  renderCalendar();
});
nextMonthButton.addEventListener("click", () => {
  const nextMonth = new Date(displayedMonth);
  nextMonth.setDate(nextMonth.getDate() + 35);
  displayedMonth = firstPersianMonthDay(nextMonth);
  renderCalendar();
});
cardDialog.addEventListener("click", (event) => {
  if (event.target === cardDialog) closeDialog();
});

function handleDragStart(event) {
  draggedCardId = event.currentTarget.dataset.cardId;
  event.currentTarget.classList.add("is-dragging");
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", draggedCardId);
}

function handleDragEnd(event) {
  event.currentTarget.classList.remove("is-dragging");
  document.querySelectorAll(".column.is-over").forEach((column) => {
    column.classList.remove("is-over");
  });
  draggedCardId = null;
}

document.querySelectorAll(".column").forEach((column) => {
  column.addEventListener("dragover", (event) => {
    event.preventDefault();
    column.classList.add("is-over");
  });

  column.addEventListener("dragleave", (event) => {
    if (!column.contains(event.relatedTarget)) {
      column.classList.remove("is-over");
    }
  });

  column.addEventListener("drop", (event) => {
    event.preventDefault();
    column.classList.remove("is-over");
    const cardId =
      event.dataTransfer.getData("text/plain") || draggedCardId;
    moveCard(cardId, column.dataset.status);
  });
});

function moveCard(cardId, status) {
  if (!cardId) return;
  const card = cards.find((item) => item.id === cardId);
  if (!card || card.status === status) return;

  const updatedCard = { ...card, status };
  if (status === "done") {
    updatedCard.completedAt = getLocalDateKey();
  } else {
    delete updatedCard.completedAt;
  }
  const nextCards = cards.map((item) =>
    item.id === cardId ? updatedCard : item,
  );
  if (persistState(nextCards, archivedCards)) render();
}

function handlePointerDown(event) {
  if (event.pointerType === "mouse" || event.target.closest("button")) return;

  const cardElement = event.currentTarget;
  touchDrag = {
    cardId: cardElement.dataset.cardId,
    cardElement,
    startX: event.clientX,
    startY: event.clientY,
    active: false,
  };

  cardElement.setPointerCapture(event.pointerId);
  cardElement.addEventListener("pointermove", handlePointerMove);
  cardElement.addEventListener("pointerup", handlePointerUp);
  cardElement.addEventListener("pointercancel", handlePointerUp);
}

function handlePointerMove(event) {
  if (!touchDrag) return;

  const distance = Math.hypot(
    event.clientX - touchDrag.startX,
    event.clientY - touchDrag.startY,
  );

  if (!touchDrag.active && distance < 8) return;

  if (!touchDrag.active) {
    touchDrag.active = true;
    touchDrag.cardElement.classList.add("is-dragging");
    touchDrag.clone = touchDrag.cardElement.cloneNode(true);
    touchDrag.clone.classList.remove("is-dragging");
    touchDrag.clone.classList.add("touch-clone");
    touchDrag.clone.style.width = `${touchDrag.cardElement.getBoundingClientRect().width}px`;
    document.body.append(touchDrag.clone);
  }

  touchDrag.clone.style.left =
    `${event.clientX - touchDrag.clone.getBoundingClientRect().width / 2}px`;
  touchDrag.clone.style.top = `${event.clientY - 28}px`;
  highlightColumnAt(event.clientX, event.clientY);
}

function handlePointerUp(event) {
  if (!touchDrag) return;

  if (touchDrag.active) {
    const column = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest(".column");

    if (column) moveCard(touchDrag.cardId, column.dataset.status);

    touchDrag.clone?.remove();
    touchDrag.cardElement.classList.remove("is-dragging");
  }

  touchDrag.cardElement.removeEventListener("pointermove", handlePointerMove);
  touchDrag.cardElement.removeEventListener("pointerup", handlePointerUp);
  touchDrag.cardElement.removeEventListener("pointercancel", handlePointerUp);
  document.querySelectorAll(".column.is-over").forEach((item) => {
    item.classList.remove("is-over");
  });
  touchDrag = null;
}

function highlightColumnAt(x, y) {
  document.querySelectorAll(".column").forEach((column) => {
    const rect = column.getBoundingClientRect();
    const isInside =
      x >= rect.left &&
      x <= rect.right &&
      y >= rect.top &&
      y <= rect.bottom;
    column.classList.toggle("is-over", isInside);
  });
}

setInterval(() => {
  const today = getLocalDateKey();
  if (today !== observedDate) {
    observedDate = today;
    render();
  }
}, 60 * 1000);

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    observedDate = getLocalDateKey();
    render();
  }
});

render();
