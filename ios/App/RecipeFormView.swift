import SwiftUI

/// Adds a recipe by hand or from a web page, or edits a saved one.
struct RecipeFormView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    /// The recipe being edited, or nil to add a new one.
    var editing: Recipe?
    var onSave: (Recipe) -> Void = { _ in }

    @State private var link = ""
    @State private var recipe = API.NewRecipe(title: "")
    @State private var ingredients = ""
    @State private var steps = ""
    @State private var work: Work?
    @State private var errorMessage: String?
    /// False until the latest copy of the recipe being edited has arrived.
    @State private var isLoaded = false

    private enum Work { case loading, importing, saving }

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
            .interactiveDismissDisabled(hasContent || work == .importing || work == .saving)
        }
    }

    @ViewBuilder private var fields: some View {
        if editing == nil {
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
            TextField("Description", text: $recipe.description, axis: .vertical)
        }

        Section("Ingredients") {
            LinesEditor(placeholder: "One per line, like 2 cups rice", text: $ingredients)
        }
        Section("Steps") {
            LinesEditor(placeholder: "One per line", text: $steps)
        }

        Section {
            Stepper("Prep: \(recipe.prepTimeMinutes) min", value: $recipe.prepTimeMinutes, in: 0...10000, step: 5)
            Stepper("Cook: \(recipe.cookTimeMinutes) min", value: $recipe.cookTimeMinutes, in: 0...10000, step: 5)
            Stepper("Serves \(recipe.servings)", value: $recipe.servings, in: 1...100)
        }
    }

    private var linkField: some View {
        TextField("https://…", text: $link)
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
        await run(.importing) {
            fill(from: try await API.signedIn().readRecipe(from: webURL))
        }
    }

    /// Gets the latest copy, so saving doesn't undo a change made on the website or by someone else.
    private func load() async {
        guard let editing, !isLoaded, work == nil else { return }
        await run(.loading) {
            fill(from: API.NewRecipe(try await API.signedIn().recipe(editing.id)))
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
                onSave(try await model.updateRecipe(editing.id, to: new))
            } else {
                onSave(try await model.addRecipe(new))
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
