# Messenger Sidebar

Click the toolbar icon to open Facebook Messages. Open the **⋯** menu and choose **Keep on top**. Chrome opens Messenger in a resizable Picture-in-Picture window that stays visible when you switch tabs or click back into Chrome. Close the pinned window to unpin it. To return to Messenger after unpinning, click the toolbar icon again.

## Install

1. In Chrome 145 or later, open `chrome://extensions`.
2. Turn on **Developer mode**, select **Load unpacked**, and choose the folder containing `manifest.json`.
3. Pin **Messenger Sidebar** from the browser's Extensions menu and click its icon.

Already installed? Click **Reload** on the extension's card at `chrome://extensions` and allow access to `www.facebook.com` and `web.facebook.com` if prompted. Then click the toolbar icon.

## Using Messenger

The window uses your existing Facebook session and follows Facebook's redirects between `www.facebook.com` and `web.facebook.com`. If the inbox can't load, click **Open in tab**. If Facebook asks you to sign in, sign in there and then click **Reload** in Messenger.

After a successful load, the panel remembers the working Facebook host to avoid repeating the regional redirect. Reloading an open panel reuses its network rule.

To dock Messenger, select **Messenger Sidebar** from Chrome's side panel menu. In the sidebar, click **Collapse** to hide the chat while it keeps running, then click **Expand** to return to the same conversation. Using Chrome's close button unloads the chat.

Messenger attachments and direct image links open in a preview inside Messenger. Close the preview to return to the chat. Other web links open in your browser window. Ctrl-click or middle-click opens a web link in the background.

Facebook rejects requests marked as iframes. The extension changes the destination header for Messages frames under its own origin, removes their frame-options header, and adds a policy limiting the frame to the extension. Existing Content Security Policy directives stay in place. Meta can change its requirements for the embedded inbox.
