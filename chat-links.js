const extensionOrigin = `chrome-extension://${chrome.runtime.id}`;
if (location.ancestorOrigins[0] === extensionOrigin) {
  const chatStyles = new CSSStyleSheet();
  chatStyles.replaceSync(`
    :root, .__fb-light-mode, .__fb-dark-mode { --header-height: 0px !important; }
    [role="banner"]:not(main [role="banner"], [role="main"] [role="banner"]),
    header:has(a[aria-label="Facebook"]) {
      display: none !important;
    }
  `);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, chatStyles];

  const facebookOrigins = ["https://www.facebook.com", "https://web.facebook.com"];
  let panelId;
  let pinned;
  window.addEventListener("message", (event) => {
    if (event.origin !== extensionOrigin || event.source !== window.parent) return;
    if (event.data?.type === "messenger-panel-id") {
      panelId = event.data.panelId;
      pinned = event.data.pinned === true;
    }
    if (event.data?.type === "request-messenger-url" && event.ports[0]) {
      event.ports[0].postMessage(location.href);
      event.ports[0].close();
    }
  });
  window.parent.postMessage({ type: "request-messenger-panel-id" }, extensionOrigin);

  const routeChatLink = (event, previewPhase) => {
    if (!event.isTrusted || event.defaultPrevented) return;
    if (event.button !== (event.type === "auxclick" ? 1 : 0)) return;

    const link = event.composedPath().find((node) => node instanceof HTMLAnchorElement && node.hasAttribute("href"));
    if (!link) return;

    const url = URL.parse(link.href);
    if (url?.protocol !== "https:" && url?.protocol !== "http:") return;

    const isMetaRedirect = url.pathname === "/l.php" &&
      ["www.facebook.com", "l.facebook.com", "lm.facebook.com", "l.messenger.com"].includes(url.hostname);
    const imageUrl = isMetaRedirect
      ? URL.parse(url.searchParams.get("u") ?? "")
      : url;
    const isAttachment = facebookOrigins.includes(imageUrl?.origin) && /^\/messenger_media\/?$/.test(imageUrl.pathname);
    const thumbnail = link.querySelector("img");
    const thumbnailUrl = URL.parse(thumbnail?.currentSrc || thumbnail?.src || "");
    const isPicture = imageUrl && ["http:", "https:"].includes(imageUrl.protocol) && (
      /\.(avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i.test(imageUrl.pathname) ||
      (thumbnailUrl?.origin === imageUrl.origin && thumbnailUrl.pathname === imageUrl.pathname)
    );
    // Let Messenger handle photos in its viewer before previewing a plain image link.
    if ((!isAttachment && Boolean(isPicture)) !== previewPhase) return;

    const isInboxLink = facebookOrigins.includes(url.origin) && url.pathname.startsWith("/messages/");
    const background = event.button === 1 || event.ctrlKey || event.metaKey;
    const opensPreview = isAttachment || isPicture;
    if (!opensPreview && isInboxLink && link.target.toLowerCase() !== "_blank" && !background) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    const message = opensPreview
      ? { type: "preview-chat-media", panelId, url: imageUrl.href }
      : { type: "open-chat-link", url: url.href, background, pinned };
    chrome.runtime.sendMessage(message).catch(console.error);
  };

  for (const type of ["click", "auxclick"]) {
    window.addEventListener(type, (event) => routeChatLink(event, false), true);
    window.addEventListener(type, (event) => routeChatLink(event, true));
  }
}
