/*
 * What it does: Shows the real website on Apple TV, and turns remote buttons into keys the site understands.
 * Branch: main
 * Connects to: PipCompanion.swift, pillars/shared/pip-remote.js, pillars/shared/access-tools.js
 *
 * Apple has no public web view for Apple TV. This finds the hidden one by name while the app runs.
 * If a tvOS update removes it, the app shows the native screens in SiteScreens.swift instead.
 */
#if os(tvOS)
import SwiftUI
import UIKit

/// The parts of the hidden web view that this app uses.
@objc private protocol WebPage {
    @objc(loadRequest:) func load(_ request: URLRequest) -> AnyObject?
    @objc(evaluateJavaScript:completionHandler:) func run(_ script: String, whenDone: ((Any?, Error?) -> Void)?)
    @objc var canGoBack: Bool { get }
    @objc func goBack() -> AnyObject?
}

struct TelevisionSite: UIViewControllerRepresentable {
    /// Called when the website cannot be shown, so the app can switch to the native screens.
    let onUnavailable: () -> Void

    static let webViewClass: UIView.Type? = {
        dlopen("/System/Library/Frameworks/WebKit.framework/WebKit", RTLD_NOW)
        return NSClassFromString("WKWebView") as? UIView.Type
    }()

    func makeUIViewController(context: Context) -> TelevisionSiteController {
        TelevisionSiteController(onUnavailable: onUnavailable)
    }

    func updateUIViewController(_ controller: TelevisionSiteController, context: Context) {}
}

final class TelevisionSiteController: UIViewController {
    private let onUnavailable: () -> Void
    private var webView: UIView?
    private var page: WebPage? { webView.map { unsafeBitCast($0, to: WebPage.self) } }

    /// A TV is far away, so the page is laid out for a smaller screen and then enlarged to fill the TV.
    private let enlargement = 1.5

    init(onUnavailable: @escaping () -> Void) {
        self.onUnavailable = onUnavailable
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("This screen is only made in code.") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        guard let webViewClass = TelevisionSite.webViewClass else {
            onUnavailable()
            return
        }
        let webView = webViewClass.init(frame: view.bounds)
        // This screen reads the remote itself, so the web view must not react to presses.
        webView.isUserInteractionEnabled = false
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0.0"
        let userAgent = "Mozilla/5.0 (AppleTV; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
            + "Version/18.0 Safari/605.1.15 LearnCreatePlayChatNative/\(version) LCPC-TV LCPC-AppleTV"
        set(userAgent, for: "customUserAgent", on: webView)
        set(self, for: "navigationDelegate", on: webView)
        set(self, for: "UIDelegate", on: webView)
        let setInputDelegate = NSSelectorFromString("_setInputDelegate:")
        if webView.responds(to: setInputDelegate) { webView.perform(setInputDelegate, with: self) }
        view.addSubview(webView)
        self.webView = webView
        addSwipes()
        NotificationCenter.default.addObserver(
            self, selector: #selector(appWentToBackground),
            name: UIApplication.didEnterBackgroundNotification, object: nil)
        _ = page?.load(URLRequest(url: AppLinks.siteBaseURL))
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        guard let webView else { return }
        webView.bounds.size = CGSize(width: view.bounds.width / enlargement, height: view.bounds.height / enlargement)
        webView.center = CGPoint(x: view.bounds.midX, y: view.bounds.midY)
        webView.transform = CGAffineTransform(scaleX: enlargement, y: enlargement)
    }

    /// Asking first keeps the app running if a tvOS update removes a setting.
    private func set(_ value: Any, for name: String, on webView: UIView) {
        let setter = NSSelectorFromString("set\(name.prefix(1).uppercased())\(name.dropFirst()):")
        if webView.responds(to: setter) { webView.setValue(value, forKey: name) }
    }

    /// Apple TV pauses the app soon after it closes. Ask for a little time, so the site hears that this TV left.
    @objc private func appWentToBackground() {
        let application = UIApplication.shared
        var task = UIBackgroundTaskIdentifier.invalid
        let finish = {
            guard task != .invalid else { return }
            application.endBackgroundTask(task)
            task = .invalid
        }
        task = application.beginBackgroundTask(withName: "Leave the site", expirationHandler: finish)
        page?.run("window.lcpcLeavePage?.(); true", whenDone: nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + AppLinks.leavePageSeconds, execute: finish)
    }

    // MARK: Remote control

    /// The page draws a ring around the chosen control only while it has the focus.
    /// Remote presses still reach this screen, because the web view passes them on.
    private func giveFocusToPage() {
        webView?.becomeFirstResponder()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        giveFocusToPage()
    }

    private func addSwipes() {
        for direction in [UISwipeGestureRecognizer.Direction.up, .down, .left, .right] {
            let swipe = UISwipeGestureRecognizer(target: self, action: #selector(swiped))
            swipe.direction = direction
            view.addGestureRecognizer(swipe)
        }
    }

    @objc private func swiped(_ swipe: UISwipeGestureRecognizer) {
        switch swipe.direction {
        case .up: sendKey("ArrowUp")
        case .down: sendKey("ArrowDown")
        case .left: sendKey("ArrowLeft")
        default: sendKey("ArrowRight")
        }
    }

    override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        guard let press = presses.first else { return }
        switch press.type {
        case .upArrow: sendKey("ArrowUp")
        case .downArrow: sendKey("ArrowDown")
        case .leftArrow: sendKey("ArrowLeft")
        case .rightArrow: sendKey("ArrowRight")
        case .select: select()
        // Games and 3D views keep the arrows, so this button always moves on to the next control.
        case .playPause: page?.run("lcpcRemote.leaveControl()", whenDone: nil)
        case .menu: goBack()
        default: super.pressesBegan(presses, with: event)
        }
    }

    private func sendKey(_ key: String) {
        page?.run("lcpcRemote.press('\(key)')", whenDone: nil)
    }

    private func goBack() {
        page?.run("lcpcRemote.closePanel()") { [weak self] closed, _ in
            guard let self, closed as? Bool != true else { return }
            if self.page?.canGoBack == true {
                _ = self.page?.goBack()
            } else {
                // Nothing is left to go back to, so return to the Apple TV home screen.
                UIApplication.shared.sendAction(NSSelectorFromString("suspend"), to: UIApplication.shared, from: nil, for: nil)
            }
        }
    }

    /// Presses the focused control. Typing and choosing from a list use Apple TV's own screens.
    private func select() {
        page?.run("lcpcRemote.select()") { [weak self] answer, _ in
            guard let self, let field = answer as? [String: Any] else { return }
            let label = field["label"] as? String
            if let options = field["options"] as? [String] {
                self.choose(label: label, options: options)
            } else {
                self.type(label: label, text: field["text"] as? String ?? "", isSecret: field["secret"] as? Bool ?? false)
            }
        }
    }

    private func type(label: String?, text: String, isSecret: Bool) {
        let alert = UIAlertController(title: label, message: nil, preferredStyle: .alert)
        alert.addTextField { field in
            field.text = text
            field.isSecureTextEntry = isSecret
        }
        alert.addAction(UIAlertAction(title: t("Cancel"), style: .cancel))
        alert.addAction(UIAlertAction(title: t("OK"), style: .default) { [weak self] _ in
            self?.page?.run("lcpcRemote.type(\(Self.quoted(alert.textFields?.first?.text ?? "")))", whenDone: nil)
        })
        present(alert, animated: true)
    }

    private func choose(label: String?, options: [String]) {
        let alert = UIAlertController(title: label, message: nil, preferredStyle: .actionSheet)
        for (index, option) in options.enumerated() {
            alert.addAction(UIAlertAction(title: option, style: .default) { [weak self] _ in
                self?.page?.run("lcpcRemote.choose(\(index))", whenDone: nil)
            })
        }
        alert.addAction(UIAlertAction(title: t("Cancel"), style: .cancel))
        present(alert, animated: true)
    }

    /// Turns words into a safe piece of JavaScript text.
    private static func quoted(_ words: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: words, options: .fragmentsAllowed) else { return "''" }
        return String(data: data, encoding: .utf8) ?? "''"
    }

    // MARK: Messages from the web view

    @objc(webView:didFinishNavigation:) func finished(_ webView: UIView, navigation: AnyObject?) {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0.0"
        // Tells the site this is an app, so signing in shows a code to type on a phone.
        page?.run("window.lcpcNative ||= { platform: 'tvos', arch: 'arm64', version: '\(version)' }; true", whenDone: nil)
        page?.run(Self.remoteScript, whenDone: nil)
        giveFocusToPage()
    }

    @objc(webView:didFailProvisionalNavigation:withError:)
    func failed(_ webView: UIView, navigation: AnyObject?, error: NSError) {
        if error.code != NSURLErrorCancelled { onUnavailable() }
    }

    /// Without this, a list opens by itself when the arrows only pass over it. Select opens it instead.
    @objc(_webView:decidePolicyForFocusedElement:)
    func openFocusedField(_ webView: UIView, element: AnyObject) -> Int {
        let keepClosed = 2
        return keepClosed
    }

    /// Links that ask for a new window open here, because a TV has only one.
    @objc(webView:createWebViewWithConfiguration:forNavigationAction:windowFeatures:)
    func openWindow(_ webView: UIView, configuration: AnyObject, action: NSObject, features: AnyObject) -> UIView? {
        guard let request = action.value(forKey: "request") as? URLRequest, let target = request.url else { return nil }
        if AppLinks.opensInApp(target, siteHost: AppLinks.siteBaseURL.host ?? "") {
            _ = page?.load(request)
        } else {
            showAddress(target)
        }
        return nil
    }

    /// Other websites do not open here, the same as in the phone apps.
    @objc(webView:decidePolicyForNavigationAction:decisionHandler:)
    func allowPage(_ webView: UIView, action: NSObject, decide: @escaping (Int) -> Void) {
        let (cancel, allow) = (0, 1)
        let isWholePage = (action.value(forKey: "targetFrame") as? NSObject)?.value(forKey: "mainFrame") as? Bool ?? false
        guard isWholePage, let target = (action.value(forKey: "request") as? URLRequest)?.url,
              ["http", "https"].contains(target.scheme),
              !AppLinks.opensInApp(target, siteHost: AppLinks.siteBaseURL.host ?? "") else {
            decide(allow)
            return
        }
        decide(cancel)
        showAddress(target)
    }

    /// Apple TV has no browser, so show the address to open on another device.
    private func showAddress(_ target: URL) {
        let address = (target.host ?? "") + target.path
        let alert = UIAlertController(title: t("Open this on your phone or computer"), message: address, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: t("OK"), style: .default))
        present(alert, animated: true)
    }

    @objc(webView:runJavaScriptAlertPanelWithMessage:initiatedByFrame:completionHandler:)
    func showMessage(_ webView: UIView, message: String, frame: AnyObject, whenDone: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: t("OK"), style: .default) { _ in whenDone() })
        present(alert, animated: true)
    }

    @objc(webView:runJavaScriptConfirmPanelWithMessage:initiatedByFrame:completionHandler:)
    func askQuestion(_ webView: UIView, message: String, frame: AnyObject, whenDone: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: t("Cancel"), style: .cancel) { _ in whenDone(false) })
        alert.addAction(UIAlertAction(title: t("OK"), style: .default) { _ in whenDone(true) })
        present(alert, animated: true)
    }

    /// Runs in the page after it loads. The site moves its own focus when it receives arrow keys.
    private static let remoteScript = """
    window.lcpcRemote ||= (() => {
      const textTypes = ['text', 'search', 'email', 'url', 'tel', 'password', 'number', ''];
      const isTyping = control => control.matches('textarea, [contenteditable=""], [contenteditable=true]') ||
        (control.matches('input') && textTypes.includes(control.getAttribute('type') || ''));
      let field = null;
      const sendKey = (target, key) => {
        for (const name of ['keydown', 'keyup']) {
          target.dispatchEvent(new KeyboardEvent(name, { key, code: key, bubbles: true, cancelable: true }));
        }
      };
      const announceChange = () => {
        for (const name of ['input', 'change']) field.dispatchEvent(new Event(name, { bubbles: true }));
      };
      const labelOf = control => control.getAttribute('aria-label') || control.labels?.[0]?.textContent.trim() ||
        control.getAttribute('placeholder') || '';
      return {
        press(key) {
          const control = document.activeElement || document.body;
          // Typing happens on Apple TV's own keyboard, so arrows can always leave a text box or list.
          sendKey(isTyping(control) || control.matches('select') ? document.body : control, key);
        },
        leaveControl() { sendKey(document.body, 'ArrowDown'); },
        closePanel() {
          const panel = [...document.querySelectorAll('dialog[open]')].pop();
          if (!panel) return false;
          panel.close();
          return true;
        },
        select() {
          field = document.activeElement;
          if (!field || field === document.body) return null;
          const label = labelOf(field);
          if (field.matches('select')) return { label, options: [...field.options].map(option => option.text) };
          if (isTyping(field)) return { label, text: field.value ?? field.textContent, secret: field.type === 'password' };
          if (field.matches('canvas, [role=application], .stage-view')) sendKey(field, 'Enter');
          else field.click();
          return null;
        },
        type(words) {
          if ('value' in field) field.value = words;
          else field.textContent = words;
          announceChange();
        },
        choose(index) {
          field.selectedIndex = index;
          announceChange();
        },
      };
    })();
    true
    """
}
#endif
