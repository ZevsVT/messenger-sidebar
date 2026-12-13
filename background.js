const panelUrl = chrome.runtime.getURL("panel.html");
const popoutUrl = `${panelUrl}?popout`;
const pinnedUrl = `${panelUrl}?pinned`;
let openingMessenger;

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(console.error);
});

chrome.action.onClicked.addListener((tab) => {
  if (tab.incognito) return chrome.sidePanel.open({ tabId: tab.id }).catch(console.error);
  if (!openingMessenger) {
    openingMessenger = openMessenger(tab.windowId).catch(console.error).finally(() => {
      openingMessenger = undefined;
    });
  }
  return openingMessenger;
});

async function openMessenger(browserId) {
  const { messengerWindow } = await chrome.storage.session.get("messengerWindow");
  if (messengerWindow) {
    const popup = await chrome.windows.get(messengerWindow.id).catch(() => null);
    if (popup) {
      await chrome.windows.update(popup.id, {
        focused: true,
        ...(popup.state === "minimized" && { state: "normal" }),
      });
      await chrome.storage.session.set({ messengerWindow: { id: popup.id, browserId } });
      return;
    }
  }

  const browser = await chrome.windows.get(browserId).catch(() => null);
  const options = { url: popoutUrl, type: "popup", focused: true, width: 520, height: 680 };
  const gap = 16;
  let popup;
  if (browser?.width > options.width + 2 * gap && browser.height > options.height + 2 * gap) {
    popup = await chrome.windows.create({
      ...options,
      left: browser.left + browser.width - options.width - gap,
      top: browser.top + browser.height - options.height - gap,
    }).catch(() => null);
  }
  // Let Chrome place the popup if the requested bounds fall outside the visible display.
  popup ??= await chrome.windows.create(options);
  await chrome.storage.session.set({ messengerWindow: { id: popup.id, browserId } });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "open-chat-link") return;
  const fromPinnedPanel = sender.url?.split("#", 1)[0] === pinnedUrl;
  const fromChat = /^https:\/\/(www|web)\.facebook\.com\/messages\//.test(sender.url);
  if (!fromPinnedPanel && !fromChat && sender.url !== popoutUrl) return;

  const url = typeof message.url === "string" ? URL.parse(message.url) : null;
  if (url?.protocol !== "https:" && url?.protocol !== "http:") return;

  const pinned = fromPinnedPanel || (fromChat && message.pinned === true);
  openChatTab(url.href, sender.tab?.windowId, message.background !== true, pinned).then(() => {
    sendResponse(true);
  }).catch((error) => {
    console.error(error);
    sendResponse(false);
  });
  return true;
});

async function openChatTab(url, windowId, active, pinned) {
  const { messengerWindow } = await chrome.storage.session.get("messengerWindow");
  if (!pinned && (!messengerWindow || windowId !== messengerWindow.id)) {
    await chrome.tabs.create({ url, windowId, active });
    return;
  }

  const browser = messengerWindow && await chrome.windows.get(messengerWindow.browserId).catch(() => null);
  const target = browser?.type === "normal" ? browser : (await chrome.windows.getAll({ windowTypes: ["normal"] }))
    .find((candidate) => !candidate.incognito);
  if (!target) {
    await chrome.windows.create({ url, type: "normal", focused: active });
    return;
  }

  await chrome.tabs.create({ url, windowId: target.id, active });
  if (active) await chrome.windows.update(target.id, { focused: true });
}
