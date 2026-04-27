const STORAGE_KEY = "impactdrive-records-v1";
const API_URL = "/api/records";

const STREAMS = {
  Documentation: {
    label: "Documentation",
    chipClass: "docs",
    statuses: ["In progress", "In review", "Live", "JIRA created (help article)"],
  },
  "Product Feedback": {
    label: "Product Feedback",
    chipClass: "feedback",
    statuses: ["Submitted", "In Progress", "Live"],
  },
  "Tests Conducted": {
    label: "Tests Conducted",
    chipClass: "tests",
    statuses: [],
  },
};

const sampleRecords = [
  {
    id: createId(),
    stream: "Documentation",
    title: "Webhook retry troubleshooting article",
    owner: "Asha",
    date: offsetDate(-3),
    status: "In review",
    notes: "Waiting on final SME validation.",
    createdAt: new Date().toISOString(),
  },
  {
    id: createId(),
    stream: "Product Feedback",
    title: "Permission visibility gap for workspace admins",
    owner: "Milan",
    date: offsetDate(-2),
    status: "Submitted",
    notes: "Includes duplicate ticket examples.",
    createdAt: new Date().toISOString(),
  },
  {
    id: createId(),
    stream: "Tests Conducted",
    title: "Regression test for checkout failure workflow",
    owner: "QA Team",
    date: offsetDate(-1),
    status: "",
    notes: "Manual smoke test completed.",
    createdAt: new Date().toISOString(),
  },
];

const elements = {
  form: document.getElementById("entryForm"),
  stream: document.getElementById("stream"),
  owner: document.getElementById("owner"),
  title: document.getElementById("title"),
  date: document.getElementById("date"),
  status: document.getElementById("status"),
  statusWrap: document.getElementById("statusWrap"),
  notes: document.getElementById("notes"),
  metricGrid: document.getElementById("metricGrid"),
  recordList: document.getElementById("recordList"),
  searchInput: document.getElementById("searchInput"),
  streamFilter: document.getElementById("streamFilter"),
  statusFilter: document.getElementById("statusFilter"),
  streamTabs: document.querySelectorAll(".stream-tab"),
  syncState: document.getElementById("syncState"),
  scrollButtons: document.querySelectorAll("[data-scroll-target]"),
};

let records = [];
let activeStream = "All";
let isServerBacked = false;

init();

async function init() {
  elements.date.value = new Date().toISOString().slice(0, 10);
  elements.stream.addEventListener("change", syncStatusOptions);
  elements.form.addEventListener("submit", handleSubmit);
  elements.searchInput.addEventListener("input", render);
  elements.streamFilter.addEventListener("change", handleStreamFilterChange);
  elements.statusFilter.addEventListener("change", render);
  elements.streamTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      activeStream = tab.dataset.streamView;
      elements.streamTabs.forEach((item) => item.classList.toggle("active", item === tab));
      render();
    });
  });
  elements.scrollButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const target = document.getElementById(button.dataset.scrollTarget);
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      elements.title.focus({ preventScroll: true });
      target.classList.add("highlight");
      window.setTimeout(() => target.classList.remove("highlight"), 900);
    });
  });

  syncStatusOptions();
  syncStatusFilterOptions();
  records = await loadRecords();
  render();
}

function offsetDate(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

async function loadRecords() {
  try {
    const response = await fetch(API_URL, { cache: "no-store" });
    if (!response.ok) {
      throw new Error("API unavailable");
    }
    const data = await response.json();
    isServerBacked = true;
    updateSyncState("Shared", "online");
    return Array.isArray(data.records) ? data.records : [];
  } catch {
    isServerBacked = false;
    updateSyncState("Local only", "local");
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        return JSON.parse(stored);
      } catch {
        localStorage.removeItem(STORAGE_KEY);
      }
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sampleRecords));
    return sampleRecords;
  }
}

async function saveRecords() {
  if (!isServerBacked) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    updateSyncState("Local saved", "local");
    return;
  }

  const response = await fetch(API_URL, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ records }),
  });

  if (!response.ok) {
    throw new Error("Unable to save records");
  }

  updateSyncState("Shared saved", "online");
}

function syncStatusOptions() {
  const stream = STREAMS[elements.stream.value] ? elements.stream.value : "Documentation";
  elements.stream.value = stream;
  const statuses = STREAMS[stream].statuses;
  const isTest = stream === "Tests Conducted";
  elements.statusWrap.classList.toggle("hidden", isTest);
  elements.status.disabled = isTest;
  elements.status.innerHTML = statuses.length
    ? statuses.map((status) => `<option value="${status}">${status}</option>`).join("")
    : `<option value="">Not required for tests</option>`;
}

function handleStreamFilterChange() {
  syncStatusFilterOptions();
  render();
}

function syncStatusFilterOptions() {
  const stream = elements.streamFilter.value;
  const statuses = getStatusOptionsForFilter(stream);
  elements.statusFilter.innerHTML = [
    `<option value="All">All statuses</option>`,
    ...statuses.map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`),
  ].join("");
  elements.statusFilter.disabled = stream === "Tests Conducted";
}

function getStatusOptionsForFilter(stream) {
  if (stream !== "All" && STREAMS[stream]) {
    return STREAMS[stream].statuses;
  }

  return [...new Set(Object.values(STREAMS).flatMap((item) => item.statuses))];
}

async function handleSubmit(event) {
  event.preventDefault();
  const stream = elements.stream.value;
  const record = {
    id: createId(),
    stream,
    title: elements.title.value.trim(),
    owner: elements.owner.value.trim(),
    date: elements.date.value,
    status: stream === "Tests Conducted" ? "" : elements.status.value,
    notes: elements.notes.value.trim(),
    createdAt: new Date().toISOString(),
  };

  if (!record.title || !record.owner || !record.date) {
    return;
  }

  records = [record, ...records];
  await saveRecords();
  elements.form.reset();
  elements.date.value = new Date().toISOString().slice(0, 10);
  syncStatusOptions();
  render();
}

function render() {
  renderMetrics();
  renderRecords();
}

function renderMetrics() {
  const docs = countByStream("Documentation");
  const feedback = countByStream("Product Feedback");
  const tests = countByStream("Tests Conducted");
  const live = records.filter((record) => record.status === "Live").length;
  const metrics = [
    ["Documentation", docs, "Help articles and knowledge updates"],
    ["Product Feedback", feedback, "Submitted gaps and fixes"],
    ["Tests Conducted", tests, "QA topics logged manually"],
    ["Live Outputs", live, "Docs or feedback marked live"],
  ];

  elements.metricGrid.innerHTML = metrics
    .map(
      ([label, value, note]) => `
        <article class="metric-card">
          <span>${escapeHtml(label)}</span>
          <strong>${value}</strong>
          <span>${escapeHtml(note)}</span>
        </article>
      `
    )
    .join("");
}

function renderRecords() {
  const query = elements.searchInput.value.trim().toLowerCase();
  const filterStream = elements.streamFilter.value || "All";
  const filterStatus = elements.statusFilter.value || "All";
  const visible = records.filter((record) => {
    const text = [record.title, record.owner, record.stream, record.status, record.notes].join(" ").toLowerCase();
    const matchesQuery = !query || text.includes(query);
    const matchesDropdown = filterStream === "All" || record.stream === filterStream;
    const matchesStatus = filterStatus === "All" || record.status === filterStatus;
    const matchesTab = activeStream === "All" || record.stream === activeStream;
    return matchesQuery && matchesDropdown && matchesStatus && matchesTab;
  });

  elements.recordList.innerHTML = visible.length
    ? visible.map(renderRecordCard).join("")
    : `<div class="empty-state">No records yet. Add work from the panel on the left.</div>`;

  elements.recordList.querySelectorAll("[data-delete-id]").forEach((button) => {
    button.addEventListener("click", () => deleteRecord(button.dataset.deleteId));
  });

  elements.recordList.querySelectorAll("[data-status-id]").forEach((select) => {
    select.addEventListener("change", () => updateRecordStatus(select.dataset.statusId, select.value));
  });
}

function renderRecordCard(record) {
  const streamMeta = STREAMS[record.stream];
  const statusMarkup = renderStatusControl(record);

  return `
    <article class="record-card">
      <div class="record-top">
        <div class="record-title">
          <strong>${escapeHtml(record.title)}</strong>
          <div class="record-meta">
            ${escapeHtml(record.owner)} · ${formatDate(record.date)}
          </div>
        </div>
        <span class="chip ${streamMeta.chipClass}">${escapeHtml(streamMeta.label)}</span>
      </div>
      <div class="record-footer">
        <div>
          ${statusMarkup}
          ${record.notes ? `<span class="record-meta">${escapeHtml(record.notes)}</span>` : ""}
        </div>
        <button class="danger-button" type="button" data-delete-id="${record.id}">Delete</button>
      </div>
    </article>
  `;
}

async function deleteRecord(id) {
  const shouldDelete = window.confirm("Delete this ImpactDrive record?");
  if (!shouldDelete) {
    return;
  }

  records = records.filter((record) => record.id !== id);
  await saveRecords();
  render();
}

async function updateRecordStatus(id, status) {
  records = records.map((record) => (record.id === id ? { ...record, status } : record));
  await saveRecords();
  render();
}

function renderStatusControl(record) {
  const statuses = STREAMS[record.stream].statuses;
  if (!statuses.length) {
    return "";
  }

  return `
    <label class="inline-status">
      Status
      <select data-status-id="${escapeHtml(record.id)}">
        ${statuses
          .map(
            (status) =>
              `<option value="${escapeHtml(status)}" ${status === record.status ? "selected" : ""}>${escapeHtml(status)}</option>`
          )
          .join("")}
      </select>
    </label>
  `;
}

function countByStream(stream) {
  return records.filter((record) => record.stream === stream).length;
}

function createId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }

  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function updateSyncState(text, state) {
  elements.syncState.textContent = text;
  elements.syncState.className = `sync-state ${state}`;
}

function formatDate(dateValue) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(`${dateValue}T00:00:00`));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
