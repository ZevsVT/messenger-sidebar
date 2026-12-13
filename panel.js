const facebookOrigins = ["https://www.facebook.com", "https://web.facebook.com"];
const isPopout = location.search === "?popout";
const isPinned = location.search === "?pinned";
let inboxUrl = `${facebookOrigins[0]}/messages/`;
try {
  const savedOrigin = localStorage.getItem("inbox-origin");
  if (facebookOrigins.includes(savedOrigin)) inboxUrl = `${savedOrigin}/messages/`;
} catch (error) {
  console.warn("Couldn't read the preferred Facebook host.", error);
}
let conversationUrl = isPinned ? messengerUrl(new URLSearchParams(location.hash.slice(1)).get("inbox")) : undefined;
if (conversationUrl) inboxUrl = `${new URL(conversationUrl).origin}/messages/`;

function messengerUrl(value) {
  const url = typeof value === "string" ? URL.parse(value) : null;
  if (url && facebookOrigins.includes(url.origin) && url.pathname.startsWith("/messages/")) return url.href;
}

const frame = document.querySelector("#inbox");
const toolbar = document.querySelector("header");
const options = document.querySelector("#options");
const status = document.querySelector("#status");
const reload = document.querySelector("#reload");
const preview = document.querySelector("#image-preview");
const image = preview.querySelector("img");
const attachment = document.querySelector("#attachment");
const imageError = document.querySelector("#image-error");
const panelId = crypto.randomUUID();
let inboxTimeout;
let inboxRulesReady = false;

window.addEventListener("message", (event) => {
  if (event.source === frame.contentWindow && facebookOrigins.includes(event.origin) && event.data?.type === "request-messenger-panel-id") {
    event.source.postMessage({ type: "messenger-panel-id", panelId, pinned: isPinned }, event.origin);
    clearTimeout(inboxTimeout);
    frame.hidden = false;
    toolbar.hidden = isPinned;
    if (isPopout) {
      toolbar.setAttribute("popover", "auto");
      options.hidden = false;
    }
    status.hidden = true;
    inboxUrl = `${event.origin}/messages/`;
    reportPinnedStatus("ready");
    try {
      localStorage.setItem("inbox-origin", event.origin);
    } catch (error) {
      console.warn("Couldn't remember the preferred Facebook host.", error);
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== "preview-chat-media" || message.panelId !== panelId) return;
  if (!facebookOrigins.some((origin) => sender.url?.startsWith(`${origin}/messages/`))) return;

  const url = typeof message.url === "string" ? URL.parse(message.url) : null;
  if (url?.protocol !== "https:" && url?.protocol !== "http:") return;

  const isAttachment = facebookOrigins.includes(url.origin) && /^\/messenger_media\/?$/.test(url.pathname);
  imageError.hidden = true;
  image.hidden = isAttachment;
  attachment.hidden = !isAttachment;
  if (isAttachment) {
    image.removeAttribute("src");
    attachment.src = url.href;
  } else {
    attachment.removeAttribute("src");
    image.src = url.href;
  }
  if (!preview.open) preview.showModal();
});

image.addEventListener("error", () => { imageError.hidden = false; });
preview.addEventListener("close", () => {
  image.removeAttribute("src");
  attachment.removeAttribute("src");
});

function reportPinnedStatus(state) {
  if (isPinned) window.parent?.opener?.postMessage({ type: "pinned-inbox-status", state }, location.origin);
}

function loadInbox(url) {
  frame.src = url;
  // Chrome's iframe load event also fires for blocked pages. Wait for the inbox content script.
  inboxTimeout = setTimeout(() => {
    if (url !== inboxUrl) {
      status.textContent = "Opening Messenger inbox…";
      loadInbox(inboxUrl);
      return;
    }
    status.textContent = "Messenger didn’t open here. Use Open in tab to access Messages or sign in, then try Reload.";
    reportPinnedStatus("failed");
  }, url === inboxUrl ? 15000 : 5000);
}

async function configureInboxRules() {
  const extensionId = chrome.runtime.id;
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [1],
    addRules: [{
      id: 1,
      condition: {
        regexFilter: "^https://(www|web)\\.facebook\\.com/(messages/|messenger_media/?(\\?|$))",
        topDomains: [extensionId],
        resourceTypes: ["sub_frame"],
        requestMethods: ["get"],
      },
      action: {
        type: "modifyHeaders",
        // Facebook returns HTTP 400 when it receives an iframe destination.
        requestHeaders: [{ header: "sec-fetch-dest", operation: "set", value: "document" }],
        responseHeaders: [
          { header: "x-frame-options", operation: "remove" },
          {
            header: "content-security-policy",
            operation: "append",
            value: `frame-ancestors chrome-extension://${extensionId}`,
          },
        ],
      },
    }],
  });

  inboxRulesReady = true;
}

function showError(message, error) {
  console.error(error);
  showToolbar();
  status.textContent = message;
  status.hidden = false;
}

function showToolbar() {
  toolbar.removeAttribute("popover");
  toolbar.hidden = false;
  options.hidden = true;
}

async function reloadInbox() {
  reload.disabled = true;
  clearTimeout(inboxTimeout);
  frame.hidden = true;
  showToolbar();
  status.textContent = "Opening Messenger…";
  status.hidden = false;

  try {
    if (!inboxRulesReady) await configureInboxRules();
    const url = conversationUrl ?? inboxUrl;
    conversationUrl = undefined;
    loadInbox(url);
  } catch (error) {
    showError("Couldn't load Messenger. Check Facebook site access or use Open in tab.", error);
    reportPinnedStatus("failed");
  } finally {
    reload.disabled = false;
  }
}

function currentConversation() {
  if (frame.hidden) return inboxUrl;

  const { port1, port2 } = new MessageChannel();
  return new Promise((resolve) => {
    const finish = (url) => {
      clearTimeout(timeout);
      port1.close();
      resolve(messengerUrl(url) ?? inboxUrl);
    };
    const timeout = setTimeout(finish, 300);
    port1.onmessage = (event) => finish(event.data);
    frame.contentWindow.postMessage({ type: "request-messenger-url" }, new URL(inboxUrl).origin, [port2]);
  });
}

const keepOnTop = document.querySelector("#keep-on-top");
const pinStatus = document.querySelector("#pin-status");
keepOnTop.hidden = !isPopout || !window.documentPictureInPicture;
keepOnTop.addEventListener("click", async () => {
  const pictureInPicture = window.documentPictureInPicture;
  if (pictureInPicture.window) {
    pictureInPicture.window.close();
    return;
  }

  keepOnTop.disabled = true;
  pinStatus.hidden = true;
  let pinnedWindow;
  try {
    const opening = pictureInPicture.requestWindow({
      width: window.innerWidth,
      height: window.innerHeight,
      disallowReturnToOpener: true,
    });
    const conversation = currentConversation();
    pinnedWindow = await opening;
    const inbox = await conversation;
    if (pinnedWindow.closed) return;

    const pinnedDocument = pinnedWindow.document;
    pinnedDocument.title = "Messenger";
    pinnedDocument.body.style.margin = "0";
    const panel = pinnedDocument.createElement("iframe");
    panel.title = "Messenger";
    panel.style.cssText = "display: block; width: 100%; height: 100dvh; border: 0";
    const hash = new URLSearchParams({ inbox });
    panel.src = chrome.runtime.getURL("panel.html") + `?pinned#${hash}`;

    let inboxOpened = false;
    const failed = () => {
      if (inboxOpened || pinnedWindow.closed) return;
      pinnedWindow.close();
      pinStatus.textContent = "Messenger couldn’t load in the pinned window. Try Keep on top again.";
      pinStatus.hidden = false;
    };
    const timeout = setTimeout(failed, 25000);
    const onPinnedStatus = async (event) => {
      if (event.origin !== location.origin || event.source !== panel.contentWindow || event.data?.type !== "pinned-inbox-status") return;
      if (event.data.state === "failed") failed();
      if (event.data.state !== "ready" || inboxOpened || pinnedWindow.closed) return;

      inboxOpened = true;
      clearTimeout(timeout);
      keepOnTop.setAttribute("aria-pressed", "true");
      const openerTab = await chrome.tabs.getCurrent();
      if (openerTab && !pinnedWindow.closed) {
        await chrome.windows.update(openerTab.windowId, { state: "minimized" }).catch(console.warn);
      }
    };
    window.addEventListener("message", onPinnedStatus);
    pinnedWindow.addEventListener("pagehide", () => {
      clearTimeout(timeout);
      window.removeEventListener("message", onPinnedStatus);
      keepOnTop.setAttribute("aria-pressed", "false");
    }, { once: true });
    pinnedDocument.body.append(panel);
  } catch (error) {
    pinnedWindow?.close();
    console.error(error);
    pinStatus.textContent = "Couldn't pin Messenger. Try Keep on top again.";
    pinStatus.hidden = false;
  } finally {
    keepOnTop.disabled = false;
  }
});

toolbar.addEventListener("click", (event) => {
  if (event.target.closest("button") && toolbar.matches(":popover-open")) toolbar.hidePopover();
});
reload.addEventListener("click", reloadInbox);
const collapse = document.querySelector("#collapse");
collapse.hidden = isPopout || isPinned;
collapse.addEventListener("click", ({ currentTarget: button }) => {
  // Closing Chrome's panel unloads the inbox. Hide the live frame in place.
  const expanded = button.getAttribute("aria-expanded") === "false";
  button.setAttribute("aria-expanded", String(expanded));
  button.textContent = expanded ? "Collapse" : "Expand";
});
document.querySelector("#open-in-tab").addEventListener("click", async () => {
  try {
    if (isPopout || isPinned) {
      const opened = await chrome.runtime.sendMessage({ type: "open-chat-link", url: inboxUrl });
      if (!opened) throw new Error("Messenger tab did not open.");
    } else {
      await chrome.tabs.create({ url: inboxUrl });
    }
  } catch (error) {
    showError("Couldn't open Messenger in a new tab.", error);
  }
});

reloadInbox();
