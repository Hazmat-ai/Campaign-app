const app = document.querySelector("#app");
const state = {
  user: null,
  csrf: "",
  available: false,
  brief: { idea: "", audience: "", goal: "", type: "general", budget: "" },
  campaign: null,
  tab: "strategy",
  q: "",
  offset: 0,
  busy: false,
  dirty: false,
};
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const date = (value) =>
  new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const brand =
  '<a class="brand" href="#/library"><img src="/mark.svg" alt="">campaign<span>OS</span></a>';
let noticeTimer,
  routeVersion = 0;
function notice(message) {
  const el = document.querySelector("#notice");
  el.textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (el.textContent = ""), 6000);
}
async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": state.csrf,
      ...options.headers,
    },
  });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path !== "/auth/login") {
      state.user = null;
      state.campaign = null;
      state.brief = {
        idea: "",
        audience: "",
        goal: "",
        type: "general",
        budget: "",
      };
      login();
    }
    throw new Error(data.error || "Request failed. Please try again.");
  }
  return data;
}
function shell(content, active = "library") {
  app.innerHTML = `<div class="layout"><aside class="sidebar">${brand}<p class="workspace-label">Your workspace</p><nav aria-label="Main"><a href="#/library" ${active === "library" ? 'aria-current="page"' : ""}>Campaign library</a><a href="#/new" ${active === "new" ? 'aria-current="page"' : ""}>New campaign <span aria-hidden="true">+</span></a></nav><div class="sidebar-foot"><div class="email">${esc(state.user.email)}</div><button id="logout" class="quiet">Sign out</button></div></aside><main class="main" id="main" tabindex="-1"><div class="topline"><span class="edition">Campaign planning workspace</span><span>Brief → Strategy → Review</span></div>${content}</main></div>`;
  document.querySelector("#logout").onclick = async () => {
    if (state.busy)
      return notice("Wait for generation to finish before signing out.");
    if (
      state.dirty &&
      !(await confirmAction(
        "Discard unsaved changes?",
        "Your saved campaign will stay in the library.",
        "Discard changes",
      ))
    )
      return;
    try {
      await api("/auth/logout", { method: "POST" });
      state.user = null;
      state.campaign = null;
      state.dirty = false;
      state.brief = {
        idea: "",
        audience: "",
        goal: "",
        type: "general",
        budget: "",
      };
      login();
    } catch (e) {
      notice(e.message);
    }
  };
  document.title =
    state.campaign && location.hash.startsWith("#/campaign/")
      ? `${state.campaign.title} — campaignOS`
      : "Campaign workspace — campaignOS";
}
function head(kicker, title, description, actions = "") {
  return `<header class="page-head"><div><p class="eyebrow">${esc(kicker)}</p><h1>${esc(title)}</h1><p class="subtext">${esc(description)}</p></div><div class="actions">${actions}</div></header>`;
}
function login(error = "") {
  app.innerHTML = `<main class="login" id="main"><section class="login-story">${brand}<h1>A clear brief.<br>A considered campaign.</h1><p class="subtext">Work through the audience, message, and channels in one focused place. Keep your strategy ready for the next conversation.</p><div class="login-foot">campaignOS &nbsp; / &nbsp; From first thought to launch plan</div></section><form class="login-form"><p class="eyebrow">Private workspace</p><h2>Welcome back.</h2><p class="subtext">Sign in to your campaign library.</p><div id="login-error" class="${error ? "error" : "hidden"}" role="alert">${esc(error)}</div><div class="field section-rule"><label for="email">Email address</label><input id="email" type="email" autocomplete="username" required maxlength="254"></div><div class="field"><label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required maxlength="256"></div><button class="primary" type="submit">Sign in</button><p class="hint">Need access or a password reset? Contact your workspace administrator.</p></form></main>`;
  document.querySelector("form").onsubmit = async (event) => {
    event.preventDefault();
    const button = event.submitter;
    button.disabled = true;
    button.textContent = "Signing in…";
    try {
      const data = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: document.querySelector("#email").value,
          password: document.querySelector("#password").value,
        }),
      });
      state.csrf = data.csrfToken;
      const me = await api("/auth/me");
      state.user = me.user;
      state.available = me.generationAvailable;
      location.hash = "#/library";
      await route();
    } catch (e) {
      const el = document.querySelector("#login-error");
      if (el) {
        el.className = "error";
        el.textContent = e.message;
      }
    } finally {
      button.disabled = false;
      button.textContent = "Sign in";
    }
  };
}
async function library(version) {
  shell(
    head(
      "Your work",
      "Campaign library",
      "Good campaigns start with a plan worth returning to.",
      '<button id="new" class="primary">New campaign +</button>',
    ) +
      `<div class="toolbar"><label class="sr-only" for="search">Search campaigns</label><input type="search" id="search" placeholder="Find a campaign by name…" value="${esc(state.q)}"><div class="actions"><button id="import">Import JSON</button><input id="import-file" type="file" accept="application/json,.json" hidden></div></div><div id="results" aria-live="polite" aria-busy="true">Loading campaigns…</div>`,
  );
  document.querySelector("#new").onclick = () => (location.hash = "#/new");
  document.querySelector("#search").oninput = (event) => {
    state.q = event.target.value;
    state.offset = 0;
    clearTimeout(window.searchTimer);
    window.searchTimer = setTimeout(() => loadResults(++routeVersion), 250);
  };
  document.querySelector("#import").onclick = () =>
    document.querySelector("#import-file").click();
  document.querySelector("#import-file").onchange = async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 128 * 1024)
      return notice("Choose a campaign JSON file smaller than 128 KB.");
    try {
      let data = JSON.parse(await file.text());
      if (!data.plan) {
        const { id, createdAt, inputs, ...plan } = data;
        data = {
          inputs: {
            ...inputs,
            type: inputs?.type || "general",
            budget: inputs?.budget || "",
          },
          plan,
        };
      }
      const campaign = await api("/campaigns/import", {
        method: "POST",
        body: JSON.stringify(data),
      });
      location.hash = `#/campaign/${campaign.id}`;
      notice("Campaign imported.");
    } catch (e) {
      notice(
        e instanceof SyntaxError
          ? "This file contains invalid JSON."
          : e.message,
      );
    }
  };
  await loadResults(version);
}
async function loadResults(version) {
  try {
    const data = await api(
      `/campaigns?q=${encodeURIComponent(state.q)}&offset=${state.offset}`,
    );
    if (version !== routeVersion || !document.querySelector("#results")) return;
    document.querySelector("#results").innerHTML = data.items.length
      ? `<p class="count">${data.total} campaign${data.total === 1 ? "" : "s"} · saved in your workspace</p><div class="table-wrap"><table class="library-table"><caption class="sr-only">Saved campaigns</caption><thead><tr><th>Campaign</th><th>Stage</th><th>Updated</th><th>Type</th></tr></thead><tbody>${data.items.map((c) => `<tr><td><a href="#/campaign/${esc(c.id)}">${esc(c.title)}</a><div class="meta">${esc(c.inputs.audience.slice(0, 75))}${c.inputs.audience.length > 75 ? "…" : ""}</div></td><td><span class="badge ${esc(c.status)}">${esc(c.status)}</span></td><td>${esc(date(c.updatedAt))}</td><td>${esc(c.inputs.type)}</td></tr>`).join("")}</tbody></table></div><div class="pager"><button id="prev" ${state.offset === 0 ? "disabled" : ""}>Previous</button><span class="count">${state.offset + 1}–${state.offset + data.items.length} of ${data.total}</span><button id="next" ${state.offset + 30 >= data.total ? "disabled" : ""}>Next</button></div>`
      : `<section class="empty"><p class="eyebrow">${state.q ? "No matching campaigns" : "Room for your next idea"}</p><h2>${state.q ? "Try a different name." : "Your first campaign starts here."}</h2><p>${state.q ? "Search checks campaign titles. Clear the search to see all your work." : "Describe what you’re launching and who it’s for. Turn that brief into a campaign you can review, refine, and keep."}</p>${!state.q ? '<button id="empty-new" class="primary">Write a campaign brief</button>' : ""}</section>`;
    document.querySelector("#results").setAttribute("aria-busy", "false");
    document
      .querySelector("#empty-new")
      ?.addEventListener("click", () => (location.hash = "#/new"));
    for (const [id, delta] of [
      ["prev", -30],
      ["next", 30],
    ])
      document.querySelector(`#${id}`)?.addEventListener("click", () => {
        state.offset += delta;
        loadResults(++routeVersion);
      });
  } catch (e) {
    if (version === routeVersion && document.querySelector("#results"))
      document.querySelector("#results").innerHTML =
        `<div class="error" role="alert">${esc(e.message)}</div><button id="retry">Try again</button>`;
    document
      .querySelector("#retry")
      ?.addEventListener("click", () => loadResults(++routeVersion));
  }
}
function brief(error = "") {
  shell(
    head(
      "01 / The brief",
      "What are we putting out there?",
      "A little context makes a much stronger campaign.",
    ) +
      `<div class="two-col"><form id="brief" class="brief">${error ? `<div class="error" role="alert">${esc(error)}</div>` : ""}${!state.available ? '<div class="banner">Generation needs an administrator to configure the AI service. Your saved campaigns are still available.</div>' : ""}<div class="field"><label for="idea">What’s the campaign idea? <span aria-hidden="true">*</span></label><textarea id="idea" name="idea" required minlength="10" maxlength="3000" aria-describedby="idea-help" placeholder="What are you promoting, and what makes it worth someone’s attention?">${esc(state.brief.idea)}</textarea><p class="hint" id="idea-help">Include the product, offer, or event. Be specific about what sets it apart.</p></div><div class="field"><label for="audience">Who do you want to reach? <span aria-hidden="true">*</span></label><textarea id="audience" name="audience" required minlength="5" maxlength="2000" placeholder="Describe the people, their situation, and what they care about.">${esc(state.brief.audience)}</textarea></div><div class="field"><label for="goal">What should this campaign achieve?</label><input id="goal" name="goal" maxlength="1000" value="${esc(state.brief.goal)}" placeholder="e.g. 100 sign-ups for the September launch"></div><div class="field"><label for="type">Campaign type</label><select id="type" name="type">${[
        ["general", "General campaign"],
        ["launch", "Product launch"],
        ["seasonal", "Seasonal campaign"],
        ["awareness", "Brand awareness"],
        ["conversion", "Conversion drive"],
      ]
        .map(
          ([v, l]) =>
            `<option value="${v}" ${v === state.brief.type ? "selected" : ""}>${l}</option>`,
        )
        .join(
          "",
        )}</select></div><div class="field"><label for="budget">Budget and timeframe</label><input id="budget" name="budget" maxlength="200" value="${esc(state.brief.budget)}" placeholder="e.g. CAD $2,000 over four weeks"><p class="hint">Optional. Include currency so recommendations match your constraints.</p></div><div class="section-rule"><button class="primary" type="submit" ${!state.available ? "disabled" : ""}>Build campaign plan →</button><p class="hint">Your brief is sent to Google Gemini to generate the plan. Avoid confidential or personal information. Up to 20 attempts per day.</p></div></form><aside class="aside-note"><p class="eyebrow">Make the brief count</p><h2>Specific in.<br>Useful out.</h2><ol><li><strong>Give it a reason.</strong><br>Why this offer, why now?</li><li><strong>Picture one person.</strong><br>What would make them stop and pay attention?</li><li><strong>Name the next step.</strong><br>Decide what you want them to do.</li></ol><div class="aside-number" aria-hidden="true">01—</div><p>You’ll get messaging, a customer journey, channel tactics, and measurement targets. Review every assumption before launch.</p></aside></div>`,
    "new",
  );
  const form = document.querySelector("#brief");
  form.oninput = () => {
    state.brief = Object.fromEntries(new FormData(form));
    state.dirty = true;
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    state.brief = Object.fromEntries(new FormData(form));
    state.busy = true;
    state.dirty = true;
    shell(
      head(
        "02 / Developing the strategy",
        "Connecting the dots.",
        "We’re working through the audience, message, and next steps.",
      ) +
        '<div class="working" role="status" aria-live="polite"><div class="spinner" aria-hidden="true"></div><h2>Building your campaign plan</h2><p class="subtext">This can take about a minute. Your campaign will be saved when it’s ready.</p></div>',
      "new",
    );
    try {
      const c = await api("/campaigns/generate", {
        method: "POST",
        body: JSON.stringify(state.brief),
      });
      state.dirty = false;
      state.brief = {
        idea: "",
        audience: "",
        goal: "",
        type: "general",
        budget: "",
      };
      location.hash = `#/campaign/${c.id}`;
      notice("Campaign saved. Ready for your review.");
    } catch (e) {
      if (state.user) brief(e.message);
    } finally {
      state.busy = false;
    }
  };
}
function block(title, body) {
  return `<section class="plan-block"><h3>${esc(title)}</h3><p>${esc(body)}</p></section>`;
}
function sections(c) {
  const p = c.plan;
  return {
    strategy: `<div class="plan-grid"><div>${block("Campaign objective", p.objective)}${block("Audience insight", p.audienceInsight)}<section class="plan-block"><h3>Headline directions</h3><ol class="headlines">${p.messaging.headlines.map((h) => `<li>${esc(h)}</li>`).join("")}</ol></section>${block("Core message", p.messaging.coreMessage)}</div><div>${block("Tagline", p.messaging.tagline)}${block("Tone of voice", p.messaging.toneOfVoice)}${block("Budget estimate", p.budget.recommended)}${block("Proposed allocation", p.budget.split)}<div class="note-box"><p class="eyebrow">Planning note</p><p>AI-generated recommendations are a starting point. Budget estimates, audience claims, and KPI targets need your review.</p></div></div></div>`,
    journey: `${Object.entries(p.funnel)
      .map(([k, v]) => block(k[0].toUpperCase() + k.slice(1), v))
      .join(
        "",
      )}<h2 class="section-rule">The customer’s path</h2><div class="journey">${p.customerJourneyFlow.map((s) => `<section class="plan-block"><h3>${esc(s.touchpoint)}</h3><p>${esc(s.action)}</p><p class="meta">Feeling: ${esc(s.emotion)}</p></section>`).join("")}</div>`,
    channels: p.channels
      .map(
        (ch) =>
          `<section class="plan-block"><span class="badge">${esc(ch.priority)} priority</span><h2>${esc(ch.name)}</h2><p>${esc(ch.tactic)}</p></section>`,
      )
      .join(""),
    measurement: `<div class="banner">Targets are planning assumptions, not measured results. Confirm a baseline before launch.</div><div class="table-wrap"><table><caption class="sr-only">Campaign measurement targets</caption><thead><tr><th>Metric</th><th>Proposed target</th><th>Timeframe</th></tr></thead><tbody>${p.kpis.map((k) => `<tr><td>${esc(k.metric)}</td><td>${esc(k.target)}</td><td>${esc(k.timeframe)}</td></tr>`).join("")}</tbody></table></div><section class="plan-block"><h2>What to improve next</h2><ol>${p.optimizations.map((o) => `<li>${esc(o)}</li>`).join("")}</ol></section>`,
    brief: Object.entries(c.inputs)
      .map(([k, v]) =>
        block(k[0].toUpperCase() + k.slice(1), v || "Not specified"),
      )
      .join(""),
  };
}
function showCampaign(c) {
  state.campaign = c;
  state.dirty = false;
  const tabs = {
    strategy: "Strategy",
    journey: "Customer journey",
    channels: "Channels",
    measurement: "Measurement",
    brief: "Original brief",
    review: "Review & notes",
  };
  shell(
    head(
      "Campaign / " + c.status,
      c.title,
      `Updated ${date(c.updatedAt)} · Version ${c.version}`,
      '<button id="reuse">Reuse brief</button><button id="export">Export JSON</button><button id="print">Print / PDF</button>',
    ) +
      `<div class="tabs" role="tablist" aria-label="Campaign sections">${Object.entries(
        tabs,
      )
        .map(
          ([id, label]) =>
            `<button role="tab" id="tab-${id}" aria-controls="panel" aria-selected="${state.tab === id}" tabindex="${state.tab === id ? "0" : "-1"}" data-tab="${id}">${label}</button>`,
        )
        .join(
          "",
        )}</div><div id="panel" role="tabpanel" aria-labelledby="tab-${state.tab}" tabindex="0"></div><div id="print-content" class="print-only"></div>`,
  );
  function panel() {
    const all = sections(c);
    document
      .querySelector("#panel")
      .setAttribute("aria-labelledby", `tab-${state.tab}`);
    document.querySelector("#panel").innerHTML =
      state.tab === "review"
        ? `<form id="review" class="brief"><div id="save-error" role="alert"></div><div class="field"><label for="title">Campaign name</label><input id="title" name="title" value="${esc(c.title)}" required maxlength="160"></div><div class="field"><label for="status">Review stage</label><select id="status" name="status">${["draft", "ready", "archived"].map((s) => `<option ${c.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></div><div class="field"><label for="notes">Review notes and decisions</label><textarea id="notes" name="notes" maxlength="10000" rows="8" placeholder="What needs checking? What did you change before launch?">${esc(c.notes)}</textarea></div><div class="actions"><button type="submit" class="primary">Save changes</button><button type="button" id="delete" class="danger">Delete campaign</button></div></form>`
        : all[state.tab];
    document.querySelector("#print-content").innerHTML =
      Object.entries(all)
        .map(
          ([key, html]) =>
            `<h2 class="section-rule">${esc(tabs[key])}</h2>${html}`,
        )
        .join("") + block("Review notes", c.notes || "No notes added.");
    const review = document.querySelector("#review");
    if (review) {
      review.oninput = () => (state.dirty = true);
      review.onsubmit = async (event) => {
        event.preventDefault();
        const button = event.submitter;
        button.disabled = true;
        try {
          const data = Object.fromEntries(new FormData(review));
          const saved = await api(`/campaigns/${c.id}`, {
            method: "PATCH",
            body: JSON.stringify({ ...data, version: c.version }),
          });
          showCampaign(saved);
          notice("Changes saved.");
        } catch (e) {
          const el = document.querySelector("#save-error");
          if (el) {
            el.className = "error";
            el.textContent = e.message;
          }
        } finally {
          button.disabled = false;
        }
      };
      document.querySelector("#delete").onclick = async () => {
        if (
          !(await confirmAction(
            "Delete this campaign?",
            "This permanently removes the saved plan and review notes. Export a copy first if you need it.",
            "Delete campaign",
          ))
        )
          return;
        try {
          await api(`/campaigns/${c.id}`, {
            method: "DELETE",
            headers: { "If-Match": String(c.version) },
          });
          state.dirty = false;
          location.hash = "#/library";
          notice("Campaign deleted.");
        } catch (e) {
          notice(e.message);
        }
      };
    }
  }
  panel();
  document.querySelectorAll("[data-tab]").forEach((el, index, array) => {
    el.onclick = async () => {
      if (
        state.dirty &&
        !(await confirmAction(
          "Discard unsaved changes?",
          "Save your review notes before leaving to keep them.",
          "Discard changes",
        ))
      )
        return;
      state.dirty = false;
      state.tab = el.dataset.tab;
      array.forEach((t) => {
        t.setAttribute("aria-selected", String(t === el));
        t.tabIndex = t === el ? 0 : -1;
      });
      panel();
    };
    el.onkeydown = (event) => {
      let next;
      if (event.key === "ArrowRight") next = array[(index + 1) % array.length];
      if (event.key === "ArrowLeft")
        next = array[(index + array.length - 1) % array.length];
      if (event.key === "Home") next = array[0];
      if (event.key === "End") next = array.at(-1);
      if (next) {
        event.preventDefault();
        next.focus();
        next.click();
      }
    };
  });
  document.querySelector("#reuse").onclick = async () => {
    if (
      state.dirty &&
      !(await confirmAction(
        "Discard unsaved changes?",
        "Your saved campaign will stay in the library.",
        "Discard changes",
      ))
    )
      return;
    state.brief = { ...c.inputs };
    state.dirty = false;
    location.hash = "#/new";
  };
  document.querySelector("#export").onclick = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          { inputs: c.inputs, plan: { ...c.plan, title: c.title } },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `campaign-${c.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  document.querySelector("#print").onclick = () => {
    document.querySelector("#panel").classList.add("no-print");
    window.print();
    document.querySelector("#panel").classList.remove("no-print");
  };
}
function confirmAction(title, description, label) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.innerHTML = `<h2>${esc(title)}</h2><p>${esc(description)}</p><form method="dialog" class="actions"><button value="cancel" autofocus>Cancel</button><button value="confirm" class="danger">${esc(label)}</button></form>`;
    document.body.append(dialog);
    dialog.addEventListener(
      "close",
      () => {
        const answer = dialog.returnValue === "confirm";
        dialog.remove();
        resolve(answer);
      },
      { once: true },
    );
    dialog.showModal();
  });
}
let lastHash = location.hash;
async function route() {
  if (!state.user) return login();
  if (state.busy) {
    history.replaceState(null, "", lastHash);
    return notice("Your campaign is still being generated.");
  }
  if (state.dirty) {
    if (
      !(await confirmAction(
        "Discard unsaved changes?",
        "You have changes that haven’t been saved.",
        "Discard changes",
      ))
    ) {
      history.replaceState(null, "", lastHash);
      return;
    }
    state.dirty = false;
  }
  lastHash = location.hash;
  const version = ++routeVersion;
  const path = location.hash.slice(1) || "/library";
  state.campaign = null;
  if (path === "/new") brief();
  else if (path.startsWith("/campaign/")) {
    shell('<div class="loading">Opening campaign…</div>');
    try {
      const c = await api(
        `/campaigns/${encodeURIComponent(path.split("/")[2])}`,
      );
      if (version === routeVersion) {
        state.tab = "strategy";
        showCampaign(c);
      }
    } catch (e) {
      if (state.user && version === routeVersion)
        shell(
          `<div class="error" role="alert">${esc(e.message)}</div><a href="#/library">Return to library</a>`,
        );
    }
  } else await library(version);
  if (version === routeVersion)
    document.querySelector("#main")?.focus({ preventScroll: true });
}
window.addEventListener("hashchange", route);
window.addEventListener("beforeunload", (e) => {
  if (state.dirty || state.busy) {
    e.preventDefault();
    e.returnValue = "";
  }
});
// Remove the deprecated browser-held credential. Saved legacy campaigns are left intact for export.
try {
  localStorage.removeItem("cos_api_key");
} catch {}
if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .getRegistrations()
    .then((rs) =>
      rs
        .filter((r) => r.active?.scriptURL === `${location.origin}/sw.js`)
        .forEach((r) => r.unregister()),
    )
    .catch(() => {});
try {
  const me = await api("/auth/me");
  state.user = me.user;
  state.csrf = me.csrfToken;
  state.available = me.generationAvailable;
  await route();
} catch (e) {
  if (!document.querySelector(".login")) login(e.message);
}
