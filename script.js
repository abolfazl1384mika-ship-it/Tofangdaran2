const STORAGE_KEY = "kanban-cards";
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

let cards = loadCards();
let displayedMonth = firstPersianMonthDay(new Date());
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

function loadCards() {
  try {
    const savedCards = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!Array.isArray(savedCards)) return [];

    const today = getLocalDateKey();
    savedCards.forEach((card) => {
      if (!isValidDateKey(card.date)) card.date = today;
    });
    const activeCards = savedCards.filter(
      (card) => card.status !== "done" ||
        (card.completedAt && card.completedAt === today),
    );
    localStorage.setItem(STORAGE_KEY, JSON.stringify(activeCards));
    return activeCards;
  } catch {
    return [];
  }
}

function isValidDateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00`);
  return !Number.isNaN(date.getTime()) && getLocalDateKey(date) === value;
}

function saveCards() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
}

function resetExpiredDoneCards() {
  const today = getLocalDateKey();
  const activeCards = cards.filter(
    (card) => card.status !== "done" ||
      (card.completedAt && card.completedAt === today),
  );

  if (activeCards.length !== cards.length) {
    cards = activeCards;
    saveCards();
    return true;
  }

  return false;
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
  resetExpiredDoneCards();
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
  renderCalendar();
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

  if (feedback) {
    card.feedback = feedback;
  } else {
    delete card.feedback;
  }
  editingFeedbackCardId = null;
  saveCards();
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

  clearPendingDeletion();
  const [deletedCard] = cards.splice(cardIndex, 1);
  pendingDeletion = { card: deletedCard, index: cardIndex };
  saveCards();
  render();

  undoToast.hidden = false;
  undoTimer = setTimeout(clearPendingDeletion, 8000);
}

function undoDelete() {
  if (!pendingDeletion) return;

  cards.splice(pendingDeletion.index, 0, pendingDeletion.card);
  clearPendingDeletion();
  saveCards();
  render();
}

cardForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const title = titleInput.value.trim();
  if (!title) {
    titleInput.focus();
    return;
  }

  if (editingCardId) {
    const card = cards.find((item) => item.id === editingCardId);
    if (card) {
      card.title = title;
      card.subject = subjectInput.value.trim();
      card.note = noteInput.value.trim();
      card.date = dateInput.value;
      card.priority = priorityInput.value;
      if (statusInput.value === "done" && card.status !== "done") {
        card.completedAt = getLocalDateKey();
      } else if (statusInput.value !== "done") {
        delete card.completedAt;
      }
      card.status = statusInput.value;
    }
  } else {
    cards.push({
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      title,
      subject: subjectInput.value.trim(),
      note: noteInput.value.trim(),
      date: dateInput.value,
      status: statusInput.value,
      priority: priorityInput.value,
      completedAt: statusInput.value === "done" ? getLocalDateKey() : undefined,
    });
  }

  saveCards();
  closeDialog();
  render();
});

addButton.addEventListener("click", () => openDialog());
cancelButton.addEventListener("click", closeDialog);
searchInput.addEventListener("input", render);
undoButton.addEventListener("click", undoDelete);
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

  if (status === "done") {
    card.completedAt = getLocalDateKey();
  } else {
    delete card.completedAt;
  }
  card.status = status;
  saveCards();
  render();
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
  if (resetExpiredDoneCards()) render();
}, 60 * 1000);

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && resetExpiredDoneCards()) render();
});

render();
