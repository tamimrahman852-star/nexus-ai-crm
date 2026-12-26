// NexusAI chat box: a round button that opens and closes the chat.
(function () {
  var script = document.currentScript;
  var id = script && script.getAttribute("data-chat");
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
  var origin = new URL(script.src).origin;

  function start() {
    var button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", "Open chat");
    button.setAttribute("aria-expanded", "false");
    button.textContent = "💬";
    button.style.cssText = "position:fixed;bottom:16px;right:16px;width:56px;height:56px;border:0;border-radius:50%;background:#4f46e5;color:#fff;font-size:24px;cursor:pointer;z-index:2147483647";
    var frame = null;
    button.addEventListener("click", function () {
      var open = button.getAttribute("aria-expanded") !== "true";
      // The chat loads only when someone first opens it.
      if (!frame) {
        frame = document.createElement("iframe");
        frame.src = origin + "/chat/" + id;
        frame.title = "Chat";
        frame.style.cssText = "position:fixed;bottom:84px;right:16px;width:340px;max-width:calc(100vw - 32px);height:460px;max-height:calc(100vh - 110px);border:1px solid #ccc;border-radius:12px;background:#fff;z-index:2147483647";
        document.body.appendChild(frame);
      }
      frame.style.display = open ? "block" : "none";
      button.textContent = open ? "✕" : "💬";
      button.setAttribute("aria-expanded", String(open));
      button.setAttribute("aria-label", open ? "Close chat" : "Open chat");
    });
    document.body.appendChild(button);
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);
})();
