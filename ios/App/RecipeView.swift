import SwiftUI

struct RecipeView: View {
    @State private var recipe: Recipe
    @State private var isEditing = false

    init(recipe: Recipe) { _recipe = State(initialValue: recipe) }

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text(recipe.title).font(Theme.display(.title))
                    if !recipe.description.isEmpty { Text(recipe.description).foregroundStyle(.secondary) }
                    HStack(spacing: 16) {
                        if recipe.totalMinutes > 0 { Label("\(recipe.totalMinutes) min", systemImage: "clock") }
                        Label("Serves \(recipe.servings)", systemImage: "person.2")
                    }
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                }
            }
            if !recipe.ingredients.isEmpty {
                Section("Ingredients") {
                    ForEach(Array(recipe.ingredients.enumerated()), id: \.offset) { _, item in
                        let quantity = [item.amount, item.unit].filter { !$0.isEmpty }.joined(separator: " ")
                        (quantity.isEmpty ? Text(item.name) : Text("\(Text(quantity).bold()) \(item.name)"))
                    }
                }
            }
            if !recipe.steps.isEmpty {
                Section("Steps") {
                    ForEach(Array(recipe.steps.enumerated()), id: \.offset) { index, step in
                        HStack(alignment: .firstTextBaseline) {
                            Text("\(index + 1).").foregroundStyle(Theme.accent)
                            Text(step)
                        }
                    }
                }
            }
            if let source = recipe.sourceUrl, let url = URL(string: source), let host = url.host() {
                Link(host, destination: url)
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .toolbar {
            ToolbarItem(placement: .primaryAction) { Button("Edit") { isEditing = true } }
        }
        .sheet(isPresented: $isEditing) {
            RecipeFormView(editing: recipe) { recipe = $0 }
        }
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        // Keep the screen on while cooking
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
        #endif
    }
}
