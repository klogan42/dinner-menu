import AVFoundation
import PhotosUI
import SwiftUI
#if os(iOS)
import VisionKit
#endif

/// Adds a recipe by hand, from a photo or from a web page, or edits a saved one.
struct RecipeFormView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    /// The recipe being edited, or nil to add a new one.
    var editing: Recipe?

    @State private var link = ""
    @FocusState private var isLinkFocused: Bool
    @State private var photos: [PhotosPickerItem] = []
    @State private var isChoosingPhotos = false
    /// Whether photos can be sent to Claude, or nil until the person has been asked. Settings can change it.
    @AppStorage(PhotoSharing.key) private var sendsPhotos: Bool?
    /// What to open once they've answered.
    @State private var askingBefore: PhotoSource?
    @State private var isAsking = false
    @State private var isTakingPhoto = false
    /// Set once the form has been filled in from a photo.
    @State private var scan: RecipeScan?
    /// A likelier name, if a word in the scanned one was probably misread.
    @State private var suggestedTitle: String?
    @State private var isCheckingTitle = false
    @State private var recipe = API.NewRecipe(title: "")
    @State private var ingredients = ""
    @State private var steps = ""
    /// Apart from `recipe`, so reading a photo or link doesn't lose them.
    @State private var tags: [String] = []
    /// Still being typed. Saving adds it, so it isn't lost when Return wasn't pressed.
    @State private var newTag = ""
    @State private var work: Work?
    @State private var errorMessage: String?
    /// False until the latest copy of the recipe being edited has arrived.
    @State private var isLoaded = false

    private enum PhotoSource { case camera, library }
    private enum Work { case loading, reading, importing, saving }

    private var title: String { recipe.title.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var isReady: Bool { editing == nil || isLoaded }
    private var hasContent: Bool { !title.isEmpty || !ingredients.isEmpty || !steps.isEmpty }

    var body: some View {
        NavigationStack {
            Form {
                if let errorMessage {
                    Label(errorMessage, systemImage: "exclamationmark.triangle").foregroundStyle(.red)
                }

                if isReady {
                    fields
                } else if errorMessage != nil {
                    Button("Try Again") { Task { await load() } }
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
            .task { await load() }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle(editing == nil ? "Add Recipe" : "Edit Recipe")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(work == .saving ? "Saving…" : "Save") { Task { await save() } }
                        .disabled(title.isEmpty || work != nil || !isReady)
                }
            }
            // Don't lose what's been typed to a stray swipe
            .interactiveDismissDisabled(hasContent || (work != nil && work != .loading))
            .onChange(of: photos) { Task { await readPickedPhotos() } }
            .photosPicker(isPresented: $isChoosingPhotos, selection: $photos, maxSelectionCount: 5, selectionBehavior: .ordered, matching: .images)
            .alert("Read photos with Claude?", isPresented: $isAsking) {
                Button("Use Claude") { answer(true) }
                Button("Keep Photos on iPhone") { answer(false) }
                Button("Cancel", role: .cancel) { askingBefore = nil }
            } message: {
                Text(PhotoSharing.explanation + " You can change this in Settings.")
            }
            #if os(iOS)
            .fullScreenCover(isPresented: $isTakingPhoto) {
                PageCamera { pages in
                    isTakingPhoto = false
                    if !pages.isEmpty { Task { await read { pages } } }
                }
                .ignoresSafeArea()
            }
            #endif
        }
    }

    @ViewBuilder private var fields: some View {
        if editing == nil {
            Section {
                if work == .reading {
                    HStack(spacing: 12) {
                        ProgressView()
                        Text("Reading the recipe…").foregroundStyle(.secondary)
                    }
                } else {
                    #if os(iOS)
                    if VNDocumentCameraViewController.isSupported {
                        Button("Take a Photo", systemImage: "camera") { choose(.camera) }
                    }
                    #endif
                    Button("Choose Photos", systemImage: "photo") { choose(.library) }
                }
            } footer: {
                Text("Fill in the form from a cookbook, recipe card or screenshot, one recipe at a time. If it has several pages, add them in order.\(sendsToClaude ? " Photos are sent to Claude, an AI made by Anthropic, to be read." : "")")
            }
            .disabled(work != nil)

            Section {
                linkField
                Button(work == .importing ? "Importing…" : "Import from Link") { Task { await importRecipe() } }
                    .disabled(webURL == nil || work != nil)
            } footer: {
                Text("Paste a recipe's web address to fill in the form.")
            }
        }

        Section {
            TextField("Name", text: $recipe.title)
            // Goes away once the name is changed
            if let scan, let suggestion = suggestedTitle, recipe.title == scan.title {
                Button("Did you mean \u{201C}\(suggestion)\u{201D}?", systemImage: "sparkles") { recipe.title = suggestion }
            }
            TextField("Description", text: $recipe.description, axis: .vertical)
        } footer: {
            if let scan {
                Text(isCheckingTitle && recipe.title == scan.title ? "Checking the name…" : "Check the name, as handwriting is easy to misread.")
            }
        }

        Section {
            LinesEditor(placeholder: "One per line, like 2 cups rice", text: $ingredients)
        } header: {
            Text("Ingredients")
        } footer: {
            if let scan {
                let doubtful = scan.doubtful.map { "\u{201C}\($0)\u{201D}" }.formatted(.list(type: .and))
                Text("Check the amounts, as small fractions like ¼ are easy to misread.\(doubtful.isEmpty ? "" : " Look closely at \(doubtful).")")
            }
        }
        Section("Steps") {
            LinesEditor(placeholder: "One per line", text: $steps)
        }

        Section {
            Stepper("Prep: \(recipe.prepTimeMinutes) min", value: $recipe.prepTimeMinutes, in: 0...10000, step: 5)
            Stepper("Cook: \(recipe.cookTimeMinutes) min", value: $recipe.cookTimeMinutes, in: 0...10000, step: 5)
            Stepper("Serves \(recipe.servings)", value: $recipe.servings, in: 1...100)
        }
        TagsSection(tags: $tags, newTag: $newTag)
    }

    private var linkField: some View {
        TextField("https://…", text: $link)
            .focused($isLinkFocused)
            .autocorrectionDisabled()
            #if os(iOS)
            .textInputAutocapitalization(.never)
            .keyboardType(.URL)
            #endif
    }

    private var webURL: URL? {
        guard let url = URL(string: link.trimmingCharacters(in: .whitespacesAndNewlines)),
              ["http", "https"].contains(url.scheme?.lowercased()), url.host() != nil else { return nil }
        return url
    }

    private func importRecipe() async {
        guard let webURL else { return }
        isLinkFocused = false // the keyboard would cover the result
        await run(.importing) {
            let api = try API.signedIn()
            do {
                fill(from: try await api.readRecipe(from: webURL))
            } catch let error as APIError where error.isUnreadablePage {
                // Some sites turn away the server but open on a phone
                guard let html = await PageReader().recipeData(at: webURL) else { throw error }
                fill(from: try await api.readRecipe(from: webURL, html: html))
            }
            scan = nil
        }
    }

    private var sendsToClaude: Bool { sendsPhotos == true && !RecipeScan.canUseAppleModel }

    private func choose(_ source: PhotoSource) {
        if sendsPhotos == nil && !RecipeScan.canUseAppleModel {
            askingBefore = source
            isAsking = true
        } else {
            open(source)
        }
    }

    private func answer(_ agreed: Bool) {
        sendsPhotos = agreed
        if let askingBefore { open(askingBefore) }
        askingBefore = nil
    }

    private func open(_ source: PhotoSource) {
        switch source {
        case .camera: openCamera()
        case .library: isChoosingPhotos = true
        }
    }

    private func openCamera() {
        errorMessage = nil
        if [.denied, .restricted].contains(AVCaptureDevice.authorizationStatus(for: .video)) {
            errorMessage = "Camera access is off. Turn it on for Dinner Table in the Settings app, or choose a photo instead."
        } else {
            isTakingPhoto = true
        }
    }

    private func readPickedPhotos() async {
        guard !photos.isEmpty else { return }
        let picked = photos
        photos = [] // so the same photo can be chosen again
        await read {
            var pages: [Data] = []
            for photo in picked {
                if let page = try await photo.loadTransferable(type: Data.self) { pages.append(page) }
            }
            return pages
        }
    }

    private func read(_ pages: () async throws -> [Data]) async {
        await run(.reading) {
            TitleSuggestion.prepare()
            let found: RecipeScan
            do {
                found = try await RecipeScan.read(pages(), sendingTo: sendsToClaude ? API.signedIn() : nil)
            } catch let error as APIError {
                throw error
            } catch {
                found = RecipeScan() // not a photo that can be opened
            }
            guard !found.isEmpty else {
                errorMessage = "Couldn't find a recipe in that photo. Try again in good light with the whole recipe in view."
                return
            }
            if let problem = found.problem {
                errorMessage = "\(problem) A simpler scanner read it instead, so check it closely."
            }
            scan = found
            suggestedTitle = nil
            isCheckingTitle = true
            // Left out of `recipe` so saving splits the amounts from the names
            ingredients = found.ingredients.joined(separator: "\n")
            steps = found.steps.joined(separator: "\n")
            recipe = API.NewRecipe(
                title: found.title, description: found.description,
                prepTimeMinutes: found.prepTimeMinutes ?? 0, cookTimeMinutes: found.cookTimeMinutes ?? 0, servings: found.servings ?? 4
            )
            // The form can be used while this is worked out
            Task {
                let suggestion = await TitleSuggestion.suggest(for: found)
                // Another photo or a link may have filled in the form since
                guard scan == found else { return }
                suggestedTitle = suggestion
                isCheckingTitle = false
            }
        }
    }

    /// Gets the latest copy, so saving doesn't undo a change made on the website or by someone else.
    private func load() async {
        guard let editing, !isLoaded, work == nil else { return }
        await run(.loading) {
            let latest = API.NewRecipe(try await API.signedIn().recipe(editing.id))
            fill(from: latest)
            tags = latest.tags ?? []
            isLoaded = true
        }
    }

    private func fill(from source: API.NewRecipe) {
        recipe = source
        ingredients = source.ingredients.map(\.line).joined(separator: "\n")
        steps = source.steps.map(Self.oneLine).joined(separator: "\n")
    }

    private static func oneLine(_ step: String) -> String {
        step.split(whereSeparator: \.isNewline).joined(separator: " ").trimmingCharacters(in: .whitespaces)
    }

    private static func lines(_ text: String) -> [String] {
        text.split(whereSeparator: \.isNewline)
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
    }

    /// Only reads lines that changed. Reading "2 large eggs" again could split it differently than it was saved.
    private func readIngredients() async throws -> [Ingredient] {
        let saved = Dictionary(recipe.ingredients.map { ($0.line, $0) }, uniquingKeysWith: { first, _ in first })
        let lines = Self.lines(ingredients)
        let changed = lines.filter { saved[$0] == nil }
        guard !changed.isEmpty else { return lines.compactMap { saved[$0] } }

        let parsed = try await API.signedIn().parseIngredients(changed.joined(separator: "\n"))
        // One line can become several ("1 onion, 2 carrots"), so then they all go where the first change was
        var groups = parsed.count == changed.count ? parsed.map { [$0] } : [parsed]
        return lines.flatMap { line in
            if let same = saved[line] { return [same] }
            return groups.isEmpty ? [] : groups.removeFirst()
        }
    }

    private func readSteps() -> [String] {
        let saved = Dictionary(recipe.steps.map { (Self.oneLine($0), $0) }, uniquingKeysWith: { first, _ in first })
        return Self.lines(steps).map { saved[$0] ?? String($0.prefix(2000)) }
    }

    private func save() async {
        await run(.saving) {
            var new = recipe
            new.title = String(title.prefix(255))
            new.description = String(recipe.description.prefix(2000))
            tags.addTag(newTag)
            newTag = ""
            new.tags = tags
            new.steps = readSteps()
            guard new.steps.count <= 50 else {
                errorMessage = "Please keep it to 50 steps."
                return
            }
            guard Self.lines(ingredients).count <= 100 else {
                errorMessage = "Please keep it to 100 ingredients."
                return
            }
            new.ingredients = try await readIngredients()
            if let editing {
                try await model.updateRecipe(editing.id, to: new)
            } else {
                try await model.addRecipe(new)
            }
            dismiss()
        }
    }

    private func run(_ kind: Work, _ action: () async throws -> Void) async {
        work = kind
        errorMessage = nil
        defer { work = nil }
        do {
            try await action()
        } catch let error as APIError {
            errorMessage = error.localizedDescription
        } catch {
            errorMessage = "Check your connection and try again."
        }
    }
}

/// Words like "quick" or "soup" to find recipes by.
private struct TagsSection: View {
    @Environment(AppModel.self) private var model
    @Binding var tags: [String]
    @Binding var newTag: String
    @FocusState private var isTyping: Bool

    private var others: [String] { model.tagsInUse.filter { !tags.contains($0) } }

    var body: some View {
        Section("Tags") {
            ForEach(tags, id: \.self) { tag in
                HStack {
                    Text(tag)
                    Spacer()
                    Button("Remove \(tag)", systemImage: "minus.circle.fill") { tags.removeAll { $0 == tag } }
                        .labelStyle(.iconOnly)
                        .buttonStyle(.borderless)
                        .foregroundStyle(.secondary)
                }
            }
            if tags.count < [String].tagLimit {
                HStack {
                    TextField("Add a tag, like quick or soup", text: $newTag)
                        .focused($isTyping)
                        .textInputAutocapitalization(.never)
                        .submitLabel(.done)
                        .onSubmit {
                            tags.addTag(newTag)
                            newTag = ""
                            isTyping = true
                        }
                    if !others.isEmpty {
                        Menu("Choose", systemImage: "tag") {
                            ForEach(others, id: \.self) { tag in Button(tag) { tags.addTag(tag) } }
                        }
                        .labelStyle(.iconOnly)
                    }
                }
            }
        }
    }
}

private extension [String] {
    /// As many as the server allows.
    static let tagLimit = 20

    /// Adds a tag the way the website does, in lowercase and only once.
    mutating func addTag(_ text: String) {
        let tag = String(text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased().prefix(50))
        if !tag.isEmpty && !contains(tag) && count < Self.tagLimit { append(tag) }
    }
}

/// A multi-line box with a placeholder. A vertical TextField won't do: in a form, Return closes its keyboard.
private struct LinesEditor: View {
    let placeholder: String
    @Binding var text: String

    var body: some View {
        TextEditor(text: $text)
            .frame(minHeight: 110)
            .accessibilityLabel(placeholder)
            .overlay(alignment: .topLeading) {
                if text.isEmpty {
                    // Lines up with the editor's own text inset
                    Text(placeholder)
                        .foregroundStyle(.tertiary)
                        .padding(.top, 8)
                        .padding(.leading, 5)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                }
            }
    }
}

#if os(iOS)
/// The system's document camera. It finds the edges of the page and flattens it, which makes the text easier to read.
private struct PageCamera: UIViewControllerRepresentable {
    /// Called with the pages, or none if the person cancelled.
    let onFinish: ([Data]) -> Void

    func makeUIViewController(context: Context) -> VNDocumentCameraViewController {
        let camera = VNDocumentCameraViewController()
        camera.delegate = context.coordinator
        return camera
    }

    func updateUIViewController(_ camera: VNDocumentCameraViewController, context: Context) {}
    func makeCoordinator() -> Coordinator { Coordinator(onFinish: onFinish) }

    final class Coordinator: NSObject, VNDocumentCameraViewControllerDelegate {
        let onFinish: ([Data]) -> Void
        init(onFinish: @escaping ([Data]) -> Void) { self.onFinish = onFinish }

        func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
            onFinish((0..<scan.pageCount).compactMap { scan.imageOfPage(at: $0).jpegData(compressionQuality: 0.9) })
        }
        func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) { onFinish([]) }
        func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) { onFinish([]) }
    }
}
#endif
