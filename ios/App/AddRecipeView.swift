import SwiftUI

/// Adds a recipe by hand, or fills the form in from a web page to check before saving.
struct AddRecipeView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    @State private var link = ""
    @State private var recipe = API.NewRecipe(title: "")
    @State private var ingredients = ""
    @State private var steps = ""
    @State private var work: Work?
    @State private var errorMessage: String?

    private enum Work { case importing, saving }

    private var title: String { recipe.title.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var hasContent: Bool { !title.isEmpty || !ingredients.isEmpty || !steps.isEmpty }

    var body: some View {
        NavigationStack {
            Form {
                if let errorMessage {
                    Label(errorMessage, systemImage: "exclamationmark.triangle").foregroundStyle(.red)
                }

                Section {
                    linkField
                    Button(work == .importing ? "Importing…" : "Import from Link") { Task { await importRecipe() } }
                        .disabled(webURL == nil || work != nil)
                } footer: {
                    Text("Paste a recipe's web address to fill in the form.")
                }

                Section { TextField("Name", text: $recipe.title) }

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
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("Add Recipe")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(work == .saving ? "Saving…" : "Save") { Task { await save() } }
                        .disabled(title.isEmpty || work != nil)
                }
            }
            // Don't lose what's been typed to a stray swipe
            .interactiveDismissDisabled(hasContent || work != nil)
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
            let imported = try await API.signedIn().readRecipe(from: webURL)
            recipe = imported
            ingredients = imported.ingredients
                .map { [$0.amount, $0.unit, $0.name].filter { !$0.isEmpty }.joined(separator: " ") }
                .joined(separator: "\n")
            steps = imported.steps.joined(separator: "\n")
        }
    }

    private func save() async {
        await run(.saving) {
            var new = recipe
            new.title = String(title.prefix(255))
            new.ingredients = try await API.signedIn().parseIngredients(ingredients)
            new.steps = steps.split(whereSeparator: \.isNewline)
                .map { String($0.trimmingCharacters(in: .whitespaces).prefix(2000)) }
                .filter { !$0.isEmpty }
            guard new.steps.count <= 50 else {
                errorMessage = "Please keep it to 50 steps."
                return
            }
            try await model.addRecipe(new)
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
