import SwiftUI

struct RecipeView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var isEditing = false
    @State private var deleting: Recipe?
    /// How many to show the amounts for, or nil for as many as the recipe makes.
    @State private var chosenServings: Int?
    private let opened: Recipe

    init(recipe: Recipe) { opened = recipe }

    /// The latest copy, or the one it was opened with if that hasn't loaded.
    private var recipe: Recipe { model.recipes.first { $0.id == opened.id } ?? opened }
    private var servings: Int { chosenServings ?? recipe.servings }

    private var times: String {
        let parts = [("Prep", recipe.prepTimeMinutes), ("Cook", recipe.cookTimeMinutes)].filter { $0.1 > 0 }
        let each = parts.map { "\($0) \($1) min" }
        return (each + (parts.count > 1 ? ["Total \(recipe.totalMinutes) min"] : [])).joined(separator: " · ")
    }

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text(recipe.title).font(Theme.display(.title))
                    if !recipe.description.isEmpty { Text(recipe.description).foregroundStyle(.secondary) }
                    if !times.isEmpty { Label(times, systemImage: "clock").font(.footnote).foregroundStyle(.secondary) }
                    if let tags = recipe.tags, !tags.isEmpty {
                        Label(tags.joined(separator: ", "), systemImage: "tag")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                            .accessibilityLabel("Tags: \(tags.joined(separator: ", "))")
                    }
                }
                Button("Add to Week", systemImage: "calendar.badge.plus") { Task { await model.addToWeek(recipe) } }
                    .disabled(model.isChangingPlan)
            }
            if let dates = model.history(of: recipe) {
                if let last = dates.first {
                    NavigationLink { HistoryDatesView(title: recipe.title, dates: dates) } label: {
                        LabeledContent("Last Eaten", value: HistoryDate.ago(last))
                    }
                } else {
                    LabeledContent("Last Eaten", value: "Not yet")
                }
            }
            if !recipe.ingredients.isEmpty {
                Section("Ingredients") {
                    Stepper("Serves \(servings)", value: Binding { servings } set: { chosenServings = $0 }, in: 1...100)
                    ForEach(Array(recipe.ingredients.enumerated()), id: \.offset) { _, item in
                        let amount = Amount.scale(item.amount, by: Double(servings) / Double(max(recipe.servings, 1)))
                        let quantity = [amount, item.unit].filter { !$0.isEmpty }.joined(separator: " ")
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
            Section {
                Button("Delete Recipe", role: .destructive) { deleting = recipe }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .toolbar {
            ToolbarItemGroup(placement: .primaryAction) {
                FavoriteButton(isFavorite: recipe.isFavorite) { await model.toggleFavorite(recipe) }
                Button("Edit") { isEditing = true }.disabled(model.isTogglingFavorite(recipe.id))
            }
        }
        .task { await model.reload(opened) }
        .task { await model.loadHistory(quietly: true) }
        .confirmsDeleting($deleting) { dismiss() }
        .sheet(isPresented: $isEditing) { RecipeFormView(editing: recipe) }
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        // Keep the screen on while cooking
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
        #endif
    }
}
