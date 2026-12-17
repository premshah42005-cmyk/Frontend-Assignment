
const WORK_DATA_URL = "./data/work-items.json";
const PEOPLE_DATA_URL = "./data/people-and-clients.json";

const $ = (id) => document.getElementById(id);

let allJobs = [];
let people = [];
let clients = [];
let today = "";

let currentJobs = [];
let quickFilter = "all";
let selectedClient = "";

// Priority order
const priorityOrder = {
  urgent: 1,
  high: 2,
  normal: 3,
  low: 4
};

const clientColors = [
  "#8c75e8",
  "#e29b58",
  "#56a68c",
  "#5b91d1",
  "#d47ca8"
];

// Convert date safely
function parseDate(date) {
  return new Date(date + "T00:00:00");
}

// Check overdue jobs using supplied reference date
function isOverdue(job) {
  return job.status !== "done" &&
    parseDate(job.due) < parseDate(today);
}

// Format dates
function formatDate(date) {
  return parseDate(date).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

// Escape data before putting it into HTML
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

// Find person by initials
function getPerson(initials) {
  return people.find(person => person.initials === initials);
}

// Get people names for search
function getOwnerNames(job) {
  return (job.owners || [])
    .map(initials => getPerson(initials)?.name || initials)
    .join(" ");
}

// Priority label
function priorityLabel(priority) {
  return {
    urgent: "Urgent",
    high: "High",
    normal: "Normal",
    low: "Low"
  }[priority] || priority;
}

// Status label
function statusLabel(status) {
  return {
    todo: "To do",
    in_progress: "In progress",
    client_review: "Client review",
    blocked: "Blocked",
    done: "Completed"
  }[status] || status;
}

// Load original JSON files
async function initializeDashboard() {
  try {
    const [workResponse, peopleResponse] = await Promise.all([
      fetch(WORK_DATA_URL),
      fetch(PEOPLE_DATA_URL)
    ]);

    if (!workResponse.ok || !peopleResponse.ok) {
      throw new Error("Unable to load project data.");
    }

    const workData = await workResponse.json();
    const peopleData = await peopleResponse.json();

    allJobs = workData.items;
    today = workData.today;
    people = peopleData.people;
    clients = peopleData.clients;

    currentJobs = [...allJobs];

    $("today-label").textContent = formatDate(today);

    renderClientFilters();
    updateDashboard();

    console.log("Dashboard loaded:", allJobs.length, "jobs");

  } catch (error) {
    console.error(error);

    $("rows").innerHTML = `
      <tr>
        <td colspan="6">
          Unable to load data. Please check the JSON files
          and run the website through a local server.
        </td>
      </tr>
    `;

    $("subtitle").textContent = "There was a problem loading the workspace.";
  }
}

// Create client navigation and filter options
function renderClientFilters() {
  const clientFilter = $("client-filter");
  const clientLinks = $("client-links");

  clientFilter.innerHTML =
    '<option value="">All clients</option>';

  clientLinks.innerHTML = "";

  clients.forEach((client, index) => {
    const name = escapeHTML(client.name);

    const option = document.createElement("option");
    option.value = client.name;
    option.textContent = client.name;
    clientFilter.appendChild(option);

    const button = document.createElement("button");
    button.className = "client-link";
    button.dataset.client = client.name;

    button.innerHTML = `
      <span class="client-dot"
        style="--client-color:${clientColors[index % clientColors.length]}">
      </span>
      <span>${name}</span>
    `;

    clientLinks.appendChild(button);
  });
}

// Calculate dashboard metrics
function renderSummary(jobs) {
  const overdue = jobs.filter(isOverdue);
  const blocked = jobs.filter(job => job.status === "blocked");
  const completed = jobs.filter(job => job.status === "done");

  $("total-count").textContent = jobs.length;
  $("overdue-count").textContent = overdue.length;
  $("blocked-count").textContent = blocked.length;
  $("completed-count").textContent = completed.length;

  $("nav-total").textContent = jobs.length;
  $("nav-overdue").textContent = overdue.length;
  $("nav-blocked").textContent = blocked.length;
}

// Render attention section
function renderAttention(jobs) {
  const container = $("attention-list");

  const importantJobs = jobs
    .filter(job => isOverdue(job) || job.status === "blocked")
    .sort((a, b) => {
      const aOverdue = isOverdue(a);
      const bOverdue = isOverdue(b);

      if (aOverdue !== bOverdue) {
        return aOverdue ? -1 : 1;
      }

      return (
        priorityOrder[a.priority] - priorityOrder[b.priority]
      );
    })
    .slice(0, 3);

  if (importantJobs.length === 0) {
    container.innerHTML = `
      <div class="attention-item">
        <strong>All clear!</strong>
        <small>No overdue or blocked jobs found.</small>
      </div>
    `;
    return;
  }

  container.innerHTML = importantJobs.map(job => {
    const overdue = isOverdue(job);
    const label = overdue ? "Overdue" : "Blocked";

    return `
      <article class="attention-item">
        <span class="attention-label ${overdue ? "" : "blocked"}">
          ${label}
        </span>
        <strong>${escapeHTML(job.title)}</strong>
        <small>
          ${escapeHTML(job.client)} · ${escapeHTML(job.id)}
          · Due ${formatDate(job.due)}
        </small>
      </article>
    `;
  }).join("");
}

// Render assigned team members
function renderOwners(job) {
  const owners = job.owners || [];

  if (owners.length === 0) {
    return '<span class="due-date">Unassigned</span>';
  }

  return `
    <div class="assignee-list">
      ${owners.map(initials => {
        const person = getPerson(initials);
        const name = person ? person.name : initials;

        return `
          <span class="assignee-avatar"
            title="${escapeHTML(name)}"
            aria-label="${escapeHTML(name)}">
            ${escapeHTML(initials)}
          </span>
        `;
      }).join("")}
    </div>
  `;
}

// Render work table
function renderTable(jobs) {
  const rows = $("rows");
  const emptyState = $("empty-state");
  const tableScroll = document.querySelector(".table-scroll");
  const tableTopbar = document.querySelector(".table-topbar");
  const tableFooter = document.querySelector(".table-footer");

  $("result-count").textContent =
    `${jobs.length} ${jobs.length === 1 ? "result" : "results"}`;

  $("footer-count").textContent =
    `Showing ${jobs.length} jobs`;

  if (jobs.length === 0) {
    rows.innerHTML = "";
    emptyState.hidden = false;
    tableScroll.hidden = true;
    tableTopbar.hidden = true;
    tableFooter.hidden = true;
    return;
  }

  emptyState.hidden = true;
  tableScroll.hidden = false;
  tableTopbar.hidden = false;
  tableFooter.hidden = false;

  rows.innerHTML = jobs.map(job => {
    const overdue = isOverdue(job);

    return `
      <tr>
        <td>
          <span class="job-title">
            ${escapeHTML(job.title)}
          </span>
          <span class="job-id">
            ${escapeHTML(job.id)} · ${escapeHTML(job.type)}
          </span>
        </td>

        <td>
          <span class="client-name">
            ${escapeHTML(job.client)}
          </span>
        </td>

        <td>
          ${renderOwners(job)}
        </td>

        <td>
          <span class="priority-badge priority-${escapeHTML(job.priority)}">
            ${priorityLabel(job.priority)}
          </span>
        </td>

        <td>
          <span class="status-badge status-${escapeHTML(job.status)}">
            ${statusLabel(job.status)}
          </span>
        </td>

        <td>
          <span class="due-date ${overdue ? "overdue" : ""}">
            ${formatDate(job.due)}
            ${overdue ? " · Late" : ""}
          </span>
        </td>
      </tr>
    `;
  }).join("");
}

// Apply search and filters
function getFilteredJobs() {
  const search = $("search-input").value
    .trim()
    .toLowerCase();

  const client = $("client-filter").value;
  const status = $("status-filter").value;
  const priority = $("priority-filter").value;

  return currentJobs.filter(job => {
    const matchesSearch = [
      job.id,
      job.title,
      job.client,
      job.brand,
      job.type,
      getOwnerNames(job)
    ].join(" ").toLowerCase().includes(search);

    const matchesClient = !client || job.client === client;
    const matchesStatus = !status || job.status === status;
    const matchesPriority = !priority || job.priority === priority;

    let matchesQuick = true;

    if (quickFilter === "overdue") {
      matchesQuick = isOverdue(job);
    }

    if (quickFilter === "blocked") {
      matchesQuick = job.status === "blocked";
    }

    if (quickFilter === "done") {
      matchesQuick = job.status === "done";
    }

    return matchesSearch &&
      matchesClient &&
      matchesStatus &&
      matchesPriority &&
      matchesQuick;
  });
}

// Sort jobs by urgency and due date
function sortJobs(jobs) {
  return [...jobs].sort((a, b) => {
    const aLate = isOverdue(a);
    const bLate = isOverdue(b);

    if (aLate !== bLate) {
      return aLate ? -1 : 1;
    }

    const priorityDifference =
      priorityOrder[a.priority] - priorityOrder[b.priority];

    if (priorityDifference !== 0) {
      return priorityDifference;
    }

    return parseDate(a.due) - parseDate(b.due);
  });
}

// Update complete dashboard
function updateDashboard() {
  renderSummary(currentJobs);
  renderAttention(currentJobs);

  const filteredJobs = sortJobs(getFilteredJobs());

  renderTable(filteredJobs);

  $("subtitle").textContent =
    `${currentJobs.length} jobs across ${clients.length} clients. Focus on what needs attention.`;

  // Update navigation selection
  document.querySelectorAll(".nav-link").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.filter === quickFilter
    );
  });

  document.querySelectorAll(".client-link").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.client === selectedClient
    );
  });
}

// Quick navigation filters
document.querySelectorAll(".nav-link").forEach(button => {
  button.addEventListener("click", () => {
    quickFilter = button.dataset.filter;
    selectedClient = "";

    $("client-filter").value = "";
    $("status-filter").value = "";
    $("priority-filter").value = "";
    $("search-input").value = "";

    updateDashboard();
    $("sidebar").classList.remove("open");
  });
});

// Client navigation
$("client-links").addEventListener("click", event => {
  const button = event.target.closest("[data-client]");

  if (!button) return;

  selectedClient = button.dataset.client;
  quickFilter = "all";

  $("client-filter").value = selectedClient;
  $("status-filter").value = "";
  $("priority-filter").value = "";
  $("search-input").value = "";

  updateDashboard();
  $("sidebar").classList.remove("open");
});

// Search
$("search-input").addEventListener("input", updateDashboard);

// Dropdown filters
$("client-filter").addEventListener("change", () => {
  selectedClient = $("client-filter").value;
  quickFilter = "all";
  updateDashboard();
});

["status-filter", "priority-filter"].forEach(id => {
  $(id).addEventListener("change", () => {
    quickFilter = "all";
    updateDashboard();
  });
});

// Reset filters
function resetFilters() {
  quickFilter = "all";
  selectedClient = "";

  $("search-input").value = "";
  $("client-filter").value = "";
  $("status-filter").value = "";
  $("priority-filter").value = "";

  updateDashboard();
}

$("reset-filters").addEventListener("click", resetFilters);
$("empty-reset").addEventListener("click", resetFilters);

// Normal, empty and overloaded previews
$("state-select").addEventListener("change", event => {
  const state = event.target.value;

  if (state === "normal") {
    currentJobs = [...allJobs];
  }

  if (state === "empty") {
    currentJobs = [];
  }

  if (state === "overloaded") {
    currentJobs = Array.from({ length: 5 }, (_, index) =>
      allJobs.map(job => ({
        ...job,
        id: `${job.id}-C${index + 1}`
      }))
    ).flat();
  }

  resetFilters();
});

// Dark mode
function setTheme(dark) {
  document.body.classList.toggle("dark", dark);

  $("theme-toggle").textContent = dark ? "☀" : "☾";

  $("theme-toggle").setAttribute(
    "aria-label",
    dark ? "Switch to light mode" : "Switch to dark mode"
  );

  localStorage.setItem("workly-theme", dark ? "dark" : "light");
}

const savedTheme = localStorage.getItem("workly-theme");

setTheme(savedTheme === "dark");

$("theme-toggle").addEventListener("click", () => {
  setTheme(!document.body.classList.contains("dark"));
});

// Mobile sidebar
$("menu-toggle").addEventListener("click", () => {
  $("sidebar").classList.toggle("open");
});

// Slash key focuses search
document.addEventListener("keydown", event => {
  if (
    event.key === "/" &&
    !["INPUT", "TEXTAREA", "SELECT"].includes(
      document.activeElement.tagName
    )
  ) {
    event.preventDefault();
    $("search-input").focus();
  }

  if (event.key === "Escape") {
    $("sidebar").classList.remove("open");
  }
});

// Start application
initializeDashboard();
    
