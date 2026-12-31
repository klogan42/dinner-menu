import WebKit

/// Opens a page on the phone, the way Safari would, and reads the recipe it holds for search engines.
@MainActor
final class PageReader {
    private let webView: WKWebView = {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        return WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: configuration)
    }()

    // The same as in Share/SharedPage.js
    private static let script = """
        Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
            .filter(s => /"Recipe"/.test(s.textContent)).map(s => s.outerHTML).join("\\n").slice(0, 900000)
        """

    /// Returns nil if no recipe has appeared after about 15 seconds.
    func recipeData(at url: URL) async -> String? {
        webView.load(URLRequest(url: url, timeoutInterval: 15))
        for _ in 0..<30 {
            guard (try? await Task.sleep(for: .seconds(0.5))) != nil else { break }
            if let html = try? await webView.evaluateJavaScript(Self.script) as? String, !html.isEmpty { return html }
        }
        webView.stopLoading()
        return nil
    }
}
