const message = document.querySelector("#page-message");

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok || result.status === "error") {
    throw new Error(result.message || `Request failed with status ${response.status}`);
  }
  return result.data;
}

function showMessage(text, isError = false) {
  if (!message) return;
  message.textContent = text;
  message.classList.toggle("error", isError);
}

function makeCell(value, className) {
  const cell = document.createElement("td");
  if (className) cell.className = className;
  cell.textContent = value ?? "";
  return cell;
}

function formatTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

async function loadPayments() {
  const tableBody = document.querySelector("#payments-body");
  if (!tableBody) return;

  try {
    const result = await requestJson("/dashboard/api/payments");
    tableBody.replaceChildren();
    if (result.payments.length === 0) {
      const row = document.createElement("tr");
      const cell = makeCell("No payments yet. Create one with POST /v1/payments.", "empty-row");
      cell.colSpan = 8;
      row.append(cell);
      tableBody.append(row);
      showMessage("");
      return;
    }

    for (const payment of result.payments) {
      const row = document.createElement("tr");
      row.append(
        makeCell(payment.id, "mono"),
        makeCell(payment.reference),
        makeCell(`${payment.amount} ${payment.currency}`),
        makeCell(payment.phone, "mono"),
        makeCell(payment.scenario, "mono")
      );
      const state = makeCell(payment.state, `state state-${payment.state}`);
      row.append(state, makeCell(formatTime(payment.created_at)));

      const actions = document.createElement("td");
      if (payment.state === "pending") {
        const group = document.createElement("div");
        group.className = "action-group";
        for (const outcome of ["success", "failed"]) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = outcome === "success" ? "Mark success" : "Mark failed";
          button.dataset.paymentId = payment.id;
          button.dataset.outcome = outcome;
          group.append(button);
        }
        actions.append(group);
      } else {
        actions.textContent = "—";
      }
      row.append(actions);
      tableBody.append(row);
    }
    showMessage("");
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function loadScenarioOptions() {
  const select = document.querySelector("#payment-scenario");
  if (!select) return;
  try {
    const result = await requestJson("/dashboard/api/scenarios");
    select.replaceChildren();
    const automatic = document.createElement("option");
    automatic.value = "";
    automatic.textContent = "Automatic (wallet / legacy rules)";
    select.append(automatic);
    for (const scenario of result.scenarios) {
      const option = document.createElement("option");
      option.value = scenario.name;
      option.textContent = scenario.name;
      select.append(option);
    }
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function loadWallets() {
  const tableBody = document.querySelector("#wallets-body");
  if (!tableBody) return;
  try {
    const result = await requestJson("/dashboard/api/wallets");
    tableBody.replaceChildren();
    if (result.wallets.length === 0) {
      const row = document.createElement("tr");
      const cell = makeCell("No wallets yet. Create a test wallet above.", "empty-row");
      cell.colSpan = 8;
      row.append(cell);
      tableBody.append(row);
      showMessage("");
      return;
    }

    for (const wallet of result.wallets) {
      const row = document.createElement("tr");
      row.append(
        makeCell(wallet.id, "mono"),
        makeCell(wallet.phone, "mono"),
        makeCell(wallet.network),
        makeCell(`${wallet.balance} MWK`),
        makeCell(wallet.daily_limit === null ? "No limit" : `${wallet.daily_limit} MWK`),
        makeCell(`${wallet.daily_spent_today} MWK`),
        makeCell(wallet.pin_attempts_remaining ?? "Not set")
      );

      const actionCell = document.createElement("td");
      const group = document.createElement("div");
      group.className = "action-group";
      const balanceInput = document.createElement("input");
      balanceInput.type = "number";
      balanceInput.min = "0";
      balanceInput.step = "1";
      balanceInput.value = String(wallet.balance);
      balanceInput.className = "wallet-balance-input";
      balanceInput.setAttribute("aria-label", `New balance for ${wallet.phone}`);
      const adjustButton = document.createElement("button");
      adjustButton.type = "button";
      adjustButton.textContent = "Save";
      adjustButton.dataset.walletId = wallet.id;
      group.append(balanceInput, adjustButton);
      actionCell.append(group);
      row.append(actionCell);
      tableBody.append(row);
    }
    showMessage("");
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function loadScenarios() {
  const tableBody = document.querySelector("#scenarios-body");
  if (!tableBody) return;
  try {
    const result = await requestJson("/dashboard/api/scenarios");
    tableBody.replaceChildren();
    for (const scenario of result.scenarios) {
      const row = document.createElement("tr");
      row.append(
        makeCell(scenario.name, "mono"),
        makeCell(scenario.description),
        makeCell(scenario.resulting_state),
        makeCell(scenario.failure_code || "—", "mono"),
        makeCell(scenario.affects_webhooks ? "Yes" : "No")
      );
      tableBody.append(row);
    }
    showMessage("");
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function loadWebhooks() {
  const tableBody = document.querySelector("#webhooks-body");
  if (!tableBody) return;

  try {
    const result = await requestJson("/dashboard/api/webhooks");
    tableBody.replaceChildren();
    if (result.deliveries.length === 0) {
      const row = document.createElement("tr");
      const cell = makeCell("No webhook delivery attempts yet.", "empty-row");
      cell.colSpan = 7;
      row.append(cell);
      tableBody.append(row);
      showMessage("");
      return;
    }

    for (const delivery of result.deliveries) {
      const row = document.createElement("tr");
      const response = delivery.response_code === null
        ? delivery.error || "No response"
        : String(delivery.response_code);
      row.append(
        makeCell(delivery.event),
        makeCell(delivery.payment_id, "mono"),
        makeCell(String(delivery.attempt)),
        makeCell(response),
        makeCell(formatTime(delivery.created_at))
      );

      const payloadCell = document.createElement("td");
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "View JSON";
      const pre = document.createElement("pre");
      try {
        pre.textContent = JSON.stringify(JSON.parse(delivery.payload), null, 2);
      } catch {
        pre.textContent = delivery.payload;
      }
      details.append(summary, pre);
      payloadCell.append(details);
      row.append(payloadCell);

      const actionCell = document.createElement("td");
      const replay = document.createElement("button");
      replay.type = "button";
      replay.textContent = "Replay";
      replay.dataset.deliveryId = delivery.id;
      actionCell.append(replay);
      row.append(actionCell);
      tableBody.append(row);
    }
    showMessage("");
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function loadSettings() {
  try {
    const settings = await requestJson("/dashboard/api/settings");
    document.querySelector("#api-key-prefix").textContent = settings.api_key_prefix;
    document.querySelector("#default-callback").textContent =
      settings.default_callback_url || "Not set";
    document.querySelector("#webhook-secret").textContent = settings.webhook_secret;
    document.querySelector("#delay-setting").textContent = `${settings.delay_ms} ms`;
    document.querySelector("#late-webhook-delay-setting").textContent =
      `${settings.late_webhook_delay_ms} ms`;
    showMessage("");
  } catch (error) {
    showMessage(error.message, true);
  }
}

document.querySelector("#refresh-payments")?.addEventListener("click", loadPayments);
document.querySelector("#refresh-webhooks")?.addEventListener("click", loadWebhooks);
document.querySelector("#refresh-scenarios")?.addEventListener("click", loadScenarios);
document.querySelector("#refresh-wallets")?.addEventListener("click", loadWallets);

document.querySelector("#create-payment-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  const submitButton = form.querySelector("button[type=submit]");
  const sandbox = {};
  const selectedScenario = formData.get("scenario");
  if (selectedScenario) {
    sandbox.scenario = selectedScenario;
  }
  if (formData.get("delay_ms") !== "") {
    sandbox.delay_ms = Number(formData.get("delay_ms"));
  }
  submitButton.disabled = true;
  try {
    await requestJson("/dashboard/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: Number(formData.get("amount")),
        currency: "MWK",
        phone: formData.get("phone"),
        network: formData.get("network"),
        reference: formData.get("reference"),
        sandbox,
      }),
    });
    await loadPayments();
    showMessage("Test payment created.");
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

document.querySelector("#create-wallet-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  const submitButton = form.querySelector("button[type=submit]");
  const wallet = {
    phone: formData.get("phone"),
    network: formData.get("network"),
    balance: Number(formData.get("balance")),
  };
  if (formData.get("daily_limit") !== "") {
    wallet.daily_limit = Number(formData.get("daily_limit"));
  }
  if (formData.get("pin_attempts_remaining") !== "") {
    wallet.pin_attempts_remaining = Number(formData.get("pin_attempts_remaining"));
  }
  submitButton.disabled = true;
  try {
    await requestJson("/dashboard/api/wallets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(wallet),
    });
    await loadWallets();
    showMessage("Test wallet created.");
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

document.querySelector("#wallets-body")?.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-wallet-id]");
  if (!button) return;
  const balanceInput = button.parentElement.querySelector(".wallet-balance-input");
  button.disabled = true;
  try {
    await requestJson(`/dashboard/api/wallets/${encodeURIComponent(button.dataset.walletId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ balance: Number(balanceInput.value) }),
    });
    await loadWallets();
    showMessage("Wallet balance updated.");
  } catch (error) {
    showMessage(error.message, true);
    button.disabled = false;
  }
});

document.querySelector("#payments-body")?.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-payment-id]");
  if (!button) return;
  button.disabled = true;
  try {
    await requestJson(`/dashboard/api/payments/${encodeURIComponent(button.dataset.paymentId)}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state: button.dataset.outcome }),
    });
    await loadPayments();
  } catch (error) {
    showMessage(error.message, true);
    button.disabled = false;
  }
});

document.querySelector("#webhooks-body")?.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-delivery-id]");
  if (!button) return;
  button.disabled = true;
  try {
    await requestJson(`/dashboard/api/webhooks/${encodeURIComponent(button.dataset.deliveryId)}/replay`, {
      method: "POST",
    });
    await loadWebhooks();
    showMessage("Webhook replay completed.");
  } catch (error) {
    showMessage(error.message, true);
    button.disabled = false;
  }
});

if (document.querySelector("#payments-body")) {
  loadPayments();
  loadScenarioOptions();
  setInterval(loadPayments, 4000);
} else if (document.querySelector("#scenarios-body")) {
  loadScenarios();
} else if (document.querySelector("#wallets-body")) {
  loadWallets();
} else if (document.querySelector("#webhooks-body")) {
  loadWebhooks();
} else if (document.querySelector("#webhook-secret")) {
  loadSettings();
}
