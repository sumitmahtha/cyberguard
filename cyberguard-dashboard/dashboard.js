// CyberGuard backend ka address (cyberguard-backend/main.py isi port pe chalega)
const API_BASE_URL = "http://127.0.0.1:9000";
let dashboardLoading = false;
let showRefreshSpinner = false;
let demoRunning = false;

const demoScenarios = [
  {
    label: "Normal request",
    event: { method: "GET", path: "/products", query_string: "", user_agent: "Mozilla/5.0" },
  },
  {
    label: "SQLi signature",
    event: { method: "GET", path: "/search", query_string: "q=union%20select", user_agent: "Mozilla/5.0" },
  },
  {
    label: "Path-traversal signature",
    event: { method: "GET", path: "/download", query_string: "file=..%2F..%2Fetc%2Fpasswd", user_agent: "Mozilla/5.0" },
  },
  {
    label: "Sensitive path + scanner signature",
    event: { method: "GET", path: "/.env", query_string: "", user_agent: "nmap/7.94" },
  },
];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function setStatus(message, kind = "") {
  const status = document.getElementById("dashboardStatus");
  status.textContent = message;
  status.className = `dashboard-status ${kind}`;
}

function updateButtons() {
  const refreshButton = document.getElementById("refreshButton");
  const demoButton = document.getElementById("demoButton");
  refreshButton.disabled = dashboardLoading || demoRunning;
  demoButton.disabled = dashboardLoading || demoRunning;
  refreshButton.classList.toggle("is-loading", dashboardLoading && showRefreshSpinner);
  demoButton.classList.toggle("is-loading", demoRunning);
  refreshButton.querySelector(".button-label").textContent = dashboardLoading && showRefreshSpinner ? "Refreshing…" : "Refresh";
  demoButton.querySelector(".button-label").textContent = demoRunning ? "Running demo…" : "Run 4 demo tests";
}

async function fetchJson(url, options) {
  const response = await fetch(url, { cache: "no-store", ...options });
  if (!response.ok) throw new Error(`Server returned ${response.status}`);
  return response.json();
}

function renderStats(stats) {
  const grid = document.getElementById("statGrid");
  grid.innerHTML = `
      <div class="stat-card">
        <div class="value">${escapeHtml(stats.total_requests)}</div>
        <div class="label">Total Requests Logged</div>
      </div>
      <div class="stat-card high">
        <div class="value">${escapeHtml(stats.high_risk_count)}</div>
        <div class="label">High Risk</div>
      </div>
      <div class="stat-card medium">
        <div class="value">${escapeHtml(stats.medium_risk_count)}</div>
        <div class="label">Medium Risk</div>
      </div>
      <div class="stat-card low">
        <div class="value">${escapeHtml(stats.low_risk_count)}</div>
        <div class="label">Low Risk</div>
      </div>
    `;
}

function renderLogs(logs) {
  const body = document.getElementById("logsBody");
  if (!logs.length) {
    body.innerHTML = `<tr><td colspan="7" class="empty">No requests logged yet.</td></tr>`;
    return;
  }

  body.innerHTML = logs.map(log => {
    const timestamp = /(?:Z|[+-]\d{2}:\d{2})$/i.test(log.timestamp)
      ? log.timestamp
      : `${log.timestamp}Z`;
    const time = new Date(timestamp).toLocaleString("en-IN");
    const riskLevel = ["Low", "Medium", "High"].includes(log.risk_level) ? log.risk_level : "Low";
    return `
      <tr>
        <td>${escapeHtml(time)}</td>
        <td>${escapeHtml(log.ip)}</td>
        <td>${escapeHtml(log.method)}</td>
        <td>${escapeHtml(log.path)}</td>
        <td><span class="badge ${riskLevel}">${riskLevel}</span></td>
        <td>${escapeHtml(log.risk_score)}</td>
        <td class="reasons">${escapeHtml(log.reasons || "—")}</td>
      </tr>
    `;
  }).join("");
}

async function refreshDashboardData() {
  const [stats, logs] = await Promise.all([
    fetchJson(`${API_BASE_URL}/api/stats`),
    fetchJson(`${API_BASE_URL}/api/logs?limit=100`),
  ]);
  renderStats(stats);
  renderLogs(logs);
}

async function loadDashboard(showLoading = true) {
  if (dashboardLoading || demoRunning) return;
  dashboardLoading = true;
  showRefreshSpinner = showLoading;
  updateButtons();
  if (showLoading) setStatus("Refreshing dashboard…");

  try {
    await refreshDashboardData();
    if (showLoading) setStatus(`Updated at ${new Date().toLocaleTimeString("en-IN")}.`, "success");
  } catch (error) {
    console.error("Failed to refresh dashboard:", error);
    setStatus(`Refresh failed: ${error.message}. Check that CyberGuard is running at ${API_BASE_URL}.`, "error");
  } finally {
    dashboardLoading = false;
    showRefreshSpinner = false;
    updateButtons();
  }
}

async function runDemoScenarios() {
  if (dashboardLoading || demoRunning) return;
  demoRunning = true;
  updateButtons();
  setStatus("Sending four synthetic demo events…");
  let sentCount = 0;

  try {
    const baseIpOctet = Math.floor(Math.random() * 250) + 1;
    const results = [];
    for (let index = 0; index < demoScenarios.length; index += 1) {
      const scenario = demoScenarios[index];
      const event = {
        ...scenario.event,
        ip: `198.51.100.${((baseIpOctet + index - 1) % 250) + 1}`,
      };
      const result = await fetchJson(`${API_BASE_URL}/api/log`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(event),
      });
      sentCount += 1;
      results.push(`${scenario.label}: ${result.risk_score} ${result.risk_level}`);
    }

    await refreshDashboardData();
    setStatus(`Demo complete — ${results.join(" · ")}`, "success");
  } catch (error) {
    console.error("Failed to run demo scenarios:", error);
    setStatus(`Demo stopped after ${sentCount}/4 events: ${error.message}. Check that CyberGuard is running at ${API_BASE_URL}.`, "error");
  } finally {
    demoRunning = false;
    updateButtons();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("refreshButton").addEventListener("click", () => loadDashboard(true));
  document.getElementById("demoButton").addEventListener("click", runDemoScenarios);
  loadDashboard(true);
  setInterval(() => loadDashboard(false), 10000);
});
