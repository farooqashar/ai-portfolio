// "Ask about these projects" chat: talks to /api/ask/, which answers from projects.json via Anthropic.
(function () {
  var SUGGESTIONS = [
    "What are some featured projects?",
    "Which automations run every day?",
    "What has he built with Claude?",
    "Show me a fun game or interactive site",
  ];
  var CHAT_ICON =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>';
  var CLOSE_ICON =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">' +
    '<path d="M18 6 6 18M6 6l12 12"></path></svg>';
  var SEND_ICON =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"></path></svg>';

  var messages = [];
  var busy = false;

  var fab = document.createElement("button");
  fab.type = "button";
  fab.className = "ask-fab";
  fab.setAttribute("aria-label", "Ask about these projects");
  fab.setAttribute("aria-expanded", "false");
  fab.innerHTML = CHAT_ICON + "<span>Ask AI</span>";

  var panel = document.createElement("div");
  panel.className = "ask-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Ask about these projects");
  panel.innerHTML =
    '<div class="ask-head">' +
    '<span class="ask-badge" aria-hidden="true">A</span>' +
    '<div><b>Ask about these projects</b><small>Answers from this gallery\'s catalog</small></div>' +
    '<button type="button" class="ask-close" aria-label="Close">&times;</button>' +
    "</div>" +
    '<div class="ask-body"></div>' +
    '<div class="ask-sr" role="status" aria-live="polite" aria-atomic="true"></div>' +
    '<form class="ask-form"><input maxlength="500" placeholder="e.g. Which projects use Obsidian?" aria-label="Your question">' +
    '<button type="submit" aria-label="Send">' + SEND_ICON + "</button></form>" +
    '<div class="ask-foot">Powered by Claude &middot; answers may be imperfect</div>';

  document.body.appendChild(fab);
  document.body.appendChild(panel);

  var body = panel.querySelector(".ask-body");
  var form = panel.querySelector("form");
  var input = form.querySelector("input");
  var send = form.querySelector("button");
  var live = panel.querySelector(".ask-sr");
  // The server ends every answer with one of these markers (see api/ask.js).
  var DONE_MARK = "\u0000OK";
  var FAIL_MARK = "\u0000ERR";

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function linkify(escaped) {
    return escaped.replace(/https:\/\/[^\s<]+/g, function (raw) {
      var match = raw.match(/^(.*?)([.,!?;:)]*)$/);
      var url = match[1];
      var trail = match[2];
      var local = url.match(/^https:\/\/ai\.asharfarooq\.xyz\/#([a-z0-9-]+)$/);
      if (local) {
        return '<a href="#' + local[1] + '" class="ask-link">#' + local[1] + "</a>" + trail;
      }
      var label = url.replace(/^https:\/\//, "").replace(/\/$/, "");
      return '<a href="' + url + '" class="ask-link" target="_blank" rel="noopener">' + label + "</a>" + trail;
    });
  }

  // Tiny, safe markdown: escape first, then **bold**, _italic_, links, "- " bullets, line breaks.
  function rich(text) {
    return text.split("\n").map(function (line) {
      var bullet = /^\s*[-*•]\s+/.test(line);
      var h = linkify(
        esc(line.replace(/^\s*[-*•]\s+/, ""))
          .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
          .replace(/(^|\s)_([^_]+)_(?=\s|$|[.,!?])/g, "$1<em>$2</em>")
      );
      if (!line.trim()) return '<div class="ask-gap"></div>';
      return bullet ? '<div class="li"><span>' + h + "</span></div>" : "<div>" + h + "</div>";
    }).join("");
  }

  function render() {
    var html = "";
    if (!messages.length) {
      html +=
        '<div class="ask-intro">Hi! Ask anything about Ashar\'s AI projects: what they do, how they were built, or what tools he used.</div>' +
        '<div class="ask-chips">' +
        SUGGESTIONS.map(function (s) { return '<button type="button">' + esc(s) + "</button>"; }).join("") +
        "</div>";
    }
    messages.forEach(function (m) {
      var inner = m.role === "user"
        ? esc(m.content)
        : m.error
          ? (m.content ? rich(m.content) : "") + "<div><em>" + esc(m.error) + "</em></div>"
          : m.content
            ? rich(m.content)
            : '<span class="ask-dots"><span></span><span></span><span></span></span>';
      html += '<div class="ask-msg ' + (m.role === "user" ? "user" : "bot") + '"><div class="ask-bubble">' + inner + "</div></div>";
    });
    body.innerHTML = html;
    body.scrollTop = body.scrollHeight;
    send.disabled = busy;
  }

  // Conversation sent to the server: completed answers only. A failed turn (and the question that
  // produced it) stays on screen but is never resent as if it were a real answer.
  function historyFor(q) {
    var out = [];
    for (var i = 0; i < messages.length; i++) {
      var m = messages[i];
      var next = messages[i + 1];
      if (m.role === "user" && next && next.role === "assistant" && !next.error) {
        out.push({ role: "user", content: m.content }, { role: "assistant", content: next.content });
      }
    }
    out.push({ role: "user", content: q });
    return out;
  }

  function ask(q) {
    q = q.trim();
    if (!q || busy) return;
    var history = historyFor(q);
    var reply = { role: "assistant", content: "" };
    messages = messages.concat([{ role: "user", content: q }, reply]);
    live.textContent = "";
    input.value = "";
    busy = true;
    render();
    fetch("/api/ask/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history }),
    }).then(function (res) {
      if (!res.ok || !res.body) {
        return res.json().catch(function () { return {}; }).then(function (e) {
          throw new Error(e.error || "Something went wrong. Try again.");
        });
      }
      var reader = res.body.getReader();
      var dec = new TextDecoder();
      var raw = "";
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) {
            raw += dec.decode();
            if (raw.slice(-DONE_MARK.length) === DONE_MARK) {
              reply.content = raw.slice(0, -DONE_MARK.length).trim();
              return;
            }
            reply.content = raw.replace(FAIL_MARK, "").trim();
            // No success marker: the server reported a failure or the connection was cut off.
            throw new Error(reply.content ? "The answer was cut off. Try asking again." : "Something went wrong. Try again.");
          }
          raw += dec.decode(r.value, { stream: true });
          reply.content = raw.split("\u0000")[0];
          render();
          return pump();
        });
      }
      return pump();
    }).catch(function (e) {
      reply.error = e.message || "Something went wrong. Try again.";
    }).then(function () {
      if (!reply.content && !reply.error) reply.error = "No answer came back. Try again.";
      busy = false;
      render();
      // Announce only the finished reply to screen readers, not every streamed chunk.
      live.textContent = reply.error ? reply.error : reply.content.replace(/\*\*/g, "");
    });
  }

  function toggle(open) {
    var isOpen = open === undefined ? !panel.classList.contains("open") : open;
    panel.classList.toggle("open", isOpen);
    fab.setAttribute("aria-label", isOpen ? "Close chat" : "Ask about these projects");
    fab.setAttribute("aria-expanded", isOpen ? "true" : "false");
    fab.innerHTML = isOpen ? CLOSE_ICON + "<span>Close</span>" : CHAT_ICON + "<span>Ask AI</span>";
    if (isOpen) {
      render();
      setTimeout(function () { input.focus(); }, 50);
    } else if (panel.contains(document.activeElement) || document.activeElement === document.body) {
      fab.focus();
    }
  }

  fab.addEventListener("click", function () { toggle(); });
  panel.querySelector(".ask-close").addEventListener("click", function () { toggle(false); });
  body.addEventListener("click", function (e) {
    var b = e.target.closest(".ask-chips button");
    if (b) ask(b.textContent);
  });
  form.addEventListener("submit", function (e) { e.preventDefault(); ask(input.value); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && panel.classList.contains("open")) toggle(false);
  });
})();
