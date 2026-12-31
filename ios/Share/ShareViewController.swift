import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// "Dinner Table" in the share sheet: saves the recipe on the page being shared.
final class ShareViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        let host = UIHostingController(rootView: ShareView(loadURL: { [weak self] in await self?.sharedURL() }) { [weak self] in
            self?.extensionContext?.completeRequest(returningItems: nil)
        })
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(host.view)
        host.didMove(toParent: self)
    }

    private func sharedURL() async -> URL? {
        let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
        for provider in items.flatMap({ $0.attachments ?? [] }) where provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
            if let url = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier) as? URL { return url }
        }
        return nil
    }
}

private struct ShareView: View {
    enum Status {
        case working
        case saved(String)
        case failed(String)
    }

    let loadURL: () async -> URL?
    let onDone: () -> Void
    @State private var status = Status.working

    var body: some View {
        NavigationStack {
            Group {
                switch status {
                case .working:
                    ProgressView("Saving recipe…")
                case let .saved(title):
                    ContentUnavailableView("Saved", systemImage: "checkmark.circle", description: Text("\(title) is in your recipes."))
                case let .failed(message):
                    ContentUnavailableView("Couldn't Save", systemImage: "exclamationmark.triangle", description: Text(message))
                }
            }
            .navigationTitle("Dinner Table")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done", action: onDone) } }
        }
        .tint(Theme.accent)
        .task { await save() }
    }

    private func save() async {
        guard let url = await loadURL() else {
            status = .failed("There's no web page here to save.")
            return
        }
        do {
            let api = try API.signedIn()
            status = .saved(try await api.createRecipe(api.readRecipe(from: url)).title)
        } catch APIError.signedOut {
            status = .failed("Open the Dinner Table app to get started first.")
        } catch let error as APIError {
            status = .failed(error.localizedDescription)
        } catch {
            status = .failed("Check your connection and try again.")
        }
    }
}
