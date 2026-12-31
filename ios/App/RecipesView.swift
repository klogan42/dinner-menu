import SwiftUI

struct RecipesView: View {
    @Environment(AppModel.self) private var model
    @State private var search = ""
    @State private var isAdding = false

    private var matches: [Recipe] {
        let own = model.recipes.filter(\.isReal)
        return search.isEmpty ? own : own.filter { $0.title.localizedCaseInsensitiveContains(search) }
    }

    var body: some View {
        NavigationStack {
            List(matches) { recipe in
                NavigationLink(value: recipe) {
                    HStack {
                        Text(recipe.title)
                        Spacer()
                        if recipe.isFavorite {
                            Image(systemName: "star.fill").foregroundStyle(Theme.accent).accessibilityLabel("Favorite")
                        }
                    }
                }
            }
            .overlay {
                if !matches.isEmpty {
                    EmptyView()
                } else if !search.isEmpty {
                    ContentUnavailableView.search(text: search)
                } else if model.isOffline {
                    ContentUnavailableView("You're Offline", systemImage: "wifi.slash", description: Text("Pull down to try again."))
                } else {
                    ContentUnavailableView("No Recipes Yet", systemImage: "book", description: Text("Tap + to add your first one."))
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("Recipes")
            .navigationDestination(for: Recipe.self) { RecipeView(recipe: $0) }
            .searchable(text: $search, prompt: "Search recipes")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button("Add Recipe", systemImage: "plus") { isAdding = true }
                }
            }
            .task { await model.loadRecipes() }
            .refreshable { await model.loadRecipes() }
            .sheet(isPresented: $isAdding) { RecipeFormView() }
        }
    }
}
