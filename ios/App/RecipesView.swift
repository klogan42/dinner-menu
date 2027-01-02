import SwiftUI

struct RecipesView: View {
    @Environment(AppModel.self) private var model
    @State private var search = ""
    @State private var filter = ListFilter()
    @State private var isAdding = false
    @State private var deleting: Recipe?

    private var matches: [Recipe] {
        // Skips a chosen tag that no recipe has any more, as it's not in the menu to turn off
        let tags = filter.tags.intersection(model.tagsInUse)
        let recipes = model.recipes.filter { recipe in
            recipe.isReal
                && (search.isEmpty || recipe.title.localizedCaseInsensitiveContains(search))
                && (!filter.favoritesOnly || recipe.isFavorite)
                && (tags.isEmpty || !tags.isDisjoint(with: recipe.tags ?? []))
                && (!filter.overdueOnly || model.isOverdue(recipe))
        }
        return filter.sorted(recipes) { model.history(of: $0)?.first }
    }

    var body: some View {
        let matches = matches
        NavigationStack {
            List(matches) { recipe in
                NavigationLink(value: recipe) { RecipeRow(recipe: recipe) }
                    .swipeActions(edge: .leading) {
                        FavoriteButton(isFavorite: recipe.isFavorite) { await model.toggleFavorite(recipe) }.tint(Theme.accent)
                    }
                    // Red by tint: the destructive role would hide the row before they've confirmed
                    .swipeActions { Button("Delete", systemImage: "trash") { deleting = recipe }.tint(.red) }
                    .contextMenu {
                        FavoriteButton(isFavorite: recipe.isFavorite) { await model.toggleFavorite(recipe) }
                        Button("Add to Week", systemImage: "calendar.badge.plus") { Task { await model.addToWeek(recipe) } }
                        Button("Delete Recipe", systemImage: "trash", role: .destructive) { deleting = recipe }
                    }
            }
            .animation(.default, value: matches.map(\.id))
            .confirmsDeleting($deleting)
            .overlay {
                if !matches.isEmpty {
                    EmptyView()
                } else if !search.isEmpty {
                    ContentUnavailableView.search(text: search)
                } else if filter.hidesAny {
                    ContentUnavailableView {
                        Label("No Matching Recipes", systemImage: "line.3.horizontal.decrease.circle")
                    } actions: {
                        Button("Clear Filters") { filter = ListFilter() }
                    }
                } else if model.needsRecipes {
                    ContentUnavailableView {
                        Label("No Recipes Yet", systemImage: "book")
                    } description: {
                        Text("Tap + to add your first one, or start with a few of ours.")
                    } actions: {
                        StarterRecipesButton()
                    }
                } else if model.isOffline {
                    ContentUnavailableView("You're Offline", systemImage: "wifi.slash", description: Text("Pull down to try again."))
                } else {
                    ProgressView()
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("Recipes")
            .navigationDestination(for: Recipe.self) { RecipeView(recipe: $0) }
            .searchable(text: $search, prompt: "Search recipes")
            .toolbar {
                ToolbarItemGroup(placement: .primaryAction) {
                    FilterMenu(filter: $filter, overdueTitle: "Overdue a Cook", sortTitle: "Last Eaten", tags: model.tagsInUse)
                    Button("Add Recipe", systemImage: "plus") { isAdding = true }
                }
            }
            .task { await model.loadRecipes() }
            .task { await model.loadHistory(quietly: true) }
            .refreshable {
                await model.loadRecipes()
                await model.loadHistory(quietly: true)
            }
            .sheet(isPresented: $isAdding) { RecipeFormView() }
        }
    }
}

private struct RecipeRow: View {
    @Environment(AppModel.self) private var model
    let recipe: Recipe

    private var details: String {
        let time = recipe.totalMinutes > 0 ? "\(recipe.totalMinutes) min" : nil
        let last = model.history(of: recipe)?.first.map(HistoryDate.ago)
        return ([time, last].compactMap { $0 } + (recipe.tags ?? [])).joined(separator: " · ")
    }

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(recipe.title)
                if !details.isEmpty { Text(details).font(.footnote).foregroundStyle(.secondary) }
            }
            Spacer()
            if recipe.isFavorite { FavoriteStar() }
        }
    }
}

extension View {
    /// Asks before deleting the recipe, then deletes it.
    func confirmsDeleting(_ recipe: Binding<Recipe?>, onDeleted: @escaping () -> Void = {}) -> some View {
        modifier(DeleteConfirmation(
            item: recipe, name: \.title, message: "This also removes it from your plan and meal history.",
            delete: { await $0.deleteRecipe($1) }, onDeleted: onDeleted
        ))
    }

    /// Asks before deleting the restaurant, then deletes it.
    func confirmsDeleting(_ restaurant: Binding<Restaurant?>, onDeleted: @escaping () -> Void = {}) -> some View {
        modifier(DeleteConfirmation(
            item: restaurant, name: \.name, message: "Days you ate there stay on your plan as eating out.",
            delete: { await $0.deleteRestaurant($1) }, onDeleted: onDeleted
        ))
    }
}

private struct DeleteConfirmation<Item>: ViewModifier {
    @Environment(AppModel.self) private var model
    @Binding var item: Item?
    let name: KeyPath<Item, String>
    let message: String
    /// Returns whether it's gone.
    let delete: (AppModel, Item) async -> Bool
    let onDeleted: () -> Void

    func body(content: Content) -> some View {
        content.alert(
            "Delete \(item?[keyPath: name] ?? "")?",
            isPresented: Binding(get: { item != nil }, set: { if !$0 { item = nil } }),
            presenting: item
        ) { item in
            Button("Delete", role: .destructive) {
                Task { if await delete(model, item) { onDeleted() } }
            }
            Button("Cancel", role: .cancel) {}
        } message: { _ in
            Text(message)
        }
    }
}
